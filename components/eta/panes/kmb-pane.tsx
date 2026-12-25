'use client'

import { Loader2 } from 'lucide-react'
import * as React from 'react'

import {
  RouteFilter,
  type RouteFilterOption,
  type RouteFilterState,
} from '@/components/eta/route-filter'
import { StopSearch, type StopSearchSelection } from '@/components/eta/stop-search'
import { FavoriteSaveButton } from '@/components/eta/favorite-save-button'
import {
  fetchKmbFares,
  fetchKmbRouteInfo,
  fetchKmbRouteStops,
  fetchKmbStopEtas,
  fetchKmbStops,
  type KmbEtaEntryWithLeg,
  type KmbFareVariant,
  type KmbRouteInfoLite,
  type KmbRouteStopLite,
} from '@/lib/eta/client'
import { isStaleByFlagOrAge } from '@/lib/eta/stale'
import { formatKmbRouteEndpointName, parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { isKmbStop } from '@/lib/eta/types'
import type { KmbStopSearchItem, UiLanguage } from '@/lib/eta/types'
import type { Company } from 'hk-bus-eta'
import { useVisibleItems } from '@/lib/eta/use-infinite-scroll'
import { useAppStore, type FavoritesItem } from '@/lib/store'
import { precomputeRenderGroups, type PrecomputedGroups } from '@/lib/eta/kmb-eta-groups'
import { initialEtaState, etaReducer } from '@/components/eta/panes/kmb-reducer'
import {
  buildKmbQueryFromDraft,
  buildRouteFilterString,
  getVariantKeysForStops,
  hasKmbQueryContextChanged,
  type KmbQuery,
  type KmbQueryContext,
} from '@/components/eta/panes/use-kmb-route-filter'
import {
  buildStopSearchIndex,
  searchStopsByContains,
  type StopSearchIndex,
} from '@/components/eta/panes/kmb-stop-search'
import { buildStopCompaniesIndex, buildStopRoutesIndex } from '@/lib/eta/stop-routes'
import { useKmbSave } from '@/components/eta/panes/use-kmb-save'
import { setKmbPaneState, usePaneStore } from '@/lib/eta/pane-store'
import {
  jointVariantKeyMatchesFilter,
  normalizeGtfsId,
  parseVariantKey,
  routeVariantKey,
  variantKeyMatches,
} from '@/lib/eta/eta-db-index'
import { pickLang } from '@/lib/eta/pick-lang'
import { useTranslations } from '@/lib/eta/i18n'

// ============================================================================
// Types and Helpers
// ============================================================================

type Props = {
  lang: UiLanguage
  onAddRecent: (item: FavoritesItem) => void
  onAddFavorite: (item: FavoritesItem) => void
  canFavoriteRef: React.MutableRefObject<boolean>
  selectedItem?: FavoritesItem | null
  onRegisterRefresh?: (refresh: () => Promise<void>) => void
  onStopsChange?: (stops: KmbStopSearchItem[]) => void
}

function isKmbRouteFavorite(
  item: FavoritesItem
): item is Extract<FavoritesItem, { mode: 'kmb'; type: 'route' }> {
  return item.mode === 'kmb' && 'type' in item && item.type === 'route'
}

function pickKmbStopTitle(stop: KmbStopSearchItem, lang: UiLanguage) {
  if (lang === 'en') return stop.nameEn
  if (lang === 'sc') return stop.nameSc
  return stop.nameTc
}

/** Stops per page for infinite scroll */
const STOPS_PER_PAGE = 10

type RouteStopIndex = {
  byStopId: Map<string, Set<string>>
  version: number
}

function buildRouteStopIndex(routeStops: KmbRouteStopLite[]): RouteStopIndex {
  const byStopId = new Map<string, Set<string>>()
  // Route-stop rows repeat the same ~4k variants across ~78k stops; compute
  // each variant key once instead of resolving the company per row.
  const variantKeys = new Map<string, string>()
  for (const entry of routeStops) {
    const cacheKey = `${entry.co}\u0000${entry.route}\u0000${entry.bound}\u0000${entry.serviceType}\u0000${entry.gtfsId}`
    let key = variantKeys.get(cacheKey)
    if (key === undefined) {
      key = routeVariantKey({
        co: entry.co,
        route: entry.route,
        bound: entry.bound,
        serviceType: entry.serviceType,
        gtfsId: entry.gtfsId,
      })
      variantKeys.set(cacheKey, key)
    }
    let set = byStopId.get(entry.stopId)
    if (!set) {
      set = new Set()
      byStopId.set(entry.stopId, set)
    }
    set.add(key)
  }
  return { byStopId, version: routeStops.length }
}

// Derived indexes survive view switches: the stop and route-stop arrays are
// shared through the pane store, so rebuilding these ~78k-row maps on every
// remount only stalled the next view animation.
const stopSearchIndexCache = new WeakMap<KmbStopSearchItem[], Map<UiLanguage, StopSearchIndex>>()
const routeStopIndexCache = new WeakMap<KmbRouteStopLite[], RouteStopIndex>()
const stopRoutesByIdCache = new WeakMap<
  KmbRouteStopLite[],
  Map<string, ReturnType<typeof buildStopRoutesIndex>>
>()
const stopCompaniesByIdCache = new WeakMap<
  KmbRouteStopLite[],
  ReturnType<typeof buildStopCompaniesIndex>
>()
const stopsByIdCache = new WeakMap<KmbStopSearchItem[], Map<string, KmbStopSearchItem>>()

function getStopSearchIndexCached(stops: KmbStopSearchItem[], lang: UiLanguage): StopSearchIndex {
  let byLang = stopSearchIndexCache.get(stops)
  if (!byLang) {
    byLang = new Map()
    stopSearchIndexCache.set(stops, byLang)
  }
  const cached = byLang.get(lang)
  if (cached) return cached
  const index = buildStopSearchIndex(stops, lang)
  byLang.set(lang, index)
  return index
}

function getRouteStopIndexCached(routeStops: KmbRouteStopLite[]): RouteStopIndex {
  const cached = routeStopIndexCache.get(routeStops)
  if (cached) return cached
  const index = buildRouteStopIndex(routeStops)
  routeStopIndexCache.set(routeStops, index)
  return index
}

function getStopRoutesByIdCached(
  routeStops: KmbRouteStopLite[],
  preferred: string | null | undefined
): ReturnType<typeof buildStopRoutesIndex> {
  let byPreference = stopRoutesByIdCache.get(routeStops)
  if (!byPreference) {
    byPreference = new Map()
    stopRoutesByIdCache.set(routeStops, byPreference)
  }
  const key = String(preferred ?? '')
  const cached = byPreference.get(key)
  if (cached) return cached
  const index = buildStopRoutesIndex(routeStops, preferred)
  byPreference.set(key, index)
  return index
}

function getStopCompaniesByIdCached(
  routeStops: KmbRouteStopLite[]
): ReturnType<typeof buildStopCompaniesIndex> {
  const cached = stopCompaniesByIdCache.get(routeStops)
  if (cached) return cached
  const index = buildStopCompaniesIndex(routeStops)
  stopCompaniesByIdCache.set(routeStops, index)
  return index
}

function getStopsByIdCached(stops: KmbStopSearchItem[]): Map<string, KmbStopSearchItem> {
  const cached = stopsByIdCache.get(stops)
  if (cached) return cached
  const map = new Map(stops.map((stop) => [stop.stopId, stop]))
  stopsByIdCache.set(stops, map)
  return map
}

export type KmbPaneState = {
  lang: UiLanguage
  routeFilter: RouteFilterState
  querySummary:
    | { mode: 'stop'; stopId: string }
    | { mode: 'stops'; stopIds: string[] }
    | { mode: 'contains'; query: string }
    | null
  routeInfos: Record<string, KmbRouteInfoLite>
  faresByVariantKey: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }>
  eta: KmbEtaEntryWithLeg[]
  /** ETAs grouped by stop ID for sectioned rendering */
  etaByStopId: Record<string, KmbEtaEntryWithLeg[]>
  /** Ordered list of stop IDs that have been loaded */
  loadedStopIds: string[]
  loading: boolean
  error?: string | null
  stale?: boolean
  staleByStopId?: Record<string, { stale: boolean; ageMs: number | null }>
  lastUpdatedAt?: number
  hasQuery: boolean
  multipleStops: boolean
  /** Whether this is a keyphrase search (contains mode) */
  isKeyphraseMode: boolean
  title: string
  stopCode: string | null
  stops: KmbStopSearchItem[]
  refresh: (options?: {
    toastOnError?: boolean
    isInitialLoad?: boolean
    isAutoRefresh?: boolean
  }) => Promise<void>
  /** Whether there are more stops to load */
  hasMoreStops: boolean
  /** All stop IDs matching the current query (results owns the scroll window) */
  allStopIds: string[]
  /** Stable callback to load the next page of stops */
  onLoadMore: () => void
  /** Precomputed render groups to avoid recomputation during render */
  precomputedGroups: PrecomputedGroups
}

