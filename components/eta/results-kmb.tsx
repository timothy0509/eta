'use client'

import { ChevronDown, Clock, Info, Loader2 } from 'lucide-react'
import * as React from 'react'

import type { EtaGroup, PrecomputedGroups } from '@/lib/eta/kmb-eta-groups'
import {
  buildDefaultKey,
  formatEtaOrdinals,
  groupEtasByVariant,
  sortScheduledFirst,
} from '@/lib/eta/kmb-eta-groups'
import { variantFamilyKey } from '@/lib/eta/eta-db-index'
import type { ScheduledFallback } from '@/lib/eta/headway/types'
import {
  useHeadwayIndex,
  useHeadwaySchedule,
  useHeadwaySchedules,
} from '@/lib/eta/headway/use-headway-schedule'
import { RouteBadge } from '@/components/eta/route-badge'
import {
  RouteDetailsDialog,
  SpecialDeparturesLine,
  DepartureChips,
  CARD_CHIP_LIMIT,
} from '@/components/eta/route-details-dialog'
import type { TimetableVariantInfo } from '@/lib/eta/headway/route-timetable'
import { EmptyState } from '@/components/eta/empty-state'
import { StaggerList, staggerClassForIndex } from '@/components/eta/stagger-list'
import { TickingKmbMinutes } from '@/components/eta/ticking-eta'
import { Marquee } from '@/components/ui/marquee'
import type { KmbEtaEntryWithLeg, KmbRouteInfoLite } from '@/lib/eta/client'
import { formatFareHkd } from '@/lib/eta/format'
import { formatKmbRouteEndpointName, parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { pickLang } from '@/lib/eta/pick-lang'
import { formatOperatorCode, formatOperatorLabel } from '@/lib/eta/operator-label'
import {
  getOperatorColor,
  getOperatorStripBackground,
  normalizeOperator,
} from '@/lib/eta/operator-colors'
import { ResultsHeader } from '@/components/eta/results-header'
import { ExpandedRowProvider, useExpandedRow } from '@/components/eta/expanded-row-context'
import { isKmbStop } from '@/lib/eta/types'
import type { KmbStopSearchItem, UiLanguage } from '@/lib/eta/types'
import { cn } from '@/lib/utils'
import { useTranslations } from '@/lib/eta/i18n'
import { ExpandableEtaRow } from '@/components/eta/expandable-eta-row'
import { useVisibleItems } from '@/lib/eta/use-infinite-scroll'

function formatRouteVariantLabel(
  info: KmbRouteInfoLite | undefined,
  etaFallback: KmbEtaEntryWithLeg | undefined,
  lang: UiLanguage,
  /** For circular routes, use origin instead of destination for the arriving leg */
  isArrivingLeg?: boolean,
  /** Fallback stop name to use for arriving leg when route info is not yet loaded */
  stopNameFallback?: string
) {
  if (info) {
    // For arriving leg, show origin (where the bus came from) instead of destination
    if (isArrivingLeg) {
      const origin = pickLang(info.origin, lang)
      if (origin) return formatKmbRouteEndpointName(origin, { co: info.co, lang })
    }
    const destination = pickLang(info.destination, lang)
    if (destination) return formatKmbRouteEndpointName(destination, { co: info.co, lang })
  }

  // Fallback when route info not yet loaded
  if (isArrivingLeg && stopNameFallback) {
    // Use stop name as fallback for origin (they should be similar)
    return stopNameFallback
  }

  if (!etaFallback) return ''

  const dest = pickLang(
    {
      en: etaFallback.dest_en ?? '',
      tc: etaFallback.dest_tc ?? '',
      sc: etaFallback.dest_sc ?? '',
    },
    lang
  )
  return formatKmbRouteEndpointName(dest, { co: etaFallback.co, lang })
}

function formatNoScheduledText(t: (key: string) => string) {
  return t('common.noScheduledBuses')
}

/** One-line scheduled fallback copy: headway beats range beats first/last. Static text, no ticking. */
export function formatScheduledLine(
  scheduled: ScheduledFallback,
  t: (key: string) => string,
  tWithParams: (key: string, params: Record<string, string | number>) => string
): string {
  if (scheduled.headwayMin != null) {
    return tWithParams('kmb.scheduleEveryMin', { n: scheduled.headwayMin })
  }
  if (scheduled.headwayRange) {
    return tWithParams('kmb.scheduleEveryRange', {
      min: scheduled.headwayRange[0],
      max: scheduled.headwayRange[1],
    })
  }
  if (scheduled.first && scheduled.last) {
    return tWithParams('kmb.scheduleFirstLast', {
      first: scheduled.first,
      last: scheduled.last,
    })
  }
  return t('common.noScheduledBuses')
}

function formatScheduledSpanLine(
  scheduled: ScheduledFallback,
  tWithParams: (key: string, params: Record<string, string | number>) => string,
  t: (key: string) => string
): string | null {
  if (!scheduled.first || !scheduled.last) return null
  const span = tWithParams('kmb.scheduleFirstLast', {
    first: scheduled.first,
    last: scheduled.last,
  })
  return scheduled.isHolidayTimetable ? `${span} · ${t('kmb.scheduleHolidayNote')}` : span
}

function formatEtaLabel(seq: number, lang: UiLanguage) {
  return formatEtaOrdinals(seq, lang)
}

function getGroupRemark(items: KmbEtaEntryWithLeg[], lang: UiLanguage): string | null {
  for (const entry of items) {
    const remark = pickLang(
      {
        en: entry.rmk_en ?? '',
        tc: entry.rmk_tc ?? '',
        sc: entry.rmk_sc ?? '',
      },
      lang
    )
    if (remark?.trim()) return remark.trim()
  }
  return null
}

function pickStopName(
  stop: { nameEn: string; nameTc: string; nameSc: string } | undefined,
  lang: UiLanguage
): string {
  if (!stop) return ''
  return pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
}

export type StopChips = {
  stopId: string | null
  fullName: string | null
  name: string | null
  platform: string | null
  stopCode: string | null
}

function getStopChips(
  items: KmbEtaEntryWithLeg[],
  stopLookup: Map<string, StopInfo>,
  stopChipsById: Map<string, StopChips>,
  lang: UiLanguage
): StopChips {
  const stopId = items[0]?.stop ? String(items[0].stop).trim() : null

  if (stopId) {
    const cached = stopChipsById.get(stopId)
    if (cached) return cached
  }

  // Primary: lookup by ETA entry stopId
  const stopFromEta = stopId ? stopLookup.get(stopId) : undefined

  // Fallback: if stop-eta endpoint omitted stop field, use the stop ID baked into this stop's request
  const stopFromBuiltInId = !stopFromEta && stopId ? stopLookup.get(stopId) : undefined

  const stop = stopFromEta ?? stopFromBuiltInId
  const fullName = stop ? pickStopName(stop, lang) : null
  const parsed = fullName
    ? parseKmbStopNameCached(fullName, { isKmb: isKmbStop(stop), lang })
    : null

  const result = {
    stopId,
    fullName,
    name: parsed?.name ?? fullName ?? null,
    platform: parsed?.platform ?? null,
    stopCode: parsed?.stopCode ?? null,
  }

  return result
}

type StopInfo = KmbStopSearchItem

type Props = {
  lang: UiLanguage
  title?: string
  stopCode?: string | null
  routesFilter?: string
  eta: KmbEtaEntryWithLeg[]
  routeInfos: Record<string, KmbRouteInfoLite>
  faresByVariantKey?: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }>
  hasQuery: boolean
  lastUpdatedAt?: number
  stale?: boolean
  staleByStopId?: Record<string, { stale: boolean; ageMs: number | null }>
  error?: string | null
  onRefresh: () => void
  loading?: boolean
  /** For showing stop codes next to routes when multiple stops are selected */
  stops?: StopInfo[]
  /** Whether multiple stops are selected (grouped stops mode) */
  multipleStops?: boolean
  /** Whether this is a keyphrase search (contains mode) - renders stop sections */
  isKeyphraseMode?: boolean
  /** ETAs grouped by stop ID for sectioned rendering */
  etaByStopId?: Record<string, KmbEtaEntryWithLeg[]>
  /** Ordered list of stop IDs that have been loaded */
  loadedStopIds?: string[]
  /** Whether there are more stops to load */
  hasMoreStops?: boolean
  /** Stable callback to load the next page of stops */
  onLoadMore?: () => void
  /** Precomputed render groups from pane (avoids recomputation during render) */
  precomputedGroups?: PrecomputedGroups
}

