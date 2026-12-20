import type { AppCompany } from '@/lib/eta/companies'

import {
  KMB_ROUTES_CACHE_KEY,
  KMB_ROUTE_STOPS_CACHE_KEY,
  KMB_STOPS_CACHE_KEY,
  kmbStopEtaKey,
} from '@/lib/eta/cache/keys'
import { isKmbStop } from '@/lib/eta/types'
import { CACHE_POLICIES } from '@/lib/eta/cache/policy'
import type { KmbRouteStopLite } from '@/lib/eta/client'
import {
  fetchKmbEtasForStop,
  findKmbRouteInfo,
  getEtaDbHolidays,
  getEtaDbIndexes,
  listKmbRouteStops,
  listKmbRoutes,
  listKmbStops,
  type KmbEta,
} from '@/lib/eta/direct/eta-db'
import { computeEtaLeg, getCachedKmbVariantStops, getStopToTerminusFare } from '@/lib/eta/kmb-fares'
import { promisePool } from '@/lib/eta/promise-pool'

import { getAdaptiveConcurrency } from '@/lib/eta/http'
import { getCachedValue, normalizeDirection } from '@/lib/eta/direct/shared'

export type KmbStop = {
  stop: string
  co?: string
  name_en: string
  name_tc: string
  name_sc: string
  lat: string | number
  long: string | number
  isKmb: boolean
}

export type KmbEtaEntry = {
  co: string
  route: string
  dir: 'I' | 'O' | string
  service_type: number | string
  seq: number
  stop: string
  /** Region discriminator for same-number routes (GMB HKI/Kowloon/NT). Empty for KMB official rows and legacy data. */
  gtfsId?: string
  region?: string
  /** Jointly operated route metadata. Empty on single-operator rows. */
  operators?: string[]
  jointVariantKey?: string
  jointGroupKey?: string
  /** Operator used for grouping and primary-operator display. */
  groupCo?: string
  /** Stop id that produced this ETA when it came from a paired stop. */
  sourceStopId?: string
  dest_en: string
  dest_tc: string
  dest_sc: string
  eta_seq: number
  eta: string
  rmk_en: string
  rmk_tc: string
  rmk_sc: string
  data_timestamp: string
}

/** ETA entry augmented with leg info for circular route disambiguation */
export type KmbEtaEntryWithLeg = KmbEtaEntry & {
  /** "A" = departing leg (closer to first stop occurrence), "B" = arriving leg (closer to last stop occurrence), null = not a circular stop */
  leg: 'A' | 'B' | null
}

function mapKmbEtaEntry(eta: KmbEta, stopId: string): KmbEtaEntry {
  return {
    co: String(eta.co ?? 'kmb').toLowerCase(),
    route: eta.route,
    dir: eta.dir,
    service_type: eta.serviceType,
    seq: eta.seq,
    stop: stopId,
    gtfsId: eta.gtfsId ? String(eta.gtfsId) : undefined,
    region: eta.region,
    operators: eta.operators,
    jointVariantKey: eta.jointVariantKey,
    jointGroupKey: eta.jointGroupKey,
    groupCo: eta.groupCo,
    sourceStopId: eta.sourceStopId,
    dest_en: eta.dest_en ?? eta.dest?.en ?? '',
    dest_tc: eta.dest_tc ?? eta.dest?.zh ?? '',
    dest_sc: eta.dest_sc ?? eta.dest_tc ?? eta.dest?.zh ?? '',
    eta_seq: eta.etaSeq,
    eta: eta.eta ?? '',
    rmk_en: eta.rmk_en ?? eta.remark?.en ?? '',
    rmk_tc: eta.rmk_tc ?? eta.remark?.zh ?? '',
    rmk_sc: eta.rmk_sc ?? eta.rmk_tc ?? eta.remark?.zh ?? '',
    data_timestamp: eta.data_timestamp ?? new Date().toISOString(),
  }
}

export async function getKmbStops(): Promise<KmbStop[]> {
  const { value } = await getCachedValue({
    key: KMB_STOPS_CACHE_KEY,
    policyKey: 'etaDb',
    policy: CACHE_POLICIES.etaDb,
    fetcher: async () => {
      const stops = await listKmbStops()
      return stops.map((stop) => ({
        stop: stop.stopId,
        name_en: stop.nameEn,
        name_tc: stop.nameTc,
        name_sc: stop.nameSc,
        lat: stop.lat,
        long: stop.lng,
        isKmb: isKmbStop(stop),
      }))
    },
  })

  return value
}

