'use client'

import { MapPin, TramFront } from 'lucide-react'
import * as React from 'react'

import { useNavTabActive } from '@/components/eta/keep-alive-panel'
import { RouteStopCard, RouteStopTimeline } from '@/components/eta/route-stop-timeline'
import { TickingSoonestPill } from '@/components/eta/ticking-eta'
import { RouteDrilldown } from '@/components/eta/views/route-drilldown'
import { EmptyState } from '@/components/eta/empty-state'
import { ResultsSkeleton } from '@/components/eta/results-skeleton'
import { StaggerList, staggerClassForIndex } from '@/components/eta/stagger-list'
import { LRT_STATIONS } from '@/lib/data/lrt-stations'
import { fetchLrtEtasForStop } from '@/lib/eta/client'
import { listLrtRoutes } from '@/lib/eta/direct/eta-db'
import { LINE_COLOR_FALLBACK, getLineColor } from '@/lib/eta/line-colors'
import { useTranslations } from '@/lib/eta/i18n'
import { pickLangZh } from '@/lib/eta/pick-lang'
import { lrtStopIdToStationId } from '@/lib/eta/lrt-stop-id'
import { promisePool } from '@/lib/eta/promise-pool'
import type { UiLanguage } from '@/lib/eta/types'
import { getReadableForeground } from '@/lib/ui/color'
import { cn } from '@/lib/utils'
import type { Eta, RouteListEntry } from 'hk-bus-eta'

function getLrtStationName(stationId: string, lang: UiLanguage): string {
  const station = LRT_STATIONS.find((s) => s.stationId === stationId)
  if (!station) return stationId
  return pickLangZh({ en: station.nameEn, zh: station.nameZh }, lang)
}

function getRouteDestination(dest: { en: string; zh: string }, lang: UiLanguage): string {
  return pickLangZh(dest, lang)
}

function sortRoutes(a: RouteListEntry, b: RouteListEntry): number {
  return (
    a.route.localeCompare(b.route, undefined, { numeric: true }) ||
    a.serviceType.localeCompare(b.serviceType)
  )
}

function mapEtaForPick(eta: Eta): { eta?: string; data_timestamp?: string } {
  return {
    eta: eta.eta,
    data_timestamp: (eta as { data_timestamp?: string }).data_timestamp,
  }
}

/**
 * Expandable Light Rail station card. Collapsed header shows the station
 * plus the soonest train; expanding lists the next trains on this route.
 */
function LrtRouteStopCard({
  stationId,
  seq,
  etas,
  lang,
  color,
  onSelectStation,
}: {
  stationId: string
  seq: number
  etas: Eta[]
  lang: UiLanguage
  color: string
  onSelectStation?: (stationId: string, name: string) => void
}) {
  const [expanded, setExpanded] = React.useState(false)
  const { t, tWithParams } = useTranslations(lang)
  const name = getLrtStationName(stationId, lang)

  const sorted = React.useMemo(
    () =>
      [...etas]
        .filter((entry) => Boolean(entry.eta))
        .sort((a, b) => new Date(a.eta).getTime() - new Date(b.eta).getTime()),
    [etas]
  )
  const visible = sorted.slice(0, 3)

  const panel =
    visible.length === 0 ? (
      <div className="text-on-surface-variant m3-body-md">{t('lrt.noScheduledTrains')}</div>
    ) : (
      <div className="space-y-1">
        {visible.map((entry, entryIdx) => {
          const remark = entry.remark
          const cars = remark.en.match(/▭+/) ?? remark.zh.match(/▭+/)
          const carCount = cars?.[0] ? cars[0].length : 1
          const destName =
            pickLangZh({ en: entry.dest?.en ?? '', zh: entry.dest?.zh ?? '' }, lang) || name
          return (
            <div
              key={`${entryIdx}:${entry.eta}`}
              className="flex items-center justify-between gap-3 py-0.5"
            >
              <div className="text-on-surface m3-body-md min-w-0 flex-1 truncate font-medium">
                {destName}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-on-surface-variant m3-label-md">
                  {tWithParams('lrt.trainCars', { count: carCount })}
                </span>
                <TickingSoonestPill
                  etas={[{ eta: entry.eta, data_timestamp: undefined }]}
                  lang={lang}
                  className="text-on-surface font-tabular m3-body-md shrink-0 font-semibold"
                />
              </div>
            </div>
          )
        })}
      </div>
    )

  return (
    <RouteStopCard
      expanded={expanded}
      onToggle={() => setExpanded((v) => !v)}
      color={color}
      seq={seq}
      name={name}
      subtitle={stationId}
      eta={<TickingSoonestPill etas={etas.map(mapEtaForPick)} lang={lang} />}
      panel={panel}
      toggleLabel={name}
      selectLabel={onSelectStation ? t('common.viewEtas') : undefined}
      onSelect={onSelectStation ? () => onSelectStation(stationId, name) : undefined}
    />
  )
}