/** Render a single route departure row */
export const RouteDepartureRow = React.memo(function RouteDepartureRow({
  variantKey,
  baseKey,
  items,
  hasEta,
  hasFare,
  isArrivingLeg,
  routeInfos,
  faresByVariantKey,
  lang,
  staggerClass,
  stopChips,
  scheduled,
}: {
  variantKey: string
  /** Base variant key without leg suffix (co|route|dir|service_type, plus
   * |gtfsId for region-split variants) for route info & fare lookup */
  baseKey: string
  items: KmbEtaEntryWithLeg[]
  hasEta: boolean
  /** Whether to show fare (false for arriving leg) */
  hasFare: boolean
  /** Whether this is the arriving/returning leg (leg B) */
  isArrivingLeg: boolean
  routeInfos: Record<string, KmbRouteInfoLite>
  faresByVariantKey?: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }>
  lang: UiLanguage
  staggerClass?: string
  stopChips: StopChips
  /** Scheduled headway fallback from the TD GTFS index; rendered only when !hasEta */
  scheduled?: ScheduledFallback | null
}) {
  const [co = 'kmb', route = ''] = variantKey.split('|')
  const first = items[0]
  // Use baseKey for route info lookup (full key may have leg suffix).
  // Scoped keys (with gtfsId) miss when the pane resolved a different
  // region's info: fall back to any region of the same family for display.
  // Memoized so ETA polls that replace the routeInfos object do not rebuild
  // key strings for every info on every row render.
  const baseFamily = variantFamilyKey(baseKey)
  const routeInfo = React.useMemo(() => {
    const direct = routeInfos[baseKey]
    if (direct) return direct
    for (const info of Object.values(routeInfos)) {
      if (!info) continue
      const family =
        `${String(info.co ?? 'kmb').toLowerCase()}|${String(info.route ?? '').toUpperCase()}|` +
        `${String(info.bound ?? '')}|${String(info.serviceType ?? '')}`
      if (family === baseFamily) return info
    }
    return undefined
  }, [routeInfos, baseKey, baseFamily])
  const label = formatRouteVariantLabel(
    routeInfo,
    first,
    lang,
    isArrivingLeg,
    stopChips.name ?? undefined
  )
  // Fare is only shown if hasFare is true (suppressed for arriving leg)
  const fare = hasFare && faresByVariantKey ? faresByVariantKey[baseKey] : undefined

  const origin = routeInfo?.origin
    ? formatKmbRouteEndpointName(pickLang(routeInfo.origin, lang), {
        co: routeInfo.co,
        lang,
      })
    : null
  const destination = routeInfo?.destination
    ? formatKmbRouteEndpointName(pickLang(routeInfo.destination, lang), {
        co: routeInfo.co,
        lang,
      })
    : null
  const declaredOperators = Array.from(
    new Set(items.flatMap((entry) => (entry.operators ?? []).map((op) => normalizeOperator(op))))
  )
  const actualOperators = Array.from(
    new Set(items.map((entry) => normalizeOperator(String(entry.co ?? co))))
  )
  const operators = declaredOperators.length > 0 ? declaredOperators : actualOperators
  const isJoint = operators.length > 1
  const operatorColor = getOperatorStripBackground(operators, first?.co ?? co)
  const operatorName = operators.map((op) => formatOperatorLabel(op, lang)).join(' + ')

  const { t, tWithParams } = useTranslations(lang)

  // Per-stop schedule refinement: at partial-coverage stops (special-only
  // termini, span-only subset stops) the variant-level fallback shows buses
  // that never serve this stop. Once the index loads, the stop-aware
  // lookup replaces the prop (it already falls back to variant level for
  // fully covered stops).
  const headwayIndex = useHeadwayIndex()
  const stopScheduled = useHeadwaySchedule(baseKey, undefined, stopChips.stopId)
  const effectiveScheduled = headwayIndex ? stopScheduled : scheduled

  const [expanded, toggleExpanded, hasExpandedController] = useExpandedRow(variantKey)
  const expandable = hasEta && items.length >= 1 && hasExpandedController
  const isExpanded = expandable && expanded
  const onToggle = expandable ? toggleExpanded : undefined

  const fareLabel = fare ? formatFareHkd(fare.hkd) : null
  const codeLabel = [stopChips.platform, stopChips.stopCode].filter(Boolean).join(' · ') || null
  const timetableVariants = React.useMemo<TimetableVariantInfo[]>(() => {
    const [keyCo = 'kmb', keyRoute = '', keyBound = ''] = baseKey.split('|')
    if (!keyRoute || !keyBound) return []
    const normalizedCo = normalizeOperator(keyCo)
    const seen = new Set<string>()
    const out: TimetableVariantInfo[] = []
    for (const info of Object.values(routeInfos)) {
      if (!info) continue
      if (normalizeOperator(String(info.co ?? 'kmb')) !== normalizedCo) continue
      if (String(info.route ?? '').toUpperCase() !== keyRoute.toUpperCase()) continue
      if (String(info.bound ?? '') !== keyBound) continue
      const serviceType = String(info.serviceType ?? '')
      const id = `${info.bound}|${serviceType}`
      if (seen.has(id)) continue
      seen.add(id)
      out.push({
        co: normalizedCo,
        bound: String(info.bound ?? keyBound),
        serviceType,
        origin: info.origin,
        destination: info.destination,
      })
    }
    return out
  }, [routeInfos, baseKey])

  const DetailsTextButton = (
    <RouteDetailsDialog
      trigger={
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus-visible:ring-primary/30 pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <Info className="h-3.5 w-3.5" />
          <span className="m3-label-md">{t('common.details')}</span>
        </button>
      }
      baseKey={baseKey}
      route={route}
      co={first?.co ?? co}
      origin={origin}
      destination={destination ?? (label || null)}
      operatorName={operatorName}
      stopName={stopChips.name}
      stopId={stopChips.stopId}
      platform={stopChips.platform}
      stopCode={stopChips.stopCode}
      fareLabel={fareLabel}
      lang={lang}
      variants={timetableVariants}
    />
  )

  const firstEtaNode = first?.eta ? (
    <TickingKmbMinutes
      eta={first.eta}
      dataTimestamp={first.data_timestamp}
      lang={lang}
      variant="header"
    />
  ) : (
    <span className="text-on-surface font-tabular shrink-0 text-base font-semibold tracking-tight sm:text-xl">
      —
    </span>
  )

  const fareCodeNode =
    fareLabel || codeLabel ? (
      <div className="text-on-surface-variant m3-label-sm flex min-w-0 items-center gap-1.5 overflow-hidden">
        {fareLabel ? <span className="font-tabular shrink-0">{fareLabel}</span> : null}
        {fareLabel && codeLabel ? (
          <span aria-hidden="true" className="shrink-0 opacity-60">
            ·
          </span>
        ) : null}
        {codeLabel ? <span className="min-w-0 flex-1 truncate font-mono">{codeLabel}</span> : null}
      </div>
    ) : null

  const routeHeader = ({ showEta, showSubtitle }: { showEta: boolean; showSubtitle: boolean }) => {
    const hasSubtitle = Boolean(fareCodeNode)
    // Without a fare/code line the header is a single row, so expanding must
    // leave the title in place instead of shifting it into the empty slot.
    const shifted = hasSubtitle && !showSubtitle
    return (
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className="inline-flex shrink-0 transition-transform duration-[260ms] ease-[var(--ui-ease-out)] motion-reduce:transition-none"
            style={{ transform: shifted ? 'translateY(-2px)' : undefined }}
          >
            <RouteBadge route={route} company={co} size="lg" />
          </span>
          <div className="min-w-0 flex-1 overflow-hidden">
            <span className="sr-only">
              {isJoint && first?.co
                ? `${operatorName}, ${formatOperatorLabel(first.co, lang)} ${formatEtaOrdinals(1, lang)}`
                : operatorName}
            </span>
            <div
              className="transition-transform duration-[260ms] ease-[var(--ui-ease-out)] motion-reduce:transition-none"
              style={{ transform: shifted ? 'translateY(7px)' : undefined }}
            >
              <Marquee
                title={typeof label === 'string' ? label : undefined}
                className="text-on-surface m3-body-md min-w-0 flex-1 font-medium"
              >
                {label || t('common.route')}
              </Marquee>
            </div>
            {fareCodeNode ? (
              <div
                className={cn(
                  'pt-0.5 transition-[opacity,transform] duration-[260ms] ease-[var(--ui-ease-out)] motion-reduce:transition-none',
                  showSubtitle ? 'opacity-100' : 'pointer-events-none opacity-0'
                )}
                style={{ transform: showSubtitle ? undefined : 'translateY(6px)' }}
                aria-hidden={!showSubtitle}
              >
                {fareCodeNode}
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {showEta && hasEta ? firstEtaNode : null}
          {expandable ? (
            <ChevronDown
              className={cn(
                'text-on-surface-variant ui-chevron h-4 w-4',
                isExpanded && 'rotate-180'
              )}
            />
          ) : null}
        </div>
      </div>
    )
  }

  // Show every real departure, but keep placeholder rows (empty ETA with a
  // service-period remark) out of the grid.
  const visibleItems = items.filter((entry) => !Number.isNaN(Date.parse(entry.eta)))
  const etaPanel = (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-center gap-1.5 pb-0.5 sm:gap-2">
        {visibleItems.map((entry, entryIdx) => {
          const remark = pickLang(
            {
              en: entry.rmk_en ?? '',
              tc: entry.rmk_tc ?? '',
              sc: entry.rmk_sc ?? '',
            },
            lang
          )
          const isFirst = entryIdx === 0

          if (isFirst) {
            return (
              <div
                key={`${variantKey}:${entry.eta_seq}:${entryIdx}`}
                className="bg-primary-container text-on-primary-container min-w-0 shrink-0 basis-[calc((100%_-_0.75rem)/3)] rounded-xl px-2 py-1.5 text-center sm:basis-[calc((100%_-_1rem)/3)] sm:px-3 sm:py-2"
              >
                <div className="m3-label-md flex items-center justify-center gap-1 opacity-80">
                  {isJoint ? (
                    <>
                      <span
                        aria-hidden
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: getOperatorColor(entry.co) }}
                      />
                      <span className="sr-only">{formatOperatorCode(entry.co)}</span>
                    </>
                  ) : null}
                  <span>{formatEtaLabel(entryIdx + 1, lang)}</span>
                </div>
                <div className="mt-0.5">
                  <TickingKmbMinutes
                    eta={entry.eta}
                    dataTimestamp={entry.data_timestamp}
                    lang={lang}
                    variant="panel"
                    active={isExpanded}
                  />
                </div>
                {remark ? (
                  <Marquee title={remark} className="m3-label-md mt-1 opacity-80">
                    {remark}
                  </Marquee>
                ) : null}
              </div>
            )
          }

          return (
            <div
              key={`${variantKey}:${entry.eta_seq}:${entryIdx}`}
              className="bg-surface-container-high min-w-0 shrink-0 basis-[calc((100%_-_0.75rem)/3)] rounded-lg px-2 py-1.5 text-center sm:basis-[calc((100%_-_1rem)/3)] sm:px-2.5"
            >
              <div className="text-on-surface-variant m3-label-md flex items-center justify-center gap-1">
                {isJoint ? (
                  <>
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: getOperatorColor(entry.co) }}
                    />
                    <span className="sr-only">{formatOperatorCode(entry.co)}</span>
                  </>
                ) : null}
                <span>
                  {formatEtaLabel(entryIdx + 1, lang)}{' '}
                  {isJoint ? (
                    <span aria-hidden className="opacity-70">
                      · {formatOperatorCode(entry.co)}
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-0.5">
                <TickingKmbMinutes
                  eta={entry.eta}
                  dataTimestamp={entry.data_timestamp}
                  lang={lang}
                  variant="plain"
                  className="text-on-surface font-tabular text-base font-semibold tracking-tight sm:text-lg"
                  active={isExpanded}
                />
              </div>
              {remark ? (
                <Marquee title={remark} className="text-on-surface-variant m3-label-md mt-0.5">
                  {remark}
                </Marquee>
              ) : null}
            </div>
          )
        })}
      </div>
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-h-8 min-w-0 flex-1 items-center">{fareCodeNode}</div>
        <div className="pointer-events-auto shrink-0">{DetailsTextButton}</div>
      </div>
    </div>
  )

  const staticFooter = <div className="flex items-center justify-end">{DetailsTextButton}</div>

  // Routes without valid ETAs get a simplified display
  if (!hasEta) {
    const scheduled = effectiveScheduled
    const remark = getGroupRemark(items, lang)
    const departures = scheduled?.departures ?? null
    const departureGroups = scheduled?.departureGroups ?? null
    const hasScheduleData =
      scheduled != null &&
      (scheduled.headwayMin != null ||
        scheduled.headwayRange != null ||
        (departures != null && departures.length > 0) ||
        (departureGroups != null && departureGroups.length > 0) ||
        (scheduled.first != null && scheduled.last != null))
    const scheduleLine =
      scheduled && hasScheduleData ? formatScheduledLine(scheduled, t, tWithParams) : null
    const spanLine = scheduled ? formatScheduledSpanLine(scheduled, tWithParams, t) : null
    const showSpanLine =
      spanLine != null && (scheduled?.headwayMin != null || scheduled?.headwayRange != null)
    // Split timetables replace the merged chips wherever they exist.
    const showDepartures = !departureGroups && departures != null && departures.length > 0
    // Departures-only rows never show the span line, so surface the
    // holiday note on its own when the holiday timetable applies.
    const showHolidayNote =
      !showSpanLine &&
      (showDepartures || (departureGroups != null && departureGroups.length > 0)) &&
      (scheduled?.isHolidayTimetable ?? false)
    const special = scheduled?.special ?? null
    // Official remarks win over the computed schedule line: the operator's
    // own "no departures right now" notice stays visible instead of being
    // replaced by a frequency estimate.
    const headline = remark ?? scheduleLine ?? formatNoScheduledText(t)
    return (
      <div
        className={cn(
          'bg-surface-container relative overflow-hidden rounded-2xl border border-transparent py-3.5 pr-3 pl-0 opacity-70',
          staggerClass
        )}
      >
        <span
          className="absolute inset-y-2.5 left-0 w-1 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
          style={{ background: operatorColor }}
          aria-hidden
        />
        <div className="space-y-2.5 pl-4">
          {routeHeader({ showEta: false, showSubtitle: true })}
          <div className="text-on-surface-variant m3-body-md flex items-center gap-2">
            {scheduleLine && !remark ? (
              <Clock className="h-4 w-4 shrink-0" />
            ) : (
              <Info className="h-4 w-4 shrink-0" />
            )}
            {headline}
          </div>
          {showDepartures ? (
            <DepartureChips departures={departures ?? []} lang={lang} cap={CARD_CHIP_LIMIT} />
          ) : null}
          {showSpanLine ? (
            <div className="text-on-surface-variant m3-body-md flex items-center gap-2">
              {spanLine}
            </div>
          ) : null}
          {showHolidayNote ? (
            <div className="text-on-surface-variant m3-body-md flex items-center gap-2">
              {t('kmb.scheduleHolidayNote')}
            </div>
          ) : null}
          {departureGroups ? <SpecialDeparturesLine special={departureGroups} lang={lang} /> : null}
          {special ? <SpecialDeparturesLine special={special} lang={lang} /> : null}
          {staticFooter}
        </div>
      </div>
    )
  }

  if (!expandable) {
    return (
      <div
        className={cn(
          'bg-surface-container relative overflow-hidden rounded-2xl border border-[var(--outline-variant)]/10 py-3.5 pr-3 pl-0 shadow-sm',
          staggerClass
        )}
      >
        <span
          className="absolute inset-y-2.5 left-0 w-1 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
          style={{ background: operatorColor }}
          aria-hidden
        />
        <div className="space-y-2.5 pl-4">
          {routeHeader({ showEta: true, showSubtitle: true })}
          {staticFooter}
        </div>
      </div>
    )
  }

  return (
    <ExpandableEtaRow
      expanded={isExpanded}
      onToggle={onToggle ?? (() => {})}
      color={operatorColor}
      className={staggerClass}
      panel={etaPanel}
      toggleLabel={`${route} ${label ?? ''} ${operatorName}`.trim()}
      animateFlip
    >
      {routeHeader({ showEta: !isExpanded, showSubtitle: !isExpanded })}
    </ExpandableEtaRow>
  )
})