/**
 * Fetch ETAs at a stop using the Stop ETA API (one call returns every
 * route at the stop). Supersedes the old per-route getKmbEta helper.
 * See: https://data.etabus.gov.hk - Stop ETA API (/v1/transport/kmb/stop-eta/{stop_id})
 */
export async function getKmbStopEta(stopId: string): Promise<KmbEtaEntry[]> {
  const etas = await fetchKmbEtasForStop({
    stopId,
    language: 'tc',
  })
  return etas.map((eta) => mapKmbEtaEntry(eta, stopId))
}

export type KmbRouteStopEntry = {
  co: AppCompany
  route: string
  bound: 'I' | 'O' | string
  service_type: number | string
  seq: number | string
  stop: string
  gtfsId: string
  region: string
  operators?: string[]
  routeGroupKey?: string
  jointVariantKey?: string
  jointGroupKey?: string
  siblingStopIds?: string[]
}

export async function getKmbRouteStops(): Promise<KmbRouteStopEntry[]> {
  const { value } = await getCachedValue({
    key: KMB_ROUTE_STOPS_CACHE_KEY,
    policyKey: 'etaDb',
    policy: CACHE_POLICIES.etaDb,
    fetcher: async () => {
      const routeStops = await listKmbRouteStops()
      return routeStops.map((entry) => ({
        co: entry.co,
        route: entry.route,
        bound: entry.bound,
        service_type: entry.serviceType,
        seq: entry.seq,
        stop: entry.stopId,
        gtfsId: entry.gtfsId,
        region: entry.region,
        operators: entry.operators,
        routeGroupKey: entry.routeGroupKey,
        jointVariantKey: entry.jointVariantKey,
        jointGroupKey: entry.jointGroupKey,
        siblingStopIds: entry.siblingStopIds,
      }))
    },
  })

  return value
}

export type KmbRouteInfo = {
  co: AppCompany
  route: string
  bound: 'I' | 'O' | string
  service_type: number | string
  gtfsId: string
  region: string
  operators?: string[]
  routeGroupKey?: string
  jointVariantKey?: string
  orig_en: string
  orig_tc: string
  orig_sc: string
  dest_en: string
  dest_tc: string
  dest_sc: string
}

export type KmbRouteListEntry = {
  co: AppCompany
  route: string
  bound: 'I' | 'O' | string
  service_type: number | string
  gtfsId: string
  region: string
  operators?: string[]
  routeGroupKey?: string
  jointVariantKey?: string
  orig_en: string
  orig_tc: string
  orig_sc: string
  dest_en: string
  dest_tc: string
  dest_sc: string
  data_timestamp?: string
}

export async function getKmbRouteList(): Promise<KmbRouteListEntry[]> {
  const { value } = await getCachedValue({
    key: KMB_ROUTES_CACHE_KEY,
    policyKey: 'etaDb',
    policy: CACHE_POLICIES.etaDb,
    fetcher: async () => {
      const routes = await listKmbRoutes()
      return routes.map((entry) => ({
        co: entry.co,
        route: entry.route,
        bound: entry.bound,
        service_type: entry.serviceType,
        gtfsId: entry.gtfsId,
        region: entry.region,
        operators: entry.operators,
        routeGroupKey: entry.routeGroupKey,
        jointVariantKey: entry.jointVariantKey,
        orig_en: entry.origin.en,
        orig_tc: entry.origin.tc,
        orig_sc: entry.origin.sc,
        dest_en: entry.destination.en,
        dest_tc: entry.destination.tc,
        dest_sc: entry.destination.sc,
      }))
    },
  })

  return value
}

export async function getKmbRouteInfo(params: {
  co?: AppCompany
  route: string
  direction: 'I' | 'O' | 'inbound' | 'outbound' | string
  serviceType: string
  /** Upstream gtfsId selecting one region of a same-number family. Omit for the legacy family fallback. */
  gtfsId?: string
  signal?: AbortSignal
}): Promise<KmbRouteInfo> {
  if (params.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }
  const bound = normalizeDirection(params.direction)
  const info = await findKmbRouteInfo({
    co: params.co,
    route: params.route,
    bound,
    serviceType: params.serviceType,
    gtfsId: params.gtfsId,
    signal: params.signal,
  })
  if (params.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }

  if (!info) {
    throw new Error('KMB route info not found')
  }

  return {
    co: info.co,
    route: info.route,
    bound: info.bound,
    service_type: info.serviceType,
    gtfsId: info.gtfsId,
    region: info.region,
    operators: info.operators,
    routeGroupKey: info.routeGroupKey,
    jointVariantKey: info.jointVariantKey,
    orig_en: info.origin.en,
    orig_tc: info.origin.tc,
    orig_sc: info.origin.sc,
    dest_en: info.destination.en,
    dest_tc: info.destination.tc,
    dest_sc: info.destination.sc,
  }
}

