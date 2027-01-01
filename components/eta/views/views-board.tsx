'use client'

import * as React from 'react'
import type { Company } from 'hk-bus-eta'
import { Clock, Loader2 } from 'lucide-react'

import { EmptyState } from '@/components/eta/empty-state'
import { ExpandedRowProvider } from '@/components/eta/expanded-row-context'
import { useNavTabActive } from '@/components/eta/keep-alive-panel'
import { ResultsHeader } from '@/components/eta/results-header'
import { RouteDepartureRow, StopSection, type StopChips } from '@/components/eta/results-kmb'
import { StaggerList, staggerClassForIndex } from '@/components/eta/stagger-list'
import { Button } from '@/components/ui/button'
import {
  fetchKmbRouteInfo,
  fetchKmbStopEtas,
  fetchKmbStops,
  type KmbEtaEntryWithLeg,
  type KmbRouteInfoLite,
} from '@/lib/eta/client'
import { parseVariantKey, routeVariantKey } from '@/lib/eta/eta-db-index'
import type { ScheduledFallback } from '@/lib/eta/headway/types'
import { useHeadwaySchedules } from '@/lib/eta/headway/use-headway-schedule'
import { translations, useTranslations } from '@/lib/eta/i18n'
import { parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { groupEtasByVariant, sortScheduledFirst, type EtaGroup } from '@/lib/eta/kmb-eta-groups'
import { usePaneStore } from '@/lib/eta/pane-store'
import { pickLang } from '@/lib/eta/pick-lang'
import { isStaleByFlagOrAge } from '@/lib/eta/stale'
import { isKmbStop } from '@/lib/eta/types'
import type { KmbStopSearchItem, UiLanguage } from '@/lib/eta/types'
import { useAutoRefresh } from '@/lib/eta/use-auto-refresh'
import {
  collectViewStopIds,
  filterViewStopEtas,
  orderViewStopSections,
  sortGroupsBySoonest,
  viewDisplayMode,
  type BoardView,
} from '@/lib/eta/views'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'

type Props = {
  lang: UiLanguage
  view: BoardView
}

const KMB_ETA_BATCH_SIZE = 100

function pickStopName(stop: KmbStopSearchItem | undefined, lang: UiLanguage): string {
  return stop ? pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang) : ''
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.message.toLowerCase().includes('aborted'))
  )
}