/** Render a stop section with its routes */
const StopSection = React.memo(function StopSection({
  stopId,
  stopInfo,
  groups,
  routeInfos,
  faresByVariantKey,
  lang,
  isFirst,
  stopLookup,
  registerStopRef,
  stopChipsById,
  scheduledByBaseKey,
}: {
  stopId: string
  stopInfo?: StopInfo
  groups: EtaGroup[]
  routeInfos: Record<string, KmbRouteInfoLite>
  faresByVariantKey?: Record<string, { hkd: number; dayCode?: number; source: 'hk-bus-eta' }>
  lang: UiLanguage
  isFirst?: boolean
  stopLookup: Map<string, StopInfo>
  registerStopRef?: (stopId: string) => (el: HTMLElement | null) => void
  stopChipsById: Map<string, StopChips>
  scheduledByBaseKey?: Record<string, ScheduledFallback | null>
}) {
  const { t } = useTranslations(lang)
  const stopName = stopInfo ? pickStopName(stopInfo, lang) : `Stop ${stopId}`
  const parsed = parseKmbStopNameCached(stopName, { isKmb: isKmbStop(stopInfo), lang })
  const stopCodeBadge = parsed.platform ?? parsed.stopCode ?? null
  const stopRef = registerStopRef ? registerStopRef(stopId) : undefined

  return (
    <div
      ref={stopRef}
      className={cn('ui-cv-auto', !isFirst && 'border-outline-variant mt-5 border-t pt-5')}
    >
      <div className="mb-2 flex min-w-0 items-center gap-2">
        <h3 className="text-on-surface m3-title-md min-w-0 flex-1 font-medium">
          <Marquee title={parsed.name}>{parsed.name}</Marquee>
        </h3>
        {stopCodeBadge ? (
          <span className="text-on-surface-variant m3-label-md shrink-0 font-mono">
            {stopCodeBadge}
          </span>
        ) : null}
      </div>

      {groups.length === 0 ? (
        <EmptyState title={formatNoScheduledText(t)} className="py-2" />
      ) : (
        <div className="space-y-2">
          {groups.map((g, idx) => (
            <RouteDepartureRow
              key={g.key}
              variantKey={g.key}
              baseKey={g.baseKey}
              items={g.items}
              hasEta={g.hasEta}
              hasFare={g.hasFare}
              isArrivingLeg={g.isArrivingLeg}
              routeInfos={routeInfos}
              faresByVariantKey={faresByVariantKey}
              lang={lang}
              stopChips={
                stopChipsById.get(stopId) ?? getStopChips(g.items, stopLookup, stopChipsById, lang)
              }
              staggerClass={isFirst ? staggerClassForIndex(idx) : ''}
              scheduled={scheduledByBaseKey?.[g.baseKey] ?? null}
            />
          ))}
        </div>
      )}
    </div>
  )
})