const KMB_CONCURRENCY_FAST = 5
const KMB_CONCURRENCY_MEDIUM = 3
const KMB_CONCURRENCY_SLOW = 2
const MAX_ETAS_PER_VARIANT = 3

export type KmbStopEtasResponse = {
  byStopId: Record<string, KmbEtaEntryWithLeg[]>
  faresByVariantKey?: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }>
  errors: string[]
  cached: number
  fetched: number
  staleByStopId?: Record<string, { stale: boolean; ageMs: number | null }>
  truncatedStopIds?: string[]
  /**
   * True when every requested stop was served from cache. Callers use it
   * to avoid bumping lastUpdatedAt on cache hits, so "just now" and the
   * age-based stale check reflect the data, not the poll tick.
   */
  allCached?: boolean
}

export async function fetchKmbStopEtas(
  stopIds: string[],
  options?: {
    routeFilter?: string
    /** Single-route hint narrowing per-stop candidate fetches to this route. */
    route?: string
    /** Service-type hint narrowing per-stop candidate fetches. */
    serviceType?: string
    includeFares?: boolean
    preferredJointOperator?: string | null
    signal?: AbortSignal
  }
): Promise<KmbStopEtasResponse> {
  if (options?.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }
  const dedupedStopIds = Array.from(new Set(stopIds))
  const uniqueStopIds = dedupedStopIds.slice(0, 100)
  const truncatedStopIds = dedupedStopIds.length > 100 ? dedupedStopIds.slice(100) : []
  const routeFilterSet = options?.routeFilter
    ? new Set(
        options.routeFilter
          .split(',')
          .map((r) => r.trim().toUpperCase())
          .filter(Boolean)
      )
    : null

  const byVariantStops = await getCachedKmbVariantStops(async () => {
    const routeStops = await listKmbRouteStops()
    const lite: KmbRouteStopLite[] = routeStops
      .map((entry) => ({
        co: entry.co,
        route: entry.route,
        bound: entry.bound,
        serviceType: String(entry.serviceType),
        seq: entry.seq,
        stopId: entry.stopId,
        gtfsId: entry.gtfsId,
        region: entry.region,
        operators: entry.operators,
        routeGroupKey: entry.routeGroupKey,
        jointVariantKey: entry.jointVariantKey,
        jointGroupKey: entry.jointGroupKey,
        siblingStopIds: entry.siblingStopIds,
      }))
      .filter((entry) => entry.route && entry.stopId)
    return lite
  })

  const byStopId: Record<string, KmbEtaEntryWithLeg[]> = {}
  const errors: string[] = []
  const staleByStopId: Record<string, { stale: boolean; ageMs: number | null }> = {}
  let cached = 0
  let fetched = 0

  const concurrency = getAdaptiveConcurrency(
    KMB_CONCURRENCY_FAST,
    KMB_CONCURRENCY_MEDIUM,
    KMB_CONCURRENCY_SLOW
  )
  const signal = options?.signal
  const results = await promisePool(
    uniqueStopIds,
    concurrency,
    async (stopId) => {
      const cacheKey = kmbStopEtaKey(
        stopId,
        options?.preferredJointOperator,
        options?.route,
        options?.serviceType
      )

      const cachedValue = await getCachedValue<KmbEtaEntryWithLeg[]>({
        key: cacheKey,
        policyKey: 'kmbStopEta',
        policy: CACHE_POLICIES.kmbStopEta,
        allowStale: true,
        staleMaxMs: CACHE_POLICIES.kmbStopEta.maxStaleMs,
        signal,
        fetcher: async () => {
          const results = await fetchKmbEtasForStop({
            stopId,
            route: options?.route,
            serviceType: options?.serviceType,
            language: 'tc',
            preferredOperator: options?.preferredJointOperator,
            signal,
          })
          return results.map((entry, idx) => ({
            ...mapKmbEtaEntry(entry, stopId),
            eta_seq: entry.etaSeq ?? idx + 1,
            leg: null,
          }))
        },
      })

      if (cachedValue.cached) cached += 1
      if (!cachedValue.cached) fetched += 1
      if (cachedValue.stale) {
        // stale entry served from cache
      }
      staleByStopId[stopId] = {
        stale: cachedValue.stale,
        ageMs: cachedValue.ageMs,
      }

      return { stopId, eta: cachedValue.value }
    },
    { signal }
  )

  for (let i = 0; i < results.length; i += 1) {
    const result = results[i]
    if (!result) continue
    if (result.status === 'rejected') {
      const stopId = uniqueStopIds[i]
      if (stopId) {
        errors.push(stopId)
      }
      continue
    }

    const { stopId, eta } = result.value

    let filtered: KmbEtaEntryWithLeg[] = eta
    if (routeFilterSet && routeFilterSet.size > 0) {
      filtered = eta.filter((entry) => routeFilterSet.has((entry.route ?? '').toUpperCase()))
    }

    const byVariant = new Map<string, KmbEtaEntryWithLeg[]>()
    for (const entry of filtered) {
      const route = String(entry.route ?? '').toUpperCase()
      const dir = String(entry.dir ?? '')
      const serviceType = String(entry.service_type ?? '')
      const co = String(entry.co ?? 'kmb')
      const gtfsId = String(entry.gtfsId ?? '').trim()
      const jointVariantKey = String(entry.jointVariantKey ?? '').trim()
      // Joint rows share a canonical direction under the primary operator,
      // so bucket by the grouping operator. Otherwise KMB and CTB halves
      // land in separate buckets and each is truncated to 3.
      const groupCo = String(entry.groupCo ?? co)
      const bucketCo = jointVariantKey ? groupCo : co

      const etaSeq = entry.seq
      let leg = computeEtaLeg({
        co,
        route,
        dir,
        serviceType,
        gtfsId,
        stopId,
        etaSeq,
        byVariantStops,
      })
      // Circular joint routes canonicalize `dir` to the primary operator's
      // bound, which may not exist for the actual operator (KMB inbound is
      // CTB outbound). Retry under the grouping operator before giving up,
      // so the merged row does not split on a null leg suffix.
      if (!leg && jointVariantKey && groupCo !== co) {
        leg = computeEtaLeg({
          co: groupCo,
          route,
          dir,
          serviceType,
          gtfsId,
          stopId,
          etaSeq,
          byVariantStops,
        })
      }

      const legSuffix = leg ?? '_'
      const scope = jointVariantKey || gtfsId
      const key = scope
        ? `${bucketCo}|${route}|${dir}|${serviceType}|${scope}|${legSuffix}`
        : `${bucketCo}|${route}|${dir}|${serviceType}|${legSuffix}`

      const existing = byVariant.get(key) ?? []
      const cap = jointVariantKey ? MAX_ETAS_PER_VARIANT * 2 : MAX_ETAS_PER_VARIANT
      if (existing.length < cap) {
        existing.push({
          ...entry,
          eta_seq: entry.eta_seq ?? entry.seq,
          leg,
        })
        byVariant.set(key, existing)
      }
    }

    const trimmed = Array.from(byVariant.values())
      .flat()
      .map((entry) => ({
        ...entry,
        stop: stopId,
      }))
      .sort((a, b) => {
        const coCmp = String(a.co ?? '').localeCompare(String(b.co ?? ''))
        if (coCmp !== 0) return coCmp
        const routeCmp = (a.route ?? '').localeCompare(b.route ?? '', undefined, { numeric: true })
        if (routeCmp !== 0) return routeCmp
        return (a.eta_seq ?? 0) - (b.eta_seq ?? 0)
      })

    byStopId[stopId] = trimmed
  }

  let faresByVariantKey:
    Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }> | undefined

  if (options?.includeFares) {
    faresByVariantKey = {}
    const [{ routeVariantIndex }, holidays] = await Promise.all([
      getEtaDbIndexes(),
      getEtaDbHolidays(),
    ])
    const fareDate = new Date()

    // Collect unique fare variants to avoid duplicate lookups
    const fareVariants = new Map<
      string,
      {
        co: string
        route: string
        dir: string
        serviceType: string
        gtfsId: string
        jointVariantKey: string
        stopId: string
        destCandidates: string[]
      }
    >()
    for (const [stopId, entries] of Object.entries(byStopId)) {
      for (const entry of entries) {
        // Joint rows group under the primary operator with the joint scope,
        // so key fares by the display base key instead of the actual
        // operator/gtfsId pair that never matches it.
        const co = String(entry.groupCo ?? entry.co ?? 'kmb')
        const route = String(entry.route ?? '').toUpperCase()
        const dir = String(entry.dir ?? '')
        const serviceType = String(entry.service_type ?? '')
        const gtfsId = String(entry.gtfsId ?? '').trim()
        const jointVariantKey = String(entry.jointVariantKey ?? '').trim()
        const scope = jointVariantKey || gtfsId
        const vKey = scope
          ? `${co}|${route}|${dir}|${serviceType}|${scope}`
          : `${co}|${route}|${dir}|${serviceType}`

        if (fareVariants.has(vKey)) continue

        const destCandidates = [entry.dest_en, entry.dest_tc, entry.dest_sc]
          .filter(Boolean)
          .map(String)
        fareVariants.set(vKey, {
          co,
          route,
          dir,
          serviceType,
          gtfsId,
          jointVariantKey,
          stopId,
          destCandidates,
        })
      }
    }

    const variantArray = Array.from(fareVariants.entries())
    const fareResults = await promisePool(variantArray, 5, async ([vKey, variant]) => {
      const fare = getStopToTerminusFare({
        ...variant,
        etaDestCandidates: variant.destCandidates,
        byVariantStops,
        routeVariantIndex,
        date: fareDate,
        holidays,
      })
      return { vKey, fare }
    })

    for (const result of fareResults) {
      if (!result) continue
      if (result.status === 'fulfilled' && result.value.fare) {
        faresByVariantKey[result.value.vKey] = result.value.fare
      }
    }
  }

  return {
    byStopId,
    faresByVariantKey,
    errors,
    cached,
    fetched,
    staleByStopId,
    allCached: uniqueStopIds.length > 0 && fetched === 0 && errors.length === 0,
    ...(truncatedStopIds.length > 0 ? { truncatedStopIds } : null),
  }
}