export function KmbPane({
  lang,
  onAddRecent,
  onAddFavorite,
  canFavoriteRef,
  selectedItem,
  onRegisterRefresh,
  onStopsChange,
}: Props) {
  const { t, tWithParams } = useTranslations(lang)
  const jointRouteInfoOperator = useAppStore((s) => s.jointRouteInfoOperator)
  const preferredStopCompany = useAppStore((s) => s.preferredStopCompany)
  const [kmbStops, setKmbStops] = React.useState<KmbStopSearchItem[]>([])
  const [loadingStops, setLoadingStops] = React.useState(false)
  const [stopsError, setStopsError] = React.useState<string | null>(null)

  const kmbStopsById = React.useMemo(() => getStopsByIdCached(kmbStops), [kmbStops])

  const kmbRouteStops = usePaneStore((s) => s.kmbRouteStops)
  const setKmbRouteStops = usePaneStore((s) => s.setKmbRouteStops)
  const [loadingRouteStops, setLoadingRouteStops] = React.useState(false)
  const [routeStopsError, setRouteStopsError] = React.useState<string | null>(null)

  const [kmbRouteInfos, setKmbRouteInfos] = React.useState<Record<string, KmbRouteInfoLite>>({})

  const [kmbDraftStopSelection, setKmbDraftStopSelection] = React.useState<
    StopSearchSelection | undefined
  >()

  const [kmbQuery, setKmbQuery] = React.useState<KmbQuery | null>(null)
  const [routeFilter, setRouteFilter] = React.useState<RouteFilterState>({
    routes: '',
    entries: [],
  })

  // ========== OPTIMIZATION: Use reducer for batched ETA state updates ==========
  const [etaState, dispatchEta] = React.useReducer(etaReducer, initialEtaState)

  // Aliases for backwards compatibility with existing code
  const kmbEtaByStopId = etaState.byStopId
  const loadedStopIds = etaState.loadedStopIds
  const kmbEtaLoading = etaState.loading
  const kmbEtaError = etaState.error
  const kmbEtaLastUpdatedAt = etaState.lastUpdatedAt
  const kmbEtaStale = etaState.stale
  const kmbEtaStaleByStopId = etaState.staleByStopId
  const kmbFaresByVariantKey = etaState.faresByVariantKey

  // Keep refs for stable callback access without triggering recreations
  const routeFilterEntriesRef = React.useRef(routeFilter.entries)
  const etaStateRef = React.useRef(etaState)

  React.useEffect(() => {
    routeFilterEntriesRef.current = routeFilter.entries
  }, [routeFilter.entries])

  React.useEffect(() => {
    etaStateRef.current = etaState
  }, [etaState])

  // ========== OPTIMIZATION: Build search index once when stops load ==========
  // The index carries the pre-parsed rows StopSearch needs, so the 6k list
  // is normalized once per pane load instead of once per consumer.
  // version is a length stamp only; the memo key includes lang because the
  // parsed rows are language-specific.
  const stopSearchIndex = React.useMemo<StopSearchIndex>(
    () => getStopSearchIndexCached(kmbStops, lang),
    [kmbStops, lang]
  )

  // ========== OPTIMIZATION: Build route-stop index once when routeStops load ==========
  const routeStopIndex = React.useMemo<RouteStopIndex>(
    () => getRouteStopIndexCached(kmbRouteStops),
    [kmbRouteStops]
  )

  // stopId -> distinct routes for the search dropdown badges. Built once per
  // route-stop load (the table itself is cached 24h in memory + IDB), so
  // per-keystroke lookups are Map gets, not fetches or rescans. Joint
  // badges follow the settings operator, matching the rest of the app.
  const stopRoutesById = React.useMemo(
    () => getStopRoutesByIdCached(kmbRouteStops, jointRouteInfoOperator),
    [kmbRouteStops, jointRouteInfoOperator]
  )

  const stopCompaniesById = React.useMemo(
    () => getStopCompaniesByIdCached(kmbRouteStops),
    [kmbRouteStops]
  )

  // Compute all stop IDs for the current query
  const allStopIds = React.useMemo(() => {
    if (!kmbQuery) return []
    if (kmbQuery.mode === 'stop') return [kmbQuery.stopId]
    if (kmbQuery.mode === 'stops') return kmbQuery.stopIds
    if (kmbQuery.mode === 'contains') {
      const trimmed = kmbQuery.query.trim()
      if (trimmed.length < 3) return []
      return searchStopsByContains(kmbStops, stopSearchIndex, trimmed)
    }
    return []
  }, [kmbQuery, kmbStops, stopSearchIndex])

  // Visibility tracking stays local so scroll intersections never write to the global
  // store. Results owns its own scroll window and sentinel for rendering; the pane
  // keeps a local copy only to limit auto-refresh to visible stops.
  const { visibleIds } = useVisibleItems(loadedStopIds, { rootMargin: '200px' })
  const visibleStopIdsRef = React.useRef(visibleIds)
  React.useEffect(() => {
    visibleStopIdsRef.current = visibleIds
  }, [visibleIds])

  const hasMoreStops = loadedStopIds.length < allStopIds.length

  // Derived flat eta array for backwards compatibility
  const kmbEta = React.useMemo(() => {
    return loadedStopIds.flatMap((stopId) => kmbEtaByStopId[stopId] ?? [])
  }, [kmbEtaByStopId, loadedStopIds])

  React.useEffect(() => {
    let cancelled = false

    const load = async () => {
      setLoadingStops(true)
      setStopsError(null)
      try {
        const stops = await fetchKmbStops()
        if (cancelled) return
        setKmbStops(stops)
        onStopsChange?.(stops)
      } catch (error) {
        if (!cancelled)
          setStopsError(error instanceof Error ? error.message : 'Failed to load stops')
      } finally {
        if (!cancelled) setLoadingStops(false)
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [onStopsChange])

  React.useEffect(() => {
    let cancelled = false

    const load = async () => {
      setLoadingRouteStops(true)
      setRouteStopsError(null)
      try {
        const data = await fetchKmbRouteStops()
        if (!cancelled) setKmbRouteStops(data)
      } catch (error) {
        if (!cancelled)
          setRouteStopsError(error instanceof Error ? error.message : 'Failed to load route-stop')
      } finally {
        if (!cancelled) setLoadingRouteStops(false)
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [setKmbRouteStops])

  const availableStopIdsForFilter = React.useMemo(() => {
    if (!kmbDraftStopSelection) return [] as string[]

    if (kmbDraftStopSelection.type === 'stop') {
      return [kmbDraftStopSelection.stopId]
    }

    if (kmbDraftStopSelection.type === 'stops') {
      return kmbDraftStopSelection.stopIds
    }

    const trimmed = kmbDraftStopSelection.query.trim()
    if (trimmed.length < 3) return []

    return searchStopsByContains(kmbStops, stopSearchIndex, trimmed).slice(0, 20)
  }, [kmbDraftStopSelection, kmbStops, stopSearchIndex])

  const pickRouteVariantLabel = React.useCallback(
    (info: KmbRouteInfoLite | undefined) => {
      if (!info) return ''
      const origin = formatKmbRouteEndpointName(pickLang(info.origin, lang), {
        co: info.co,
        lang,
      })
      const destination = formatKmbRouteEndpointName(pickLang(info.destination, lang), {
        co: info.co,
        lang,
      })
      if (!origin || !destination) return ''
      return `${origin} → ${destination}`
    },
    [lang]
  )

  // ========== OPTIMIZATION: Use index for available route variants ==========
  const kmbAvailableRouteVariants: RouteFilterOption[] = React.useMemo(() => {
    if (!availableStopIdsForFilter.length) return []

    // Use the route-stop index instead of filtering the entire array
    const variantKeys = getVariantKeysForStops(routeStopIndex, availableStopIdsForFilter)

    return variantKeys
      .map((key) => {
        const parsed = parseVariantKey(key)
        const label = pickRouteVariantLabel(kmbRouteInfos[key])
        return {
          key,
          route: parsed.route,
          label: label || '—',
        }
      })
      .filter((opt) => opt.route)
  }, [availableStopIdsForFilter, kmbRouteInfos, routeStopIndex, pickRouteVariantLabel])

  React.useEffect(() => {
    if (!availableStopIdsForFilter.length) return
    if (!routeStopIndex.version) return

    // Use the route-stop index instead of filtering the entire array
    const variantKeys = getVariantKeysForStops(routeStopIndex, availableStopIdsForFilter)

    const missing = variantKeys.filter((key) => !kmbRouteInfos[key]).slice(0, 30)
    if (!missing.length) return

    let cancelled = false
    const load = async () => {
      const fetched = await Promise.allSettled(
        missing.map(async (key) => {
          const parsed = parseVariantKey(key)
          const info = await fetchKmbRouteInfo({
            co: (parsed.co || 'kmb') as Company,
            route: parsed.route,
            direction: parsed.bound,
            serviceType: parsed.serviceType,
            gtfsId: parsed.gtfsId || undefined,
          })
          return { key, info }
        })
      )

      if (cancelled) return

      const updates: Record<string, KmbRouteInfoLite> = {}
      for (const item of fetched) {
        if (item.status !== 'fulfilled') continue
        updates[item.value.key] = item.value.info
      }

      if (Object.keys(updates).length) {
        setKmbRouteInfos((prev) => ({ ...prev, ...updates }))
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [availableStopIdsForFilter, kmbRouteInfos, routeStopIndex])

  React.useEffect(() => {
    if (!(routeFilter.entries ?? []).length) return
    if (!kmbRouteStops.length) return

    // Match by family, not exact string: restored saves and shared links
    // may carry legacy 4-part keys (co|route|bound|st) while the index uses
    // canonical 5-part keys with a gtfsId segment. Exact equality would wipe
    // those entries right after restore.
    const nextEntries = (routeFilter.entries ?? []).filter((entry) =>
      kmbAvailableRouteVariants.some((opt) => variantKeyMatches(entry.variantKey, opt.key))
    )

    if (nextEntries.length === (routeFilter.entries ?? []).length) return

    const id = setTimeout(() => {
      setRouteFilter((prev) => ({ ...prev, entries: nextEntries }))
      setKmbQuery(null)
      dispatchEta({ type: 'RESET' })
    }, 0)
    return () => clearTimeout(id)
  }, [kmbAvailableRouteVariants, kmbRouteStops.length, routeFilter.entries])

  // AbortController for cancelling in-flight requests
  const abortControllerRef = React.useRef<AbortController | null>(null)

  // Coordination ref to prevent overlapping refresh triggers from multiple effects
  const pendingRefreshTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const getRouteFilterString = React.useCallback(
    (query: KmbQuery) => {
      return buildRouteFilterString(routeFilter, query.route)
    },
    [routeFilter]
  )

  // Fetch ETAs for a specific set of stop IDs and merge into state
  // Fares are fetched in a separate background request for faster initial load
  // Uses refs for stable callback to avoid stale closure issues
  const fetchStopEtas = React.useCallback(
    async (
      stopIds: string[],
      options: {
        routeFilterString?: string
        signal?: AbortSignal
        append?: boolean
        mergeExisting?: boolean
        replaceLoadedStopIds?: string[]
      }
    ) => {
      if (!stopIds.length) return

      // Fetch ETAs without fares (fast path)
      const result = await fetchKmbStopEtas(stopIds, {
        routeFilter: options.routeFilterString,
        signal: options.signal,
        includeFares: false,
        preferredJointOperator: jointRouteInfoOperator,
      })

      if (options.signal?.aborted) return

      if (result.truncatedStopIds?.length) {
        console.warn(
          `KMB ETA truncated ${result.truncatedStopIds.length} stop(s) (limit 100 per request).`
        )
      }

      // Apply variant filter client-side when direction-specific entries are selected
      const currentFilterEntries = routeFilterEntriesRef.current ?? []
      const variantFilterKeys = currentFilterEntries.length
        ? new Set(currentFilterEntries.map((e) => e.variantKey).filter(Boolean))
        : null

      const filteredByStopId: Record<string, KmbEtaEntryWithLeg[]> = {}
      for (const stopId of stopIds) {
        let etas = result.byStopId[stopId] ?? []
        if (variantFilterKeys) {
          etas = etas.filter((eta) => {
            // Match against the entry key: exact, or a legacy 4-part family
            // key selecting any region. The entry key carries gtfsId when
            // upstream provides one.
            const etaKey = routeVariantKey({
              co: String(eta.co ?? 'kmb') as Company,
              route: (eta.route ?? '').toUpperCase(),
              bound: eta.dir,
              serviceType: String(eta.service_type),
              gtfsId: eta.gtfsId,
            })
            for (const filterKey of variantFilterKeys) {
              if (variantKeyMatches(filterKey, etaKey)) return true
              if (eta.jointVariantKey && jointVariantKeyMatchesFilter(filterKey, eta)) return true
            }
            return false
          })
        }
        filteredByStopId[stopId] = etas
      }

      const staleByStopId = result.staleByStopId
        ? Object.fromEntries(
            Object.entries(result.staleByStopId).map(([stopId, entry]) => [
              stopId,
              {
                ...entry,
                stale: isStaleByFlagOrAge({
                  upstreamStale: entry.stale,
                  ageMs: entry.ageMs,
                  mode: 'kmb',
                }),
              },
            ])
          )
        : undefined

      // Get current state from refs to avoid stale closure issues
      const currentEtaState = etaStateRef.current

      // Dispatch ETAs immediately (without fares)
      if (options.append) {
        // Append mode: merge with existing state
        const existingSet = new Set(currentEtaState.loadedStopIds)
        const newStopIds = stopIds.filter((id) => !existingSet.has(id))
        dispatchEta({
          type: 'APPEND_STOPS',
          payload: {
            byStopId: filteredByStopId,
            newStopIds,
            staleByStopId,
          },
        })
      } else {
        // Replace mode: full refresh. Cache hits carry data as old as the
        // entry, not this poll tick. Keep the previous timestamp so "just
        // now" and the age-based stale check reflect the data, not the
        // poll, but still stamp first load (previous timestamp is null).
        const mergedByStopId = options.mergeExisting
          ? { ...currentEtaState.byStopId, ...filteredByStopId }
          : filteredByStopId
        const nextLoadedStopIds = options.replaceLoadedStopIds ?? stopIds
        dispatchEta({
          type: 'REFRESH_SUCCESS',
          payload: {
            byStopId: mergedByStopId,
            loadedStopIds: nextLoadedStopIds,
            staleByStopId,
            keepTimestamp: result.allCached === true && currentEtaState.lastUpdatedAt !== null,
          },
        })
      }

      // Fire background request for fares
      // Build list of unique variants that need fares
      const allEtas = Object.entries(filteredByStopId).flatMap(([stopId, etas]) =>
        etas.map((eta) => ({ stopId, eta }))
      )
      const seenVariants = new Set<string>()
      const fareVariants: KmbFareVariant[] = []

      for (const { stopId, eta } of allEtas) {
        // Joint rows are canonicalized under the primary operator: fare
        // tables resolve under the grouping operator, so key partner rows
        // by groupCo instead of issuing a lookup that never matches. The
        // scope matches the grouped display base key (joint scope first).
        const co = String(eta.groupCo ?? eta.co ?? 'kmb') as Company
        const route = (eta.route ?? '').toUpperCase()
        const dir = String(eta.dir ?? '')
        const serviceType = String(eta.service_type ?? '')
        const gtfsId = normalizeGtfsId(eta.gtfsId)
        const jointVariantKey = String(eta.jointVariantKey ?? '').trim()
        const scope = jointVariantKey || gtfsId
        const vKey = scope
          ? `${co}|${route}|${dir}|${serviceType}|${scope}`
          : `${co}|${route}|${dir}|${serviceType}`

        // Skip if we already have this fare or already queued it (use ref for latest state)
        const currentFares = etaStateRef.current.faresByVariantKey
        if (currentFares[vKey] || seenVariants.has(vKey)) continue
        seenVariants.add(vKey)

        fareVariants.push({
          co,
          route,
          dir,
          serviceType,
          gtfsId,
          jointVariantKey,
          stopId,
          destCandidates: [eta.dest_en, eta.dest_tc, eta.dest_sc].filter(Boolean) as string[],
        })
      }

      // Fetch fares in background if there are any missing
      if (fareVariants.length > 0 && !options.signal?.aborted) {
        fetchKmbFares(fareVariants, { signal: options.signal })
          .then((faresResult) => {
            if (!options.signal?.aborted) {
              dispatchEta({
                type: 'FARES_SUCCESS',
                payload: { faresByVariantKey: faresResult.faresByVariantKey },
              })
            }
          })
          .catch((err) => {
            if (!options.signal?.aborted) {
              console.warn('Failed to load fares:', err)
            }
          })
      }

      return { filteredByStopId, result }
    },
    [jointRouteInfoOperator]
  )

  // Main refresh function - handles both initial load and refresh of loaded stops
  const refreshKmbEta = React.useCallback(
    async (
      queryOverride?: KmbQuery | null,
      options?: { toastOnError?: boolean; isInitialLoad?: boolean; isAutoRefresh?: boolean }
    ) => {
      const query = queryOverride ?? kmbQuery
      if (!query) return

      // Cancel any pending debounced refresh
      if (pendingRefreshTimeoutRef.current) {
        clearTimeout(pendingRefreshTimeoutRef.current)
        pendingRefreshTimeoutRef.current = null
      }

      // Cancel any in-flight request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      const controller = new AbortController()
      abortControllerRef.current = controller

      const routeFilterString = getRouteFilterString(query)

      // Resolve stop IDs for contains mode
      const queryStopIds =
        query.mode === 'stop'
          ? [query.stopId]
          : query.mode === 'stops'
            ? query.stopIds
            : (() => {
                const trimmed = query.query.trim()
                if (trimmed.length < 3) return []
                return searchStopsByContains(kmbStops, stopSearchIndex, trimmed)
              })()

      if (!queryStopIds.length) return

      // For initial load or query change, fetch first page
      // For refresh, fetch all currently loaded stops
      const isNewQuery = options?.isInitialLoad || loadedStopIds.length === 0
      const stopIdsToFetch = isNewQuery ? queryStopIds.slice(0, STOPS_PER_PAGE) : loadedStopIds

      const shouldLimitToVisible =
        Boolean(options?.isAutoRefresh) && !isNewQuery && loadedStopIds.length > STOPS_PER_PAGE

      const visibleNow = visibleStopIdsRef.current
      const visibleStopIdsList = shouldLimitToVisible
        ? loadedStopIds.filter((stopId) => visibleNow.has(stopId))
        : []

      const refreshStopIds =
        shouldLimitToVisible && visibleStopIdsList.length > 0 ? visibleStopIdsList : stopIdsToFetch

      dispatchEta({ type: 'REFRESH_START' })
      try {
        const fetchResult = await fetchStopEtas(refreshStopIds, {
          routeFilterString,
          signal: controller.signal,
          append: false, // Always replace on refresh
          mergeExisting: shouldLimitToVisible,
          replaceLoadedStopIds: stopIdsToFetch,
        })

        if (controller.signal.aborted) return

        // Note: fetchStopEtas already dispatches REFRESH_SUCCESS or REFRESH_ERROR.

        // ========== OPTIMIZATION: Use route-stop index for variant key lookup ==========
        if (fetchResult) {
          const allEtas = Object.values(fetchResult.filteredByStopId).flat()
          const variantKeysFromEtas = Array.from(
            new Set(
              allEtas.map((eta) =>
                routeVariantKey({
                  co: String(eta.co ?? 'kmb') as Company,
                  route: (eta.route ?? '').toUpperCase(),
                  bound: eta.dir,
                  serviceType: String(eta.service_type),
                  gtfsId: eta.gtfsId,
                })
              )
            )
          )

          // Use index instead of filtering entire kmbRouteStops array
          const candidateKeysFromStops = getVariantKeysForStops(routeStopIndex, refreshStopIds)

          const allVariantKeys = new Set([...variantKeysFromEtas, ...candidateKeysFromStops])
          const missingKeys = Array.from(allVariantKeys).filter((key) => !kmbRouteInfos[key])

          if (missingKeys.length && !controller.signal.aborted) {
            const fetched = await Promise.allSettled(
              missingKeys.slice(0, 30).map(async (key) => {
                const parsed = parseVariantKey(key)
                const info = await fetchKmbRouteInfo({
                  co: (parsed.co || 'kmb') as Company,
                  route: parsed.route,
                  direction: parsed.bound,
                  serviceType: parsed.serviceType,
                  gtfsId: parsed.gtfsId || undefined,
                })
                return { key, info }
              })
            )

            if (!controller.signal.aborted) {
              const updates: Record<string, KmbRouteInfoLite> = {}
              for (const item of fetched) {
                if (item.status !== 'fulfilled') continue
                updates[item.value.key] = item.value.info
              }

              if (Object.keys(updates).length) {
                setKmbRouteInfos((prev) => ({ ...prev, ...updates }))
              }
            }
          }
        }
      } catch (error) {
        const isAbort =
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === 'AbortError') ||
          (error instanceof Error && error.message.toLowerCase().includes('aborted'))
        if (isAbort) return

        const message = error instanceof Error ? error.message : 'Failed to load ETAs'
        // A failed new query must not keep the previous search's rows under
        // the new title. Refreshes of the same query keep theirs, marked stale.
        dispatchEta({ type: 'REFRESH_ERROR', error: message, keepPrevious: !isNewQuery })

        if (options?.toastOnError) {
          const { toast } = await import('sonner')
          toast.error(message)
        }
      }
      // Note: loading state is managed by REFRESH_START/REFRESH_SUCCESS/REFRESH_ERROR
    },
    [
      kmbQuery,
      kmbRouteInfos,
      loadedStopIds,
      getRouteFilterString,
      fetchStopEtas,
      kmbStops,
      stopSearchIndex,
      routeStopIndex,
    ]
  )

  const loadMoreLoadingRef = React.useRef(false)

  // Load more stops when infinite scroll triggers
  const loadMoreStops = React.useCallback(async () => {
    if (!kmbQuery || kmbEtaLoading || loadMoreLoadingRef.current) return
    loadMoreLoadingRef.current = true

    const currentLoaded = new Set(loadedStopIds)
    const nextStopIds = allStopIds.filter((id) => !currentLoaded.has(id)).slice(0, STOPS_PER_PAGE)

    if (!nextStopIds.length) {
      loadMoreLoadingRef.current = false
      return
    }

    const controller = new AbortController()
    abortControllerRef.current = controller

    const routeFilterString = getRouteFilterString(kmbQuery)

    dispatchEta({ type: 'REFRESH_START' })
    try {
      await fetchStopEtas(nextStopIds, {
        routeFilterString,
        signal: controller.signal,
        append: true,
      })
      // Note: fetchStopEtas dispatches APPEND_STOPS on success
    } catch (error) {
      const isAbort =
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError') ||
        (error instanceof Error && error.message.toLowerCase().includes('aborted'))
      if (isAbort) return

      const message = error instanceof Error ? error.message : 'Failed to load more stops'
      dispatchEta({ type: 'REFRESH_ERROR', error: message, keepPrevious: true })
    } finally {
      loadMoreLoadingRef.current = false
    }
  }, [kmbQuery, kmbEtaLoading, loadedStopIds, allStopIds, getRouteFilterString, fetchStopEtas])

  const loadMoreStopsRef = React.useRef(loadMoreStops)
  React.useEffect(() => {
    loadMoreStopsRef.current = loadMoreStops
  }, [loadMoreStops])
  const stableOnLoadMore = React.useCallback(() => {
    void loadMoreStopsRef.current()
  }, [])

  // Cleanup abort controller and pending refresh on unmount
  React.useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      if (pendingRefreshTimeoutRef.current) {
        clearTimeout(pendingRefreshTimeoutRef.current)
      }
    }
  }, [])

  const refreshKmbEtaRef = React.useRef(refreshKmbEta)
  React.useEffect(() => {
    refreshKmbEtaRef.current = refreshKmbEta
  }, [refreshKmbEta])
  const kmbQueryRef = React.useRef(kmbQuery)
  React.useEffect(() => {
    kmbQueryRef.current = kmbQuery
  }, [kmbQuery])
  const stableRefresh = React.useCallback(
    (options?: { toastOnError?: boolean; isInitialLoad?: boolean; isAutoRefresh?: boolean }) =>
      refreshKmbEtaRef.current(kmbQueryRef.current, options),
    []
  )
  const stableAutoRefresh = React.useCallback(
    () =>
      refreshKmbEtaRef.current(kmbQueryRef.current, { toastOnError: false, isAutoRefresh: true }),
    []
  )

  // Switching the joint route-info preference changes operator labels and
  // grouping keys, so refetch the visible stops instead of waiting for the
  // next poll.
  const previousJointPreference = React.useRef(jointRouteInfoOperator)
  React.useEffect(() => {
    if (previousJointPreference.current === jointRouteInfoOperator) return
    previousJointPreference.current = jointRouteInfoOperator
    if (kmbQueryRef.current) {
      void refreshKmbEtaRef.current(kmbQueryRef.current, { toastOnError: false })
    }
  }, [jointRouteInfoOperator])

  React.useEffect(() => {
    if (!onRegisterRefresh) return
    onRegisterRefresh(stableAutoRefresh)
  }, [onRegisterRefresh, stableAutoRefresh])

  const lastSelectedItemRef = React.useRef<FavoritesItem | null>(null)
  React.useEffect(() => {
    if (!selectedItem || selectedItem.mode !== 'kmb') {
      lastSelectedItemRef.current = null
      return
    }
    if (isKmbRouteFavorite(selectedItem)) return
    if (selectedItem === lastSelectedItemRef.current) return

    const restoredEntries = (selectedItem.entries ?? []).map((entry, idx) => {
      // Normalize old keys through the app company resolver: saved
      // kmb|A31 entries become lwb|A31 after the LWB split, and legacy
      // 3/4-part keys gain the empty gtfsId segment used by filter options.
      return {
        id: `restored-${idx}`,
        variantKey: routeVariantKey(parseVariantKey(entry.variantKey)),
      }
    })

    const nextDraftSelection =
      'stopId' in selectedItem
        ? { type: 'stop' as const, stopId: selectedItem.stopId }
        : 'stopIds' in selectedItem
          ? { type: 'stops' as const, stopIds: selectedItem.stopIds }
          : 'query' in selectedItem
            ? { type: 'contains' as const, query: selectedItem.query }
            : null

    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return

      setRouteFilter({
        routes: selectedItem.route ?? '',
        entries: restoredEntries,
      })
      if (nextDraftSelection) {
        setKmbDraftStopSelection(nextDraftSelection)
      }
      setKmbQuery(null)
      dispatchEta({ type: 'RESET' })
      lastSelectedItemRef.current = selectedItem
    })

    return () => {
      cancelled = true
    }
  }, [selectedItem])

  const prevQueryContextRef = React.useRef<KmbQueryContext | undefined>(undefined)
  React.useEffect(() => {
    if (!kmbDraftStopSelection) return
    if (!kmbRouteStops.length) return

    const currentContext: KmbQueryContext = {
      selection: kmbDraftStopSelection,
      routeFilter,
    }
    const prev = prevQueryContextRef.current
    prevQueryContextRef.current = currentContext

    if (!hasKmbQueryContextChanged(prev, currentContext)) return

    const nextQuery = buildKmbQueryFromDraft(kmbDraftStopSelection, routeFilter)

    dispatchEta({ type: 'RESET' })

    setKmbQuery(nextQuery)
    void refreshKmbEtaRef.current(nextQuery, { toastOnError: false, isInitialLoad: true })
  }, [kmbDraftStopSelection, kmbRouteStops.length, routeFilter, routeFilter.entries])

  const kmbResultsInfo = React.useMemo(() => {
    if (!kmbQuery) {
      return {
        title: t('kmb.title'),
        code: null,
      }
    }
    if (kmbQuery.mode === 'stop') {
      const stop = kmbStopsById.get(kmbQuery.stopId)
      if (stop) {
        const fullName = pickKmbStopTitle(stop, lang)
        const parsed = parseKmbStopNameCached(fullName, { isKmb: isKmbStop(stop), lang })
        return { title: parsed.name, code: parsed.stopCode }
      }
      return { title: `Stop ${kmbQuery.stopId}`, code: null }
    }
    if (kmbQuery.mode === 'stops') {
      const firstStop = kmbQuery.stopIds.map((stopId) => kmbStopsById.get(stopId)).find(Boolean)
      if (firstStop) {
        const fullName = pickKmbStopTitle(firstStop, lang)
        const parsed = parseKmbStopNameCached(fullName, { isKmb: isKmbStop(firstStop), lang })
        return { title: parsed.name, code: null }
      }
      return { title: t('kmb.selectedStops'), code: null }
    }
    return {
      title: tWithParams('kmb.containsStops', { query: kmbQuery.query.trim() }),
      code: null,
    }
  }, [kmbQuery, kmbStopsById, lang, t, tWithParams])

  const canFavorite =
    (kmbQuery?.mode === 'stop' && kmbQuery.stopId) ||
    (kmbQuery?.mode === 'stops' && kmbQuery.stopIds.length > 0) ||
    (kmbQuery?.mode === 'contains' && kmbQuery.query.trim().length >= 3) ||
    kmbDraftStopSelection?.type === 'stop' ||
    (kmbDraftStopSelection?.type === 'stops' && kmbDraftStopSelection.stopIds.length > 0) ||
    (kmbDraftStopSelection?.type === 'contains' && kmbDraftStopSelection.query.trim().length >= 3)

  React.useEffect(() => {
    canFavoriteRef.current = Boolean(canFavorite)
  }, [canFavorite, canFavoriteRef])

  const onSave = useKmbSave({
    lang,
    routeFilter,
    kmbQuery,
    kmbDraftStopSelection,
    kmbStopsById,
    canFavorite: Boolean(canFavorite),
    onAddFavorite,
    onAddRecent,
  })

  const isKeyphraseMode = kmbQuery?.mode === 'contains'
  const querySummary = React.useMemo<KmbPaneState['querySummary']>(() => {
    if (!kmbQuery) return null
    if (kmbQuery.mode === 'stop') return { mode: 'stop', stopId: kmbQuery.stopId }
    if (kmbQuery.mode === 'stops') return { mode: 'stops', stopIds: kmbQuery.stopIds }
    return { mode: 'contains', query: kmbQuery.query }
  }, [kmbQuery])

  const hasQuery = Boolean(kmbQuery)
  const multipleStops = kmbQuery?.mode === 'stops' || kmbQuery?.mode === 'contains'

  // ========== OPTIMIZATION: Precompute render groups to avoid work during render ==========
  // Flat mode reads .flat, sectioned modes read .byStopId. Skip the other
  // half so every poll does not group everything twice.
  const precomputedGroups = React.useMemo<PrecomputedGroups>(() => {
    return precomputeRenderGroups(kmbEtaByStopId, loadedStopIds, kmbFaresByVariantKey, {
      flat: !multipleStops,
      byStop: multipleStops,
    })
  }, [kmbEtaByStopId, loadedStopIds, kmbFaresByVariantKey, multipleStops])
  const title = kmbResultsInfo.title
  const stopCode = kmbResultsInfo.code

  const paneState = React.useMemo<KmbPaneState>(
    () => ({
      lang,
      routeFilter,
      querySummary,
      routeInfos: kmbRouteInfos,
      faresByVariantKey: kmbFaresByVariantKey,
      eta: kmbEta,
      etaByStopId: kmbEtaByStopId,
      loadedStopIds,
      loading: kmbEtaLoading,
      error: kmbEtaError,
      stale: kmbEtaStale,
      staleByStopId: kmbEtaStaleByStopId,
      lastUpdatedAt: kmbEtaLastUpdatedAt ?? undefined,
      hasQuery,
      multipleStops,
      isKeyphraseMode: isKeyphraseMode ?? false,
      title,
      stopCode,
      stops: kmbStops,
      refresh: stableRefresh,
      hasMoreStops,
      allStopIds,
      onLoadMore: stableOnLoadMore,
      precomputedGroups,
    }),
    [
      kmbEta,
      kmbEtaByStopId,
      kmbFaresByVariantKey,
      loadedStopIds,
      kmbEtaLoading,
      kmbEtaError,
      kmbEtaLastUpdatedAt,
      kmbEtaStale,
      kmbEtaStaleByStopId,
      hasQuery,
      multipleStops,
      title,
      stopCode,
      kmbRouteInfos,
      kmbStops,
      lang,
      querySummary,
      stableRefresh,
      routeFilter,
      isKeyphraseMode,
      hasMoreStops,
      allStopIds,
      stableOnLoadMore,
      precomputedGroups,
    ]
  )

  React.useEffect(() => {
    setKmbPaneState(paneState)
  }, [paneState])

  return (
    <div className="space-y-4">
      <StopSearch
        lang={lang}
        stops={kmbStops}
        searchIndex={stopSearchIndex}
        stopRoutesById={stopRoutesById}
        stopCompaniesById={stopCompaniesById}
        preferredJointOperator={jointRouteInfoOperator}
        preferredStopCompany={preferredStopCompany}
        value={kmbDraftStopSelection}
        onSelectStop={(stop) => {
          setKmbDraftStopSelection({ type: 'stop', stopId: stop.stopId })
          onAddRecent({
            id: `kmb:${stop.stopId}:__stop__`,
            mode: 'kmb',
            title: pickKmbStopTitle(stop, lang),
            stopId: stop.stopId,
          })
        }}
        onSelectStops={(stops) => {
          const stopIds = stops.map((s) => s.stopId)
          setKmbDraftStopSelection({ type: 'stops', stopIds })
          if (stops.length > 0) {
            const firstStop = stops[0]!
            const fullName = pickKmbStopTitle(firstStop, lang)
            const { name } = parseKmbStopNameCached(fullName, {
              isKmb: isKmbStop(firstStop),
              lang,
            })
            onAddRecent({
              id: `kmb:${stopIds.join(',')}:__stops__`,
              mode: 'kmb',
              title: name,
              stopIds,
            })
          }
        }}
        onSelectContains={(query) => {
          setKmbDraftStopSelection({ type: 'contains', query })
        }}
      />

      <RouteFilter
        lang={lang}
        value={routeFilter}
        options={kmbRouteStops.length ? kmbAvailableRouteVariants : []}
        onChange={(next) => setRouteFilter(next)}
      />

      {stopsError ? <p className="text-error m3-body-md">{stopsError}</p> : null}
      {routeStopsError ? <p className="text-error m3-body-md">{routeStopsError}</p> : null}

      <div className="border-outline-variant/15 mt-2 flex items-center justify-between gap-3 border-t pt-3">
        <FavoriteSaveButton onSave={onSave} label={t('common.save')} disabled={!canFavorite} />
        <span className="text-on-surface-variant m3-label-sm text-right">
          {loadingStops || loadingRouteStops ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="ui-spin h-3 w-3" />
              {t('common.loading')}
            </span>
          ) : (
            <>
              <span className="hidden sm:inline">
                {kmbStops.length.toLocaleString()} {t('kmb.stops')} ·{' '}
                {kmbRouteStops.length.toLocaleString()} {t('kmb.routeStops')}
              </span>
              <span className="sm:hidden">
                {kmbStops.length.toLocaleString()} {t('kmb.stops')}
              </span>
            </>
          )}
        </span>
      </div>
    </div>
  )
}