export const KmbResults = React.memo(function KmbResults({
  lang,
  title,
  stopCode,
  routesFilter,
  eta,
  routeInfos,
  faresByVariantKey,
  hasQuery,
  lastUpdatedAt,
  stale,
  staleByStopId,
  error,
  onRefresh,
  loading,
  stops,
  multipleStops,
  isKeyphraseMode,
  etaByStopId,
  loadedStopIds,
  hasMoreStops,
  onLoadMore,
  precomputedGroups,
}: Props) {
  // Scroll and visibility state stays local so intersections never hit the store.
  const sentinelRef = React.useRef<HTMLDivElement | null>(null)
  const loadedForVisible = React.useMemo(() => loadedStopIds ?? [], [loadedStopIds])
  const { visibleIds, registerRef } = useVisibleItems(loadedForVisible, { rootMargin: '200px' })
  const visibleStopIds = visibleIds
  const registerStopRef = registerRef

  React.useEffect(() => {
    if (!hasMoreStops || !onLoadMore) return
    const sentinel = sentinelRef.current
    if (!sentinel) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore()
      },
      { rootMargin: '400px', threshold: 0.1 }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMoreStops, onLoadMore, loadedStopIds])
  const { t, tWithParams } = useTranslations(lang)
  const hasStaleStops = Boolean(
    staleByStopId && Object.values(staleByStopId).some((entry) => entry.stale)
  )

  // Create a lookup map for stops by ID
  const stopLookup = React.useMemo(() => {
    if (!stops) return new Map<string, StopInfo>()
    return new Map(stops.map((s) => [s.stopId, s]))
  }, [stops])

  const stopChipsById = React.useMemo(() => {
    if (!stops) return new Map<string, StopChips>()
    const next = new Map<string, StopChips>()
    for (const stop of stops) {
      const fullName = pickStopName(stop, lang)
      const parsed = parseKmbStopNameCached(fullName, { isKmb: isKmbStop(stop), lang })
      next.set(stop.stopId, {
        stopId: stop.stopId,
        fullName,
        name: parsed.name ?? fullName,
        platform: parsed.platform ?? null,
        stopCode: parsed.stopCode ?? null,
      })
    }
    return next
  }, [stops, lang])

  // For keyphrase mode, use sectioned rendering
  const useStopSections =
    isKeyphraseMode && etaByStopId && loadedStopIds && loadedStopIds.length > 0

  // For flat mode, use precomputed groups directly (computed once in pane)
  const precomputedFlat = precomputedGroups?.flat

  const visibleSortedStopIds = React.useMemo(() => {
    if (!loadedStopIds) return []
    const allIds = loadedStopIds
    const visibleIndices = new Set<number>()

    if (visibleStopIds && visibleStopIds.size > 0) {
      for (let i = 0; i < allIds.length; i++) {
        if (visibleStopIds.has(allIds[i]!)) {
          for (let j = Math.max(0, i - 3); j <= Math.min(allIds.length - 1, i + 3); j++) {
            visibleIndices.add(j)
          }
        }
      }
    }

    if (visibleIndices.size === 0) {
      for (let i = 0; i < Math.min(allIds.length, 10); i++) {
        visibleIndices.add(i)
      }
    }

    return Array.from(visibleIndices)
      .sort((a, b) => a - b)
      .map((idx) => allIds[idx]!)
  }, [loadedStopIds, visibleStopIds])

  // Fallback grouped computation for multipleStops mode only
  const grouped = React.useMemo(() => {
    if (useStopSections) return []
    if (precomputedFlat && !multipleStops) return []

    // Stop-suffixed keys keep one row per stop for the same variant:
    // default group key with the stop inserted before the leg, so the
    // trailing segment stays the leg for arriving-leg detection. The base
    // derivation strips stop and leg for fare and schedule lookups.
    const buildKeyWithStop = (entry: KmbEtaEntryWithLeg) => {
      const key = buildDefaultKey(entry)
      const parts = key.split('|')
      const leg = parts.pop() ?? '_'
      return [...parts, entry.stop ?? '', leg].join('|')
    }
    const baseKeyOfStopKey = (key: string) => key.split('|').slice(0, -2).join('|')

    return groupEtasByVariant(eta, faresByVariantKey ?? {}, buildKeyWithStop, baseKeyOfStopKey)
  }, [eta, multipleStops, useStopSections, precomputedFlat, faresByVariantKey])

  // Scheduled headway fallbacks for every rendered variant. Keys come from
  // group baseKeys (co|route|dir|service_type); the hook resolves the
  // serviceType "1" fallback internally and returns only resolving keys.
  // Applied after grouping so live order is computed first, then the
  // no-ETA tail is re-sorted with scheduled variants first.
  const scheduleBaseKeys = React.useMemo(() => {
    const keys = new Set<string>()
    if (useStopSections && precomputedGroups) {
      for (const groups of Object.values(precomputedGroups.byStopId)) {
        for (const g of groups) keys.add(g.baseKey)
      }
    } else if (precomputedFlat && !multipleStops) {
      for (const g of precomputedFlat) keys.add(g.baseKey)
    } else {
      for (const g of grouped) keys.add(g.baseKey)
    }
    return Array.from(keys)
  }, [useStopSections, precomputedGroups, precomputedFlat, multipleStops, grouped])
  const scheduledByBaseKey = useHeadwaySchedules(scheduleBaseKeys)

  const sortedFlat = React.useMemo(
    () => (precomputedFlat ? sortScheduledFirst(precomputedFlat, scheduledByBaseKey) : undefined),
    [precomputedFlat, scheduledByBaseKey]
  )
  const sortedGrouped = React.useMemo(
    () => sortScheduledFirst(grouped, scheduledByBaseKey),
    [grouped, scheduledByBaseKey]
  )
  const sortedByStopId = React.useMemo(() => {
    if (!precomputedGroups) return undefined
    const out: Record<string, EtaGroup[]> = {}
    for (const [stopId, groups] of Object.entries(precomputedGroups.byStopId)) {
      out[stopId] = sortScheduledFirst(groups, scheduledByBaseKey)
    }
    return out
  }, [precomputedGroups, scheduledByBaseKey])

  // Stagger replay key: query identity only, never live ETA arrays (see the
  // replay rule on staggerClassForIndex). Refresh keeps this key so rows
  // stay still and expand state survives; a new search remounts and replays.
  const listSignature = React.useMemo(() => {
    // Query identity, not the loaded window: appending a page of stops must
    // not remount every row and replay the stagger mid-scroll.
    if (useStopSections) return `keyphrase:${title}`
    if (multipleStops) return `multi:${title}`
    return `single:${title}:${stopCode ?? ''}:${routesFilter ?? ''}`
  }, [useStopSections, multipleStops, title, stopCode, routesFilter])

  return (
    <div>
      <ResultsHeader
        lang={lang}
        mode="kmb"
        title={title || t('kmb.title')}
        titleAddon={
          stopCode ? (
            <span className="bg-surface-container text-on-surface-variant m3-label-sm shrink-0 rounded-full px-2.5 py-1 font-mono">
              {stopCode}
            </span>
          ) : null
        }
        icon={<Clock className="h-3.5 w-3.5 shrink-0" />}
        subtitle={
          routesFilter?.trim()
            ? `${t('kmb.filtered')} ${routesFilter}`
            : isKeyphraseMode
              ? `${loadedStopIds?.length ?? 0} ${t('kmb.stopsLoaded')}`
              : t('kmb.allRoutesAtStop')
        }
        lastUpdatedAt={lastUpdatedAt}
        stale={stale || hasStaleStops}
        loading={loading}
        onRefresh={onRefresh}
      />

      <div key={listSignature} className="space-y-2" data-expand-root>
        <ExpandedRowProvider>
          {error ? (
            <p className="text-error m3-body-md" aria-live="polite">
              {tWithParams('kmb.updateFailed', { error })}
            </p>
          ) : null}
          {!hasQuery ? (
            <EmptyState title={t('common.selectStop')} />
          ) : useStopSections ? (
            // Keyphrase mode: sectioned by stop with virtualization
            <>
              {visibleSortedStopIds.map((stopId, idx) => (
                <StopSection
                  key={stopId}
                  stopId={stopId}
                  stopInfo={stopLookup.get(stopId)}
                  groups={sortedByStopId?.[stopId] ?? precomputedGroups?.byStopId[stopId] ?? []}
                  routeInfos={routeInfos}
                  faresByVariantKey={faresByVariantKey}
                  lang={lang}
                  isFirst={idx === 0}
                  stopLookup={stopLookup}
                  registerStopRef={registerStopRef}
                  stopChipsById={stopChipsById}
                  scheduledByBaseKey={scheduledByBaseKey}
                />
              ))}

              {/* Infinite scroll sentinel */}
              {hasMoreStops ? (
                <div ref={sentinelRef} className="flex items-center justify-center py-4">
                  {loading ? (
                    <div className="text-on-surface-variant m3-body-md flex items-center gap-2">
                      <Loader2 className="ui-spin h-4 w-4" />
                      {t('kmb.loadingMoreStops')}
                    </div>
                  ) : (
                    <div className="h-1" /> // Invisible sentinel
                  )}
                </div>
              ) : loadedStopIds!.length > 0 ? (
                <div className="text-on-surface-variant m3-label-md py-2 text-center">
                  {tWithParams('kmb.allStopsLoaded', { count: loadedStopIds!.length })}
                </div>
              ) : null}
            </>
          ) : sortedFlat && !multipleStops ? (
            <StaggerList>
              {sortedFlat.map((g, idx) => {
                const stopId = g.items[0]?.stop ? String(g.items[0].stop).trim() : null
                const stopChips = stopId
                  ? (stopChipsById.get(stopId) ??
                    getStopChips(g.items, stopLookup, stopChipsById, lang))
                  : getStopChips(g.items, stopLookup, stopChipsById, lang)
                const staggerClass = staggerClassForIndex(idx)

                return (
                  <RouteDepartureRow
                    key={g.key}
                    variantKey={g.key}
                    baseKey={g.baseKey}
                    items={g.items}
                    hasEta={g.hasEta}
                    hasFare={g.hasFare}
                    isArrivingLeg={g.isArrivingLeg}
                    routeInfos={routeInfos}
                    faresByVariantKey={faresByVariantKey}
                    lang={lang}
                    staggerClass={cn('ui-cv-row', staggerClass)}
                    stopChips={stopChips}
                    scheduled={scheduledByBaseKey[g.baseKey] ?? null}
                  />
                )
              })}
            </StaggerList>
          ) : sortedGrouped.length === 0 ? (
            <EmptyState title={formatNoScheduledText(t)} />
          ) : (
            <StaggerList>
              {sortedGrouped.map((g, idx) => {
                const stopId = g.items[0]?.stop ? String(g.items[0].stop).trim() : null
                const stopChips = stopId
                  ? (stopChipsById.get(stopId) ??
                    getStopChips(g.items, stopLookup, stopChipsById, lang))
                  : getStopChips(g.items, stopLookup, stopChipsById, lang)
                const staggerClass = staggerClassForIndex(idx)

                return (
                  <RouteDepartureRow
                    key={g.key}
                    variantKey={g.key}
                    baseKey={g.baseKey}
                    items={g.items}
                    hasEta={g.hasEta}
                    hasFare={g.hasFare}
                    isArrivingLeg={g.isArrivingLeg}
                    routeInfos={routeInfos}
                    faresByVariantKey={faresByVariantKey}
                    lang={lang}
                    staggerClass={cn('ui-cv-row', staggerClass)}
                    stopChips={stopChips}
                    scheduled={scheduledByBaseKey[g.baseKey] ?? null}
                  />
                )
              })}
            </StaggerList>
          )}
        </ExpandedRowProvider>
      </div>
    </div>
  )
})