export type KmbFareVariant = {
  co: AppCompany
  route: string
  dir: string
  serviceType: string
  gtfsId?: string
  /** Joint scope matching the grouped display base key (`jointv:`/`jointc:`). */
  jointVariantKey?: string
  stopId: string
  destCandidates?: string[]
}

export type KmbFaresResponse = {
  faresByVariantKey: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }>
}

export async function fetchKmbFares(variants: KmbFareVariant[]): Promise<KmbFaresResponse> {
  const [byVariantStops, { routeVariantIndex }, holidays] = await Promise.all([
    getCachedKmbVariantStops(async () => {
      const routeStops = await listKmbRouteStops()
      const lite: KmbRouteStopLite[] = routeStops
        .map((entry) => ({
          co: entry.co,
          route: entry.route,
          bound: entry.bound,
          serviceType: String(entry.serviceType),
          seq: entry.seq,
          stopId: entry.stopId,
          gtfsId: entry.gtfsId,
          region: entry.region,
          operators: entry.operators,
          routeGroupKey: entry.routeGroupKey,
          jointVariantKey: entry.jointVariantKey,
          jointGroupKey: entry.jointGroupKey,
          siblingStopIds: entry.siblingStopIds,
        }))
        .filter((entry) => entry.route && entry.stopId)
      return lite
    }),
    getEtaDbIndexes(),
    getEtaDbHolidays(),
  ])
  const fareDate = new Date()

  // Deduplicate by display key: joint rows share the joint scope under
  // the grouping operator, so the stored key must match the grouped row.
  const uniqueVariants = new Map<string, KmbFareVariant>()
  for (const v of variants) {
    const co = String(v.co ?? 'kmb')
    const route = v.route.toUpperCase()
    const gtfsId = String(v.gtfsId ?? '').trim()
    const jointVariantKey = String(v.jointVariantKey ?? '').trim()
    const scope = jointVariantKey || gtfsId
    const vKey = scope
      ? `${co}|${route}|${v.dir}|${v.serviceType}|${scope}`
      : `${co}|${route}|${v.dir}|${v.serviceType}`
    if (!uniqueVariants.has(vKey)) {
      uniqueVariants.set(vKey, v)
    }
  }

  const variantArray = Array.from(uniqueVariants.entries())
  const results = await promisePool(variantArray, 5, async ([vKey, v]) => {
    const co = String(v.co ?? 'kmb')
    const route = v.route.toUpperCase()
    const fare = getStopToTerminusFare({
      co,
      route,
      dir: v.dir,
      serviceType: v.serviceType,
      gtfsId: v.gtfsId,
      stopId: v.stopId,
      etaDestCandidates: v.destCandidates ?? [],
      byVariantStops,
      routeVariantIndex,
      date: fareDate,
      holidays,
    })
    return { vKey, fare }
  })

  const faresByVariantKey: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }> =
    {}
  for (const result of results) {
    if (!result) continue
    if (result.status === 'fulfilled' && result.value.fare) {
      faresByVariantKey[result.value.vKey] = result.value.fare
    }
  }

  return { faresByVariantKey }
}