export function ViewsBoard({ lang, view }: Props) {
  const { t, tWithParams } = useTranslations(lang)
  const tabActive = useNavTabActive()
  const autoRefreshSeconds = useAppStore((s) => s.autoRefreshSeconds)
  const jointRouteInfoOperator = useAppStore((s) => s.jointRouteInfoOperator)
  const kmbStops = usePaneStore((s) => s.kmbStops)
  const setKmbStops = usePaneStore((s) => s.setKmbStops)

  const uniqueStopIds = React.useMemo(() => collectViewStopIds(view.entries), [view.entries])
  const stopIdsKey = uniqueStopIds.join(',')
  const entries = view.entries

  const [etaByStopId, setEtaByStopId] = React.useState<Record<string, KmbEtaEntryWithLeg[]>>({})
  const [fares, setFares] = React.useState<
    Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }>
  >({})
  const [staleByStopId, setStaleByStopId] = React.useState<
    Record<string, { stale: boolean; ageMs: number | null }>
  >({})
  const [routeInfos, setRouteInfos] = React.useState<Record<string, KmbRouteInfoLite>>({})
  const [loading, setLoading] = React.useState(stopIdsKey.length > 0)
  const [error, setError] = React.useState<string | null>(null)
  const [lastUpdatedAt, setLastUpdatedAt] = React.useState<number | null>(null)
  const [refreshSeq, setRefreshSeq] = React.useState(0)
  const [retrySeq, setRetrySeq] = React.useState(0)
  const fetchedInfoKeys = React.useRef(new Set<string>())
  const langRef = React.useRef(lang)
  React.useEffect(() => {
    langRef.current = lang
  }, [lang])

  React.useEffect(() => {
    if (kmbStops.length > 0) return
    let cancelled = false
    fetchKmbStops()
      .then((stops) => {
        if (!cancelled) setKmbStops(stops)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [kmbStops.length, setKmbStops])

  const bump = React.useCallback(() => setRefreshSeq((value) => value + 1), [])
  useAutoRefresh(tabActive ? autoRefreshSeconds * 1000 : 0, bump)

  React.useEffect(() => {
    const stopIds = stopIdsKey ? stopIdsKey.split(',') : []
    if (stopIds.length === 0) return

    let cancelled = false
    const controller = new AbortController()

    const chunks: string[][] = []
    for (let i = 0; i < stopIds.length; i += KMB_ETA_BATCH_SIZE) {
      chunks.push(stopIds.slice(i, i + KMB_ETA_BATCH_SIZE))
    }

    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const settled = await Promise.allSettled(
          chunks.map((chunk) =>
            fetchKmbStopEtas(chunk, {
              includeFares: true,
              preferredJointOperator: jointRouteInfoOperator,
              signal: controller.signal,
            })
          )
        )
        if (cancelled || controller.signal.aborted) return

        const nextByStopId: Record<string, KmbEtaEntryWithLeg[]> = {}
        const nextFares: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }> =
          {}
        const rawStale: Record<string, { stale: boolean; ageMs: number | null }> = {}
        const failedStopIds = new Set<string>()
        let allCached = true
        let succeeded = 0
        let lastError: unknown = null

        settled.forEach((item, index) => {
          if (item.status === 'rejected') {
            if (!isAbortError(item.reason)) lastError = item.reason
            allCached = false
            for (const stopId of chunks[index] ?? []) failedStopIds.add(stopId)
            return
          }
          const result = item.value
          succeeded += 1
          if (result.allCached !== true) allCached = false
          Object.assign(nextByStopId, result.byStopId ?? {})
          Object.assign(nextFares, result.faresByVariantKey ?? {})
          for (const [stopId, entry] of Object.entries(result.staleByStopId ?? {})) {
            rawStale[stopId] = entry
          }
          for (const stopId of result.truncatedStopIds ?? []) failedStopIds.add(stopId)
          for (const stopId of result.errors ?? []) failedStopIds.add(stopId)
        })

        if (succeeded === 0 && lastError && !isAbortError(lastError)) throw lastError

        setEtaByStopId(nextByStopId)
        setFares(nextFares)
        setStaleByStopId(
          Object.fromEntries(
            Object.entries(rawStale).map(([stopId, entry]) => [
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
        )
        setLastUpdatedAt((previous) => (allCached && previous !== null ? previous : Date.now()))
        if (failedStopIds.size > 0) {
          setError(
            translations.views.partialLoadFailed?.[langRef.current] ??
              'Some stops could not load ETAs.'
          )
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted || isAbortError(err)) return
        setError(err instanceof Error ? err.message : 'Failed to load ETAs')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [stopIdsKey, refreshSeq, retrySeq, jointRouteInfoOperator])

  const filteredByStop = React.useMemo(() => {
    const out = new Map<string, KmbEtaEntryWithLeg[]>()
    for (const stopId of uniqueStopIds) {
      out.set(stopId, filterViewStopEtas(entries, stopId, etaByStopId[stopId] ?? []))
    }
    return out
  }, [uniqueStopIds, entries, etaByStopId])

  const rawSections = React.useMemo(() => {
    return uniqueStopIds.map((stopId) => ({
      stopId,
      groups: groupEtasByVariant(filteredByStop.get(stopId) ?? [], fares),
    }))
  }, [uniqueStopIds, filteredByStop, fares])

  const scheduleBaseKeys = React.useMemo(
    () =>
      Array.from(new Set(rawSections.flatMap((section) => section.groups.map((g) => g.baseKey)))),
    [rawSections]
  )
  const scheduledByBaseKey: Record<string, ScheduledFallback> =
    useHeadwaySchedules(scheduleBaseKeys)

  const routedSections = React.useMemo(() => {
    return rawSections.map((section) => {
      const ordered = sortScheduledFirst(section.groups, scheduledByBaseKey)
      const live = ordered.filter((group) => group.hasEta)
      const withoutEta = ordered.filter((group) => !group.hasEta)
      return {
        stopId: section.stopId,
        groups: [...sortGroupsBySoonest(live), ...withoutEta],
      }
    })
  }, [rawSections, scheduledByBaseKey])

  const sortedSections = React.useMemo(
    () => orderViewStopSections(routedSections, view, uniqueStopIds),
    [routedSections, view, uniqueStopIds]
  )

  const flatGroups = React.useMemo(() => {
    const sectionByStopId = new Map(routedSections.map((section) => [section.stopId, section]))
    const rows = uniqueStopIds.flatMap((stopId) => {
      const section = sectionByStopId.get(stopId)
      return (section?.groups ?? []).map((group) => ({
        key: `${stopId}:${group.key}`,
        hasEta: group.hasEta,
        items: group.items,
        stopId,
        group,
      }))
    })
    return sortGroupsBySoonest(rows)
  }, [routedSections, uniqueStopIds])

  const routeInfoKeysKey = React.useMemo(() => {
    const keys = new Set<string>()
    for (const etas of filteredByStop.values()) {
      for (const eta of etas) {
        keys.add(
          routeVariantKey({
            co: String(eta.co ?? 'kmb') as Company,
            route: (eta.route ?? '').toUpperCase(),
            bound: eta.dir,
            serviceType: String(eta.service_type),
            gtfsId: eta.gtfsId,
          })
        )
      }
    }
    return Array.from(keys).sort().join(',')
  }, [filteredByStop])

  React.useEffect(() => {
    if (!routeInfoKeysKey) return
    const allMissing = routeInfoKeysKey
      .split(',')
      .filter((key) => key && !fetchedInfoKeys.current.has(key))
    if (allMissing.length === 0) return

    let cancelled = false
    const controller = new AbortController()
    const load = async () => {
      for (let offset = 0; offset < allMissing.length; offset += 30) {
        if (cancelled || controller.signal.aborted) return
        const batch = allMissing
          .slice(offset, offset + 30)
          .filter((key) => !fetchedInfoKeys.current.has(key))
        if (batch.length === 0) continue
        const fetched = await Promise.allSettled(
          batch.map(async (key) => {
            const parsed = parseVariantKey(key)
            const info = await fetchKmbRouteInfo({
              co: (parsed.co || 'kmb') as Company,
              route: parsed.route,
              direction: parsed.bound,
              serviceType: parsed.serviceType,
              gtfsId: parsed.gtfsId || undefined,
              signal: controller.signal,
            })
            return { key, info }
          })
        )
        if (cancelled || controller.signal.aborted) return
        const updates: Record<string, KmbRouteInfoLite> = {}
        for (const item of fetched) {
          if (item.status !== 'fulfilled') continue
          fetchedInfoKeys.current.add(item.value.key)
          updates[item.value.key] = item.value.info
        }
        if (Object.keys(updates).length > 0) {
          setRouteInfos((prev) => ({ ...prev, ...updates }))
        }
      }
    }
    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [routeInfoKeysKey])

  const stopLookup = React.useMemo(
    () => new Map(kmbStops.map((stop) => [stop.stopId, stop])),
    [kmbStops]
  )

  const stopChipsById = React.useMemo(() => {
    const next = new Map<string, StopChips>()
    for (const stopId of uniqueStopIds) {
      const stop = stopLookup.get(stopId)
      const fullName = stop ? pickStopName(stop, lang) : null
      const parsed = fullName
        ? parseKmbStopNameCached(fullName, { isKmb: isKmbStop(stop), lang })
        : null
      next.set(stopId, {
        stopId,
        fullName,
        name: parsed?.name ?? fullName ?? null,
        platform: parsed?.platform ?? null,
        stopCode: parsed?.stopCode ?? null,
      })
    }
    return next
  }, [uniqueStopIds, stopLookup, lang])

  const stale = Object.values(staleByStopId).some((entry) => entry.stale)
  const hasEtaData = etaByStopId && Object.keys(etaByStopId).length > 0
  const sortedGroupsByStop = React.useMemo(() => {
    const map = new Map<string, EtaGroup[]>()
    for (const section of sortedSections) map.set(section.stopId, section.groups)
    return map
  }, [sortedSections])
  const displayMode = viewDisplayMode(view)
  const modeLabel =
    displayMode === 'flat'
      ? `${t('views.allEtas')} · ${t('views.soonestFirst')}`
      : t('views.groupedByStop')

  return (
    <div>
      <ResultsHeader
        lang={lang}
        mode="kmb"
        title={view.name}
        icon={<Clock className="h-3.5 w-3.5 shrink-0" />}
        subtitle={`${tWithParams('views.combosCount', { count: entries.length })} · ${tWithParams(
          'views.stopsCount',
          { count: uniqueStopIds.length }
        )} · ${modeLabel}`}
        lastUpdatedAt={lastUpdatedAt}
        stale={stale}
        loading={loading}
        onRefresh={bump}
      />

      {loading && !hasEtaData ? (
        <div className="text-on-surface-variant m3-body-md flex items-center gap-2 py-6">
          <Loader2 className="ui-spin h-4 w-4" />
          {t('common.loading')}
        </div>
      ) : error && !hasEtaData ? (
        <EmptyState
          title={error}
          action={
            <Button
              variant="secondary"
              size="sm"
              className="rounded-full"
              onClick={() => setRetrySeq((seq) => seq + 1)}
            >
              {t('common.tryAgain')}
            </Button>
          }
        />
      ) : (
        <div data-expand-root>
          {error ? (
            <p className="text-error m3-body-md mb-3" aria-live="polite">
              {error}
            </p>
          ) : null}
          {displayMode === 'flat' ? (
            flatGroups.length === 0 ? (
              <EmptyState title={t('common.noScheduledBuses')} />
            ) : (
              <ExpandedRowProvider>
                <StaggerList>
                  {flatGroups.map((row, index) => {
                    const group = row.group
                    const chips = stopChipsById.get(row.stopId)
                    if (!chips) return null
                    return (
                      <RouteDepartureRow
                        key={row.key}
                        variantKey={`${group.key}|${row.stopId}`}
                        baseKey={group.baseKey}
                        items={group.items}
                        hasEta={group.hasEta}
                        hasFare={group.hasFare}
                        isArrivingLeg={group.isArrivingLeg}
                        routeInfos={routeInfos}
                        faresByVariantKey={fares}
                        lang={lang}
                        staggerClass={cn('ui-cv-row', staggerClassForIndex(index))}
                        stopChips={chips}
                        showStopName
                        scheduled={scheduledByBaseKey[group.baseKey] ?? null}
                      />
                    )
                  })}
                </StaggerList>
              </ExpandedRowProvider>
            )
          ) : (
            sortedSections.map((section, index) => (
              <ExpandedRowProvider key={section.stopId}>
                <StopSection
                  stopId={section.stopId}
                  stopInfo={stopLookup.get(section.stopId)}
                  groups={sortedGroupsByStop.get(section.stopId) ?? []}
                  routeInfos={routeInfos}
                  faresByVariantKey={fares}
                  lang={lang}
                  isFirst={index === 0}
                  stopLookup={stopLookup}
                  stopChipsById={stopChipsById}
                  scheduledByBaseKey={scheduledByBaseKey}
                />
              </ExpandedRowProvider>
            ))
          )}
        </div>
      )}
    </div>
  )
}