export function LrtRoutesView({
  lang,
  onSelectStation,
  autoRefreshSeconds,
}: {
  lang: UiLanguage
  onSelectStation?: (stationId: string, name: string) => void
  /** Honours the global refresh setting, including off (0). */
  autoRefreshSeconds?: number
}) {
  const { t } = useTranslations(lang)
  const tabActive = useNavTabActive()
  const [routes, setRoutes] = React.useState<RouteListEntry[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [retryKey, setRetryKey] = React.useState(0)
  const [selectedRoute, setSelectedRoute] = React.useState<RouteListEntry | null>(null)
  const [stopEtas, setStopEtas] = React.useState<Record<string, Eta[]>>({})

  React.useEffect(() => {
    const controller = new AbortController()
    listLrtRoutes({ signal: controller.signal })
      .then((load) => {
        setRoutes([...load.routes].sort(sortRoutes))
        setError(null)
        // Stale-while-revalidate: pick up the rebuilt list when the
        // background revalidation lands, keeping a failed rebuild silent.
        if (load.refreshed) {
          load.refreshed
            .then((fresh) => {
              if (!controller.signal.aborted) setRoutes([...fresh].sort(sortRoutes))
            })
            .catch(() => {})
        }
      })
      .catch((err) => {
        // A cleanup abort is not an error worth surfacing.
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : t('errors.updateFailedGeneric'))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => {
      controller.abort()
    }
  }, [t, retryKey])

  const handleRetryRoutes = React.useCallback(() => {
    setError(null)
    setLoading(true)
    setRetryKey((k) => k + 1)
  }, [])

  const stationIds = React.useMemo(() => {
    if (!selectedRoute) return []
    return (selectedRoute.stops.lightRail ?? [])
      .map((stopId) => lrtStopIdToStationId(stopId))
      .filter((id): id is string => id !== null)
  }, [selectedRoute])

  React.useEffect(() => {
    if (!tabActive) return
    if (!selectedRoute || stationIds.length === 0) return

    // One controller per route selection: aborting on cleanup frees the
    // pool and its in-flight station fetches immediately, so switching
    // routes or language never stacks a second fetch storm on the first
    // (issue #152). hk-bus-eta requests themselves are not cancellable,
    // but their awaits settle and the per-fetch timeout bounds them.
    const controller = new AbortController()
    const signal = controller.signal
    let inFlight = false
    const bound = selectedRoute.bound.lightRail ?? ''
    const route = selectedRoute.route
    const serviceType = selectedRoute.serviceType

    const load = async () => {
      if (signal.aborted || inFlight) return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      inFlight = true
      try {
        const results = await promisePool(
          stationIds,
          4,
          async (stationId) => {
            const etas = await fetchLrtEtasForStop(
              {
                route,
                bound,
                serviceType,
                stationId,
                language: lang,
              },
              { signal }
            )
            return { stationId, etas }
          },
          { signal }
        )

        if (signal.aborted) return

        const next: Record<string, Eta[]> = {}
        for (const result of results) {
          if (result.status === 'fulfilled') {
            next[result.value.stationId] = result.value.etas
          }
        }
        setStopEtas(next)
      } catch (err) {
        // promisePool only rejects when this effect's signal aborted
        // mid-run; workers catch their own per-station errors into the
        // settled results above. Anything else is unexpected: keep it
        // visible rather than silently dropping a whole ETA round.
        if (!signal.aborted) console.error('[LRT] Station ETA load failed', err)
      } finally {
        inFlight = false
      }
    }

    void load()

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisibility)

    // Follow the global refresh setting instead of a hardcoded 30s.
    // Off (0) still loads once and still reloads on tab-visible.
    const intervalMs = (autoRefreshSeconds ?? 30) * 1000
    if (intervalMs <= 0) {
      return () => {
        controller.abort()
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }
    const interval = window.setInterval(() => {
      void load()
    }, intervalMs)

    return () => {
      controller.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [selectedRoute, stationIds, lang, autoRefreshSeconds, tabActive])

  const lineColor = selectedRoute ? getLineColor(selectedRoute.route) : LINE_COLOR_FALLBACK

  return (
    <div className="lg:bg-surface-container-low lg:rounded-[1.5rem] lg:border lg:border-[var(--outline-variant)]/15 lg:p-4 lg:shadow-sm">
      <div className="m3-title-md text-on-surface mb-2 flex items-center gap-2 lg:mb-3">
        <TramFront className="h-5 w-5" />
        {t('lrt.title')} · {t('common.routes')}
      </div>

      {!selectedRoute ? (
        <>
          {loading && <ResultsSkeleton />}
          {!loading && error && routes.length === 0 && (
            <EmptyState
              title={t('common.wentWrong')}
              hint={error}
              action={
                <button
                  type="button"
                  onClick={handleRetryRoutes}
                  className="bg-primary text-on-primary m3-label-lg ui-press mt-2 inline-flex min-h-[44px] items-center rounded-full px-5 py-2 transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none"
                >
                  {t('common.tryAgain')}
                </button>
              }
            />
          )}
          {!loading && (!error || routes.length > 0) && routes.length > 0 && (
            <StaggerList className="space-y-2 sm:space-y-3">
              {routes.map((route, idx) => {
                const color = getLineColor(route.route)
                const fg = getReadableForeground(color)
                return (
                  <button
                    key={`${route.route}|${route.serviceType}|${route.bound.lightRail}`}
                    type="button"
                    onClick={() => {
                      setStopEtas({})
                      setSelectedRoute(route)
                    }}
                    className={cn(
                      'bg-surface-container hover:bg-surface-container-high ui-press w-full rounded-2xl text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
                      staggerClassForIndex(idx)
                    )}
                  >
                    <div className="flex items-center gap-3 p-3 sm:gap-4 sm:p-4">
                      <span
                        className={cn('m3-title-md rounded-xl px-3 py-1.5 shadow-sm', fg)}
                        style={{ backgroundColor: color }}
                      >
                        {route.route}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="m3-body-md text-on-surface truncate">
                          {getRouteDestination(route.dest, lang)}
                        </div>
                        <div className="text-on-surface-variant m3-label-md">
                          {route.serviceType !== '1'
                            ? `${t('common.route')} · ${route.serviceType}`
                            : t('common.route')}
                        </div>
                      </div>
                    </div>
                  </button>
                )
              })}
            </StaggerList>
          )}
        </>
      ) : (
        <RouteDrilldown
          lang={lang}
          onBack={() => {
            setStopEtas({})
            setSelectedRoute(null)
          }}
          title={
            <>
              <span
                className="m3-title-md rounded-full px-3 py-1.5 sm:px-4 sm:py-2"
                style={{
                  backgroundColor: lineColor,
                  color: getReadableForeground(lineColor) === 'text-white' ? '#fff' : '#000',
                }}
              >
                {selectedRoute.route}
              </span>
              <span className="text-on-surface-variant m3-body-md min-w-0 truncate">
                {getRouteDestination(selectedRoute.dest, lang)}
              </span>
            </>
          }
        >
          <div className="lg:bg-surface-container lg:rounded-2xl lg:p-4">
            <div className="m3-title-md text-on-surface mb-2 flex items-center gap-2 lg:mb-3">
              <MapPin className="h-5 w-5" />
              {t('lrt.stations')}
              <span className="text-on-surface-variant m3-body-md ml-auto">
                {stationIds.length}
              </span>
            </div>

            <RouteStopTimeline
              key={`${selectedRoute.route}|${selectedRoute.serviceType}|${selectedRoute.bound.lightRail}`}
            >
              {stationIds.map((stationId, idx) => (
                <LrtRouteStopCard
                  key={`${stationId}-${idx}`}
                  stationId={stationId}
                  seq={idx + 1}
                  etas={stopEtas[stationId] ?? []}
                  lang={lang}
                  color={lineColor}
                  onSelectStation={onSelectStation}
                />
              ))}
            </RouteStopTimeline>
          </div>
        </RouteDrilldown>
      )}
    </div>
  )
}
