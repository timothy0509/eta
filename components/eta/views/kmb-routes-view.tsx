'use client'

import { ChevronLeft, Clock, Info, Search, X } from 'lucide-react'
import dynamic from 'next/dynamic'
import * as React from 'react'

import { MapBottomSheet, type SheetSnap } from '@/components/eta/map-bottom-sheet'
import { RouteBadge } from '@/components/eta/route-badge'
import { useNavTabActive } from '@/components/eta/keep-alive-panel'
import { Marquee } from '@/components/ui/marquee'
import { EmptyState } from '@/components/eta/empty-state'
import {
  FareViewToggle,
  HolidayFareToggle,
  type FareViewMode,
} from '@/components/eta/fare-view-toggle'
import { OperatorFilter } from '@/components/eta/operator-filter'
import { RouteControlBar, RouteVariantSelect } from '@/components/eta/route-control-bar'
import { formatScheduledLine } from '@/components/eta/results-kmb'
import {
  SpecialDeparturesLine,
  DepartureChips,
  CARD_CHIP_LIMIT,
} from '@/components/eta/route-details-dialog'
import { ResultsSkeleton } from '@/components/eta/results-skeleton'
import { RouteResultCard } from '@/components/eta/route-result-card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RouteStopCard } from '@/components/eta/route-stop-timeline'
import { staggerClassForIndex } from '@/components/eta/stagger-list'
import { TickingKmbMinutes, TickingSoonestPill } from '@/components/eta/ticking-eta'
import { useHeadwaySchedule } from '@/lib/eta/headway/use-headway-schedule'
import { formatEtaOrdinals } from '@/lib/eta/kmb-eta-groups'
import { RouteDrilldown } from '@/components/eta/views/route-drilldown'
import {
  fetchKmbRouteStops,
  fetchKmbRoutes,
  fetchKmbStopEtas,
  fetchKmbStops,
  type KmbEtaEntryWithLeg,
  type KmbRouteInfoLite,
  type KmbRouteStopLite,
} from '@/lib/eta/client'
import type { Company } from 'hk-bus-eta'

import { filterRouteStopEtas, type RouteVariantRef } from '@/lib/eta/route-eta-filter'
import { getEtaDbHolidays, getEtaDbIndexes } from '@/lib/eta/direct/eta-db'
import {
  findRouteEntryByFamily,
  pickPrimaryOperator,
  regionOrdinal,
  routeVariantKey,
} from '@/lib/eta/eta-db-index'
import {
  fareForIndices,
  fareTableForMode,
  hasHolidayFareTable,
  mapRouteStopsToFareIndices,
  resolveFareVariantForStop,
} from '@/lib/eta/fares/lookup'
import { useFareIndex } from '@/lib/eta/fares/use-fare-index'
import type { VariantFares } from '@/lib/eta/fares/types'
import { isHolidayFareDay } from '@/lib/eta/fare-day'
import { getFaresBySeq, groupIntoFareSections } from '@/lib/eta/kmb-fare-sections'
import {
  FARE_UNKNOWN_COLOR,
  getFareSectionColor,
  getStreetSectionColor,
} from '@/lib/eta/fare-colors'
import { formatFareHkd } from '@/lib/eta/format'
import type { GeoPoint } from '@/lib/eta/geo'
import { resolveAppCompany } from '@/lib/eta/companies'
import { formatKmbRouteEndpointName, parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import {
  buildStreetRuns,
  parseCtbStopNameCached,
  pickCtbDisplayName,
} from '@/lib/eta/ctb-stop-street'
import { formatOperatorCode } from '@/lib/eta/operator-label'
import { getOperatorColor, normalizeOperator } from '@/lib/eta/operator-colors'
import { staleJointOperators } from '@/lib/eta/joint-routes'
import { pickLang } from '@/lib/eta/pick-lang'
import { getReadableForeground } from '@/lib/ui/color'
import {
  compareRouteVariants,
  countRoutesByStopName,
  loadRouteFuseIndex,
  operatorCounts,
  pickCanonicalVariant,
  searchRouteIndex,
  type RouteFuseInstance,
} from '@/lib/eta/route-search'
import { getRouteDisplayGeometry } from '@/lib/eta/routing'
import {
  getRouteVariantStopNotesCached,
  type RouteVariantStopNote,
} from '@/lib/eta/route-variant-note'
import {
  getRouteSearchIndexCached,
  getRouteStopsByIdCached,
  mapRouteListCached,
} from '@/lib/eta/route-search-cache'
import { usePaneStore } from '@/lib/eta/pane-store'
import { useInfiniteScroll } from '@/lib/eta/use-infinite-scroll'
import { useTickingNow } from '@/lib/eta/use-ticking-now'
import { useMediaQuery } from '@/lib/hooks/use-media-query'
import { isKmbStop } from '@/lib/eta/types'
import type { KmbStopSearchItem, UiLanguage } from '@/lib/eta/types'
import { useAppStore, type FavoritesItem } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useTranslations } from '@/lib/eta/i18n'

const TransitMap = dynamic(
  () => import('@/components/eta/transit-map').then((mod) => mod.TransitMap),
  {
    ssr: false,
    loading: () => <div className="bg-surface-container ui-shimmer h-full w-full" />,
  }
)

// Desktop overlay panel geometry. These constants drive both the panel's
// inline position and the map padding so the two stay in sync.
const DESKTOP_PANEL_LEFT_PX = 16
const DESKTOP_PANEL_WIDTH_PX = 400
const DESKTOP_PANEL_STYLE = {
  left: DESKTOP_PANEL_LEFT_PX,
  width: DESKTOP_PANEL_WIDTH_PX,
} satisfies React.CSSProperties
const DESKTOP_MAP_EDGE_PADDING_PX = 48
// The 48px edge margin is applied on both sides. MapLibre positions the
// apparent center halfway between the padding edges, so making the left
// padding 416 + 48 against a 48px right padding puts the center at the
// midpoint of the map area right of the panel.
const DESKTOP_MAP_FIT_PADDING = {
  top: DESKTOP_MAP_EDGE_PADDING_PX,
  right: DESKTOP_MAP_EDGE_PADDING_PX,
  bottom: DESKTOP_MAP_EDGE_PADDING_PX,
  left: DESKTOP_PANEL_LEFT_PX + DESKTOP_PANEL_WIDTH_PX + DESKTOP_MAP_EDGE_PADDING_PX,
}

type RouteVariant = {
  key: string
  co: string
  route: string
  bound: string
  serviceType: string
  gtfsId: string
  region: string
  operators: string[]
  routeGroupKey: string
  jointVariantKey: string
  origin: { en: string; tc: string; sc: string }
  destination: { en: string; tc: string; sc: string }
  /** Concise stop difference for this special variant, relative to the normal variant. */
  stopNote?: RouteVariantStopNote
}

/** Selected region entry (search hit), not just co|route: same-number
 * minibus routes in different regions are separate selections. */
type RouteSelection = {
  co: string
  route: string
  region: string
  operators: string[]
  routeGroupKey?: string
}

function variantBaseKey(entry: {
  co?: string
  groupCo?: string
  route?: string
  bound?: string
  dir?: string
  serviceType?: string
  service_type?: string | number
  gtfsId?: string
}): string {
  const base = `${normalizeOperator(entry.groupCo ?? entry.co)}|${String(entry.route ?? '').toUpperCase()}|${entry.bound ?? entry.dir ?? ''}|${String(entry.serviceType ?? entry.service_type ?? '')}`
  const gtfsId = String(entry.gtfsId ?? '').trim()
  return gtfsId ? `${base}|${gtfsId}` : base
}

function sameRegion(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = String(a ?? '').trim()
  const right = String(b ?? '').trim()
  if (left === right) return true
  if (!left || !right) return false
  return regionOrdinal(left) === regionOrdinal(right)
}

function JointOperatorPill({ operators }: { operators: string[] }) {
  if (operators.length < 2) return null
  return (
    <span className="text-on-surface-variant m3-label-md inline-flex shrink-0 items-center gap-1.5 font-semibold uppercase">
      {operators.map((op) => (
        <span key={op} className="inline-flex items-center gap-1">
          <span
            aria-hidden
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: getOperatorColor(op) }}
          />
          {formatOperatorCode(op)}
        </span>
      ))}
    </span>
  )
}

function routeOperators(entry: {
  co?: unknown
  operators?: string[]
  jointVariantKey?: string
}): string[] {
  return Array.from(new Set(staleJointOperators(entry))).sort()
}

function routeSelectionKey(entry: {
  co?: string
  route: string
  region?: string
  operators?: string[]
  routeGroupKey?: string
  jointVariantKey?: string
}): string {
  const routeGroupKey = String(entry.routeGroupKey ?? '').trim()
  if (routeGroupKey) return `jointroute:${routeGroupKey}`
  const operators = routeOperators(entry)
  const scope = String(entry.region ?? '').trim()
  if (operators.length > 1) {
    return `joint:${operators.join('+')}|${entry.route}|${regionOrdinal(scope)}`
  }
  return scope
    ? `${operators[0] ?? 'kmb'}|${entry.route}|${scope}`
    : `${operators[0] ?? 'kmb'}|${entry.route}`
}

/**
 * Expandable KMB stop card. Collapsed header shows the stop plus the
 * soonest bus; expanding lists up to three departures. Matches the
 * stop-mode route card layout.
 */
function KmbRouteStopCard({
  stopEtas,
  stopId,
  name,
  stopCode,
  seq,
  lang,
  expanded,
  onToggle,
  selectLabel,
  onSelect,
}: {
  stopEtas: KmbEtaEntryWithLeg[]
  /** App stop id for per-stop schedule resolution. */
  stopId: string
  name: string
  stopCode: string | null
  seq: number
  lang: UiLanguage
  expanded: boolean
  onToggle: () => void
  selectLabel?: string
  onSelect?: () => void
}) {
  const sorted = React.useMemo(
    () =>
      [...stopEtas]
        .filter((entry) => Boolean(entry.eta))
        .sort((a, b) => new Date(a.eta).getTime() - new Date(b.eta).getTime()),
    [stopEtas]
  )
  const visible = sorted
  const hasMultipleOperators = React.useMemo(
    () => new Set(stopEtas.map((entry) => normalizeOperator(String(entry.co)))).size > 1,
    [stopEtas]
  )
  const { t: cardT, tWithParams: cardTWithParams } = useTranslations(lang)

  // Scheduled fallback for the stop card's variant (all entries here share
  // one variant; the hook is unconditional with a possibly-null key).
  const cardBaseKey = React.useMemo(() => {
    const first = stopEtas[0]
    if (!first) return null
    return variantBaseKey(first)
  }, [stopEtas])
  const cardScheduled = useHeadwaySchedule(cardBaseKey, undefined, stopId)

  const panel =
    visible.length === 0 ? (
      <div className="space-y-2">
        <div className="text-on-surface-variant m3-body-md flex items-center gap-2">
          {(() => {
            for (const entry of stopEtas) {
              const remark =
                pickLang(
                  { en: entry.rmk_en ?? '', tc: entry.rmk_tc ?? '', sc: entry.rmk_sc ?? '' },
                  lang
                ).trim() || null
              if (remark) return remark
            }
            return cardScheduled &&
              (cardScheduled.headwayMin != null ||
                cardScheduled.headwayRange != null ||
                (cardScheduled.departures != null && cardScheduled.departures.length > 0) ||
                (cardScheduled.departureGroups != null &&
                  cardScheduled.departureGroups.length > 0) ||
                (cardScheduled.first && cardScheduled.last))
              ? formatScheduledLine(cardScheduled, cardT, cardTWithParams)
              : cardT('common.noScheduledBuses')
          })()}
        </div>
        {cardScheduled?.departureGroups && cardScheduled.departureGroups.length > 0 ? (
          <SpecialDeparturesLine special={cardScheduled.departureGroups} lang={lang} />
        ) : cardScheduled?.departures && cardScheduled.departures.length > 0 ? (
          <DepartureChips departures={cardScheduled.departures} lang={lang} cap={CARD_CHIP_LIMIT} />
        ) : null}
        {cardScheduled?.special ? (
          <SpecialDeparturesLine special={cardScheduled.special} lang={lang} />
        ) : null}
      </div>
    ) : (
      <div className="space-y-2">
        <div className="flex flex-wrap justify-center gap-1.5 pb-0.5 sm:gap-2">
          {visible.map((entry, entryIdx) => {
            const remark =
              pickLang(
                { en: entry.rmk_en ?? '', tc: entry.rmk_tc ?? '', sc: entry.rmk_sc ?? '' },
                lang
              ).trim() || null
            const label = formatEtaOrdinals(entryIdx + 1, lang)
            const isFirst = entryIdx === 0
            const operatorTag = hasMultipleOperators ? (
              <>
                <span
                  aria-hidden
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: getOperatorColor(entry.co) }}
                />
                <span className="sr-only">{formatOperatorCode(entry.co)}</span>
              </>
            ) : null
            if (isFirst) {
              return (
                <div
                  key={`${entry.co}:${entry.eta_seq ?? entry.eta}:${entryIdx}`}
                  className="bg-primary-container text-on-primary-container min-w-0 shrink-0 basis-[calc((100%_-_0.75rem)/3)] rounded-xl px-2 py-1.5 text-center sm:basis-[calc((100%_-_1rem)/3)] sm:px-3 sm:py-2"
                >
                  <div className="m3-label-md flex items-center justify-center gap-1 opacity-80">
                    {operatorTag}
                    <span>{label}</span>
                  </div>
                  <div className="mt-0.5">
                    <TickingKmbMinutes
                      eta={entry.eta}
                      dataTimestamp={entry.data_timestamp}
                      lang={lang}
                      variant="panel"
                      active={expanded}
                    />
                  </div>
                  {remark ? (
                    <div className="m3-label-md mt-1 truncate opacity-80" title={remark}>
                      {remark}
                    </div>
                  ) : null}
                </div>
              )
            }
            return (
              <div
                key={`${entry.co}:${entry.eta_seq ?? entry.eta}:${entryIdx}`}
                className="bg-surface-container-high min-w-0 shrink-0 basis-[calc((100%_-_0.75rem)/3)] rounded-lg px-2 py-1.5 text-center sm:basis-[calc((100%_-_1rem)/3)] sm:px-2.5"
              >
                <div className="text-on-surface-variant m3-label-md flex items-center justify-center gap-1">
                  {operatorTag}
                  <span>{label}</span>
                </div>
                <div className="mt-0.5">
                  <TickingKmbMinutes
                    eta={entry.eta}
                    dataTimestamp={entry.data_timestamp}
                    lang={lang}
                    variant="plain"
                    className="text-on-surface font-tabular text-base font-semibold tracking-tight sm:text-lg"
                    active={expanded}
                  />
                </div>
                {remark ? (
                  <div
                    className="text-on-surface-variant m3-label-md mt-0.5 truncate"
                    title={remark}
                  >
                    {remark}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
        {stopCode ? (
          <div className="text-on-surface-variant m3-label-sm flex min-w-0 items-center gap-1.5 overflow-hidden">
            <span className="min-w-0 flex-1 truncate font-mono">{stopCode}</span>
          </div>
        ) : null}
      </div>
    )

  return (
    <RouteStopCard
      expanded={expanded}
      onToggle={onToggle}
      seq={seq}
      name={name}
      subtitle={stopCode}
      eta={<TickingSoonestPill etas={stopEtas} lang={lang} />}
      panel={panel}
      toggleLabel={name}
      selectLabel={selectLabel}
      onSelect={onSelect}
    />
  )
}

/**
 * Colored pill with a sticky vertical label. The building block of the fare
 * rail and the CTB street rail. Sections without data render the neutral
 * rail with no label. Renders as a grid item spanning its run in timeline
 * mode, or stretched inside a SectionRail in section mode.
 */
function RailPill({
  label,
  color,
  flip = true,
  className,
  style,
}: {
  label: string | null
  color: string
  /**
   * False renders the label upright instead of upside down. The street rail
   * passes this for Chinese, which conventionally reads top to bottom with
   * no rotation; Latin keeps the fare rail style.
   */
  flip?: boolean
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <div
      data-expand-rail
      aria-hidden={!label}
      aria-label={label ?? undefined}
      title={label ?? undefined}
      className={cn('flex flex-col rounded-full py-2', label ? 'min-h-16' : 'min-h-0', className)}
      style={{ backgroundColor: color, ...style }}
    >
      {label ? (
        <div className="sticky top-0 flex justify-center">
          <span
            aria-hidden
            className={cn(
              'font-tabular m3-label-md font-semibold whitespace-nowrap',
              getReadableForeground(color),
              flip && 'rotate-180'
            )}
            style={{ writingMode: 'vertical-rl' }}
          >
            {label}
          </span>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Vertical section rail copied from the fare display: a colored pill with a
 * sticky vertical label. Used for both the fare rail and the CTB street rail.
 * Sections without data render the neutral rail with no label.
 */
function SectionRail({
  label,
  color,
  flip = true,
}: {
  label: string | null
  color: string
  /**
   * False renders the label upright instead of upside down. The street rail
   * passes this for Chinese, which conventionally reads top to bottom with
   * no rotation; Latin keeps the fare rail style.
   */
  flip?: boolean
}) {
  return (
    <div className="flex w-7 shrink-0 flex-col">
      <RailPill label={label} color={color} flip={flip} className="flex-1" />
    </div>
  )
}

/**
 * Origin/destination matrix from the TD GTFS fare tables for one variant. The
 * boarding stop fare from hk-bus-eta stays as the fallback when the variant
 * has no compiled table. Shared by the header fare toggle (visibility) and
 * the stop list (display) so both read the same table.
 */
function useVariantFareTable(
  currentVariant: RouteVariant | null,
  variantStops: KmbRouteStopLite[],
  holidayOverride: { listKey: string; enabled: boolean } | null
) {
  const listVariantKey = currentVariant
    ? routeVariantKey({
        co: currentVariant.co as Company,
        route: currentVariant.route,
        bound: currentVariant.bound,
        serviceType: currentVariant.serviceType,
        gtfsId: currentVariant.gtfsId,
      })
    : null
  const fareIndex = useFareIndex()
  const tick = useTickingNow(60_000)
  const nowMinute = Math.floor(tick / 60_000)
  const defaultHolidayMode = React.useMemo(() => {
    if (!fareIndex) return false
    return isHolidayFareDay(new Date(nowMinute * 60_000), fareIndex.holidays ?? [])
  }, [fareIndex, nowMinute])
  const resolvedFareTable = React.useMemo(
    () => resolveFareVariantForStop(fareIndex, listVariantKey, variantStops[0]?.stopId),
    [fareIndex, listVariantKey, variantStops]
  )
  const holidayFareAvailable = hasHolidayFareTable(resolvedFareTable)
  const activeFareKey = currentVariant?.key ?? null
  const holidayMode =
    holidayOverride?.listKey === activeFareKey ? holidayOverride.enabled : defaultHolidayMode
  const fareTable = React.useMemo(
    () => fareTableForMode(resolvedFareTable, holidayMode),
    [resolvedFareTable, holidayMode]
  )
  const fareStopIndices = React.useMemo(
    () => (fareTable ? mapRouteStopsToFareIndices(fareTable, variantStops) : null),
    [fareTable, variantStops]
  )
  const hasFareData = Boolean(
    fareTable?.fares.some((ranges) => ranges !== null && ranges.length > 0)
  )
  const showFareToggle = Boolean(
    currentVariant && fareTable && fareStopIndices && hasFareData && variantStops.length > 1
  )
  return { fareTable, fareStopIndices, showFareToggle, holidayFareAvailable, holidayMode }
}

function KmbRouteStopList({
  currentVariant,
  variantStops,
  stopsById,
  etas,
  lang,
  onSelectStopGroup,
  listKey,
  expandedKey,
  onToggleStop,
  fareTable,
  fareStopIndices,
  fareViewMode,
  fareFromIndex,
  onFareFromChange,
  holidayFareMode,
}: {
  listKey: string
  currentVariant: RouteVariant
  variantStops: KmbRouteStopLite[]
  stopsById: Map<string, KmbStopSearchItem>
  etas: Record<string, KmbEtaEntryWithLeg[]>
  lang: UiLanguage
  onSelectStopGroup?: (payload: { stopIds: string[]; title: string; route: string }) => void
  expandedKey: string | null
  onToggleStop: (cardKey: string) => void
  fareTable: VariantFares | null
  fareStopIndices: number[] | null
  fareViewMode: FareViewMode
  fareFromIndex: number
  onFareFromChange: (index: number) => void
  holidayFareMode: boolean
}) {
  const [faresBySeqByCo, setFaresBySeqByCo] = React.useState<
    Record<string, Record<number, number>>
  >({})

  React.useEffect(() => {
    let cancelled = false
    Promise.all([getEtaDbIndexes(), getEtaDbHolidays()])
      .then(([{ routeVariantIndex }, holidays]) => {
        if (cancelled) return
        // Joint detail mixes operators (primary order plus partner-only
        // stops). Each stop's fare must come from its own operator's table:
        // a CTB seq looked up in the KMB fare array returns the wrong fare.
        const byCo: Record<string, Record<number, number>> = {}
        const seenCo = new Set<string>()
        for (const rs of variantStops) {
          const co = normalizeOperator(rs.co)
          if (seenCo.has(co)) continue
          seenCo.add(co)
          const key = routeVariantKey({
            co: co as Company,
            route: currentVariant.route,
            bound: rs.bound,
            serviceType: rs.serviceType,
            gtfsId: rs.gtfsId,
          })
          const entry =
            routeVariantIndex.get(key) ??
            findRouteEntryByFamily(routeVariantIndex, {
              co: co as Company,
              route: currentVariant.route,
              bound: rs.bound,
              serviceType: rs.serviceType,
            })
          byCo[co] = entry
            ? getFaresBySeq(entry, co, {
                isHoliday: holidayFareMode,
                holidays,
                entries: routeVariantIndex,
              })
            : {}
        }
        setFaresBySeqByCo(byCo)
      })
      .catch(() => {
        if (!cancelled) setFaresBySeqByCo({})
      })
    return () => {
      cancelled = true
    }
    // listKey already remounts this list on variant change, and the key
    // string is cheaper to depend on than the whole variant object.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [listKey, holidayFareMode])

  const { t } = useTranslations(lang)

  // Only CTB stops split "{name}, {street}". Other operators keep the
  // existing stop-name parsing untouched. Joint routes serve stops from
  // both operators, so the rail must not depend on the primary operator.
  const isCtbRoute = (currentVariant.operators ?? [currentVariant.co]).some(
    (op) => normalizeOperator(op) === 'ctb'
  )

  const terminusIndex = Math.max(0, variantStops.length - 1)

  // Original section rail: boarding stop fare to the terminus. The GTFS
  // matrix is authoritative here; hk-bus-eta stays as the fallback. The
  // fallback reads the stop's own operator table so Citybus stops on a
  // KMB-primary joint route do not inherit a KMB seq fare.
  const fareToTerminus = React.useCallback(
    (index: number) => {
      if (fareTable && fareStopIndices) {
        const from = fareStopIndices[index] ?? -1
        const to = fareStopIndices[terminusIndex] ?? -1
        if (from >= 0 && to > from) {
          const fare = fareForIndices(fareTable, from, to)
          if (fare !== null) return fare
        }
      }
      const rs = variantStops[index]
      if (!rs) return null
      return faresBySeqByCo[normalizeOperator(rs.co)]?.[rs.seq] ?? null
    },
    [fareTable, fareStopIndices, terminusIndex, faresBySeqByCo, variantStops]
  )

  // The toggle changes only the left rail: sections in the original mode,
  // fares from the chosen boarding stop in by-stop mode. The stop cards stay.
  const fareForRail = React.useCallback(
    (index: number) => {
      if (fareViewMode !== 'byStop' || !fareTable || !fareStopIndices) {
        return fareToTerminus(index)
      }
      const from = fareStopIndices[fareFromIndex] ?? -1
      const to = fareStopIndices[index] ?? -1
      if (from < 0 || to <= from) return null
      return fareForIndices(fareTable, from, to)
    },
    [fareViewMode, fareTable, fareStopIndices, fareFromIndex, fareToTerminus]
  )

  const sections = React.useMemo(
    () => groupIntoFareSections(variantStops, (_rs, index) => fareForRail(index)),
    [variantStops, fareForRail]
  )

  // Known fare sections consume palette indices in order; unknown
  // sections render the neutral rail without shifting later colors.
  // Shared with the timeline grid below so both modes agree.
  const sectionColors = React.useMemo(
    () =>
      sections.map((section, idx) => {
        if (section.fare === null) return FARE_UNKNOWN_COLOR
        const knownIdx = sections.slice(0, idx).filter((s) => s.fare !== null).length
        return getFareSectionColor(knownIdx)
      }),
    [sections]
  )

  const seqByStopSeq = React.useMemo(() => {
    // Key by stop identity: KMB and CTB halves of a joint route reuse the
    // same seq numbers, so a bare seq key would hand partner stops the
    // primary half's position number.
    const map = new Map<string, number>()
    variantStops.forEach((rs, index) => {
      const key = `${normalizeOperator(rs.co)}|${rs.stopId}|${rs.seq}`
      if (!map.has(key)) map.set(key, index + 1)
    })
    return map
  }, [variantStops])

  // Same-base grouping for the "view ETAs" click, precomputed once per
  // list render. Calling it per card re-parses every stop name per card.
  const stopGroups = React.useMemo(() => {
    const baseByStopId = new Map<string, string>()
    for (const rs of variantStops) {
      if (baseByStopId.has(rs.stopId)) continue
      const stop = stopsById.get(rs.stopId)
      if (!stop) continue
      const name = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
      const parsed = parseKmbStopNameCached(name, { isKmb: isKmbStop(stop), lang })
      baseByStopId.set(rs.stopId, parsed.name)
    }
    const idsByBase = new Map<string, string[]>()
    for (const rs of variantStops) {
      const base = baseByStopId.get(rs.stopId)
      if (!base) continue
      const list = idsByBase.get(base)
      if (list) {
        if (!list.includes(rs.stopId)) list.push(rs.stopId)
      } else {
        idsByBase.set(base, [rs.stopId])
      }
    }
    const out = new Map<string, { stopIds: string[]; title: string }>()
    for (const [base, stopIds] of idsByBase) {
      if (stopIds.length === 0) continue
      out.set(stopIds[0]!, { stopIds, title: base })
      for (const stopId of stopIds.slice(1)) {
        const first = baseByStopId.get(stopId)
        if (first !== undefined && !out.has(stopId)) {
          // Same base reachable from any member stop.
          out.set(stopId, { stopIds, title: base })
        }
      }
    }
    return out
  }, [variantStops, stopsById, lang])

  // First stop row per section, so entrance stagger stays global
  // across sections. The list remounts on `listKey`, which replays the
  // stagger on variant change but keeps rows still on refresh.
  const sectionStartRows = React.useMemo(() => {
    const counts = sections.map((section) => section.items.length)
    return counts.map((_, idx) => counts.slice(0, idx).reduce((a, b) => a + b, 0))
  }, [sections])

  // Street per stop for the CTB street rail. Null when the stop name has
  // no "{name}, {street}" shape. Keyed by stop identity: joint halves reuse
  // seq numbers, and only CTB rows carry the street shape.
  const streetBySeq = React.useMemo(() => {
    const map = new Map<string, string | null>()
    if (!isCtbRoute) return map
    for (const rs of variantStops) {
      if (normalizeOperator(rs.co) !== 'ctb') continue
      const key = `${rs.stopId}|${rs.seq}`
      if (map.has(key)) continue
      const stop = stopsById.get(rs.stopId)
      const fullName = stop
        ? pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
        : rs.stopId
      const parsed = parseKmbStopNameCached(fullName, {
        isKmb: isKmbStop(stop),
        lang,
      })
      map.set(key, parseCtbStopNameCached(parsed.name).street)
    }
    return map
  }, [variantStops, stopsById, lang, isCtbRoute])

  // Skip the street rail entirely when no stop on the route has a street.
  const showStreetRail =
    isCtbRoute && Array.from(streetBySeq.values()).some((street) => street !== null)

  // Global street runs across the whole route. A road never splits at a fare
  // boundary; consecutive stops on the same street share one rail. Stops
  // without a street get the neutral rail with no label, the same way fare
  // sections without fare data skip the label.
  const streetSections = React.useMemo(() => {
    if (!showStreetRail) return null
    return buildStreetRuns(variantStops, (rs) => streetBySeq.get(`${rs.stopId}|${rs.seq}`) ?? null)
  }, [variantStops, streetBySeq, showStreetRail])

  // Row timeline for grid mode: one row per stop, fare runs in column 1 and
  // street runs in column 2, each spanning exactly its own rows. Both rails
  // stay continuous with independent breaks, so neither splits the other.
  // Runs partition the stop list in order, so starts are cumulative offsets.
  const timeline = React.useMemo(() => {
    if (!streetSections) return null
    const withRows = <R extends { key: string; items: readonly unknown[] }>(runs: R[]) => {
      let row = 1
      return runs.map((run) => {
        const start = row
        row += run.items.length
        return { ...run, start, span: run.items.length }
      })
    }
    return {
      fareRuns: withRows(
        sections.map((section, sectionIdx) => ({
          key: `fare:${section.fare ?? 'unknown'}:${sectionIdx}`,
          label: section.fare !== null ? formatFareHkd(section.fare) : null,
          color: sectionColors[sectionIdx] ?? FARE_UNKNOWN_COLOR,
          items: section.items,
        }))
      ),
      streetRuns: withRows(
        streetSections.map((streetSection, streetIdx) => ({
          key: `street:${streetSection.street ?? 'unknown'}:${streetIdx}`,
          label: streetSection.street,
          color:
            streetSection.street !== null
              ? getStreetSectionColor(streetSection.colorIdx)
              : FARE_UNKNOWN_COLOR,
          items: streetSection.items,
        }))
      ),
    }
  }, [streetSections, sections, sectionColors])

  const formatStop = (rs: KmbRouteStopLite) => {
    const stop = stopsById.get(rs.stopId)
    const fullName = stop
      ? pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
      : rs.stopId
    const parsed = parseKmbStopNameCached(fullName, {
      isKmb: isKmbStop(stop),
      lang,
    })
    // Split the street off the already-parsed name so joint KMB/CTB stops
    // keep the EN title-casing. Per stop row: a KMB-primary joint route
    // still serves CTB stops with the "{name}, {street}" shape.
    const ctb = normalizeOperator(rs.co) === 'ctb' ? parseCtbStopNameCached(parsed.name) : null
    return {
      name: pickCtbDisplayName(ctb?.name, parsed.name),
      stopCode: parsed.platform ?? parsed.stopCode,
    }
  }

  const renderStopCard = (rs: KmbRouteStopLite) => {
    const seq = seqByStopSeq.get(`${normalizeOperator(rs.co)}|${rs.stopId}|${rs.seq}`) ?? rs.seq
    const stopEtas = etas[rs.stopId] ?? []
    const formatted = formatStop(rs)
    // Same-base grouping was precomputed once per list render (O(n)), not
    // per card. A 100-stop route was doing ~10k name comparisons before.
    const group = stopGroups.get(rs.stopId)
    const cardKey = `${rs.stopId}:${rs.seq}`
    return (
      <KmbRouteStopCard
        stopEtas={stopEtas}
        stopId={rs.stopId}
        name={formatted.name}
        stopCode={formatted.stopCode}
        seq={seq}
        lang={lang}
        expanded={expandedKey === cardKey}
        onToggle={() => onToggleStop(cardKey)}
        selectLabel={group && onSelectStopGroup ? t('common.viewEtas') : undefined}
        onSelect={
          group && onSelectStopGroup
            ? () =>
                onSelectStopGroup({
                  stopIds: group.stopIds,
                  title: group.title,
                  route: currentVariant.route,
                })
            : undefined
        }
      />
    )
  }

  return (
    <div key={listKey} data-expand-frame className="space-y-2 sm:space-y-3">
      {fareViewMode === 'byStop' && fareTable && fareStopIndices ? (
        <label className="bg-surface-container flex min-h-[44px] min-w-[12rem] flex-1 items-center gap-2 rounded-full px-3 py-1.5">
          <span className="text-on-surface-variant m3-label-md shrink-0">{t('kmb.fareFrom')}</span>
          <select
            aria-label={t('kmb.fareFromStop')}
            value={fareFromIndex}
            onChange={(event) => onFareFromChange(Number(event.target.value))}
            className="text-on-surface m3-body-md min-w-0 flex-1 truncate bg-transparent focus-visible:outline-none"
          >
            {variantStops.map((rs, index) =>
              index === variantStops.length - 1 ? null : (
                <option key={`${rs.stopId}:${rs.seq}`} value={index}>
                  {index + 1}. {formatStop(rs).name}
                </option>
              )
            )}
          </select>
        </label>
      ) : null}
      {timeline ? (
        <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-2">
          {timeline.fareRuns.map((run) => (
            <RailPill
              key={run.key}
              label={run.label}
              color={run.color}
              className="w-7"
              style={{ gridColumn: 1, gridRow: `${run.start} / span ${run.span}` }}
            />
          ))}
          {timeline.streetRuns.map((run) => (
            <RailPill
              key={run.key}
              label={run.label}
              color={run.color}
              flip={lang === 'en'}
              className="w-7"
              style={{ gridColumn: 2, gridRow: `${run.start} / span ${run.span}` }}
            />
          ))}
          {variantStops.map((rs, index) => (
            <div
              key={`${rs.stopId}:${rs.seq}`}
              id={`kmb-route-stop-${rs.stopId}:${rs.seq}`}
              className={cn(
                'ui-cv-row min-w-0 scroll-mt-4 py-0.5 sm:py-1',
                staggerClassForIndex(index)
              )}
              style={{ gridColumn: 3, gridRow: index + 1 }}
            >
              {renderStopCard(rs)}
            </div>
          ))}
        </div>
      ) : (
        sections.map((section, sectionIdx) => {
          const fareLabel = section.fare !== null ? formatFareHkd(section.fare) : null
          const sectionColor = sectionColors[sectionIdx] ?? FARE_UNKNOWN_COLOR
          return (
            <section
              key={`${section.fare ?? 'unknown'}:${sectionIdx}`}
              aria-label={fareLabel ?? undefined}
              className="flex gap-2"
            >
              <SectionRail label={fareLabel} color={sectionColor} />
              <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
                {section.items.map((rs, itemIdx) => (
                  <div
                    key={`${rs.stopId}:${rs.seq}`}
                    id={`kmb-route-stop-${rs.stopId}:${rs.seq}`}
                    className={cn(
                      'ui-cv-row scroll-mt-4',
                      staggerClassForIndex((sectionStartRows[sectionIdx] ?? 0) + itemIdx)
                    )}
                  >
                    {renderStopCard(rs)}
                  </div>
                ))}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}

// View switches remount this component while the pane-store arrays stay
// stable. Cache route selection rows and stop-name usage counts per array
// identity; the shared search-index cache lives in route-search-cache.
const naturalRouteCollator = new Intl.Collator(undefined, { numeric: true })

const routeSelectionsCache = new WeakMap<object, Map<string, RouteSelection[]>>()

function getRouteSelectionsCached(
  routes: KmbRouteInfoLite[],
  preferred: string | null | undefined
): RouteSelection[] {
  let byPreference = routeSelectionsCache.get(routes)
  if (!byPreference) {
    byPreference = new Map()
    routeSelectionsCache.set(routes, byPreference)
  }
  const key = String(preferred ?? '')
  const cached = byPreference.get(key)
  if (cached) return cached
  const map = new Map<string, RouteSelection>()
  for (const r of routes) {
    const operators = routeOperators(r)
    const co = pickPrimaryOperator(operators, preferred)
    const orderedOperators = [co, ...operators.filter((op) => op !== co)]
    const region = String(r.region ?? '').trim()
    const selectionKey = routeSelectionKey({
      co,
      route: r.route,
      region,
      operators,
      routeGroupKey: r.routeGroupKey,
      jointVariantKey: r.jointVariantKey,
    })
    if (!map.has(selectionKey)) {
      map.set(selectionKey, {
        co,
        route: r.route,
        region,
        operators: orderedOperators,
        routeGroupKey: String(r.routeGroupKey ?? '').trim(),
      })
    }
  }
  const out = Array.from(map.values()).sort(
    (a, b) =>
      naturalRouteCollator.compare(a.route, b.route) ||
      naturalRouteCollator.compare(a.region, b.region)
  )
  byPreference.set(key, out)
  return out
}

const usageByStopNameCache = new WeakMap<
  KmbRouteStopLite[],
  {
    stopsById: Map<string, KmbStopSearchItem>
    lang: UiLanguage
    usage: Map<string, number>
  }
>()

function getUsageByStopNameCached(
  routeStops: KmbRouteStopLite[],
  stopsById: Map<string, KmbStopSearchItem>,
  lang: UiLanguage
) {
  const cached = usageByStopNameCache.get(routeStops)
  if (cached && cached.stopsById === stopsById && cached.lang === lang) {
    return cached.usage
  }
  const usage = countRoutesByStopName(routeStops, stopsById, lang)
  usageByStopNameCache.set(routeStops, { stopsById, lang, usage })
  return usage
}

function useKmbRouteList() {
  const [routes, setRoutes] = React.useState<KmbRouteInfoLite[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [retryKey, setRetryKey] = React.useState(0)

  React.useEffect(() => {
    let cancelled = false
    fetchKmbRoutes()
      .then((data) => {
        if (cancelled) return
        setRoutes(mapRouteListCached(data))
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load routes')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [retryKey])

  const retry = React.useCallback(() => {
    setError(null)
    setLoading(true)
    setRetryKey((k) => k + 1)
  }, [])

  return { routes, loading, error, retry }
}

function useKmbStops() {
  // Share the pane-store list so the routes view never fetches its own
  // copy when the stops pane already loaded one. Always revalidate on
  // mount through the cached fetcher; the store guard skips the write
  // when the contents are unchanged.
  const stops = usePaneStore((s) => s.kmbStops)
  const setStops = usePaneStore((s) => s.setKmbStops)
  React.useEffect(() => {
    let cancelled = false
    fetchKmbStops()
      .then((data) => {
        if (!cancelled) setStops(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [setStops])
  return stops
}

function useKmbRouteGeometry(
  params: {
    variant: {
      key: string
      co: string
      route: string
      bound: string
      serviceType: string
      gtfsId: string
    } | null
    points: GeoPoint[]
  },
  { stopsVariantKey }: { stopsVariantKey: string | null }
): GeoPoint[] | null {
  const [result, setResult] = React.useState<{
    variantKey: string
    geometry: GeoPoint[]
  } | null>(null)
  const variant = params.variant && stopsVariantKey === params.variant.key ? params.variant : null

  React.useEffect(() => {
    if (!variant || params.points.length < 2) return
    let cancelled = false
    const load = async () => {
      // The per-operator bound lives on the raw eta-db entry. The variant
      // already carries its gtfsId, so geometry resolves to the same
      // region's waypoint file without an extra lookup.
      const gtfsId = String(variant.gtfsId ?? '').trim() || null
      let perCoBound: string | null = null
      try {
        const { routeVariantIndex } = await getEtaDbIndexes()
        const entry =
          routeVariantIndex.get(
            routeVariantKey({
              co: normalizeOperator(variant.co) as Company,
              route: variant.route,
              bound: variant.bound,
              serviceType: variant.serviceType,
              gtfsId: variant.gtfsId,
            })
          ) ??
          findRouteEntryByFamily(routeVariantIndex, {
            co: normalizeOperator(variant.co) as Company,
            route: variant.route,
            bound: variant.bound,
            serviceType: variant.serviceType,
          })
        if (entry) {
          perCoBound = entry.bound[entry.co[0]] ?? null
        }
      } catch {
        perCoBound = null
      }
      if (cancelled) return
      return getRouteDisplayGeometry({
        variantKey: variant.key,
        gtfsId,
        bound: perCoBound,
        points: params.points,
      })
    }
    load()
      .then((geometry) => {
        if (!cancelled && geometry) setResult({ variantKey: variant.key, geometry })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [variant, params.points])

  return result && result.variantKey === variant?.key ? result.geometry : null
}

export function KmbRoutesView({
  lang,
  initialSelection,
  selectionRevision = 0,
  onSelectStopGroup,
  autoRefreshSeconds,
}: {
  lang: UiLanguage
  initialSelection?: {
    co: string
    route: string
    region?: string
    bound?: string
    serviceType?: string
    operators?: string[]
    routeGroupKey?: string
  }
  /** Bumped on an explicit list selection so re-clicking the same item re-applies it. */
  selectionRevision?: number
  onSelectStopGroup?: (payload: { stopIds: string[]; title: string; route: string }) => void
  /** Honours the global refresh setting, including off (0). */
  autoRefreshSeconds?: number
}) {
  const { t, tWithParams } = useTranslations(lang)
  const tabActive = useNavTabActive()
  const { routes, loading, error, retry } = useKmbRouteList()
  const handleRetryRoutes = React.useCallback(() => {
    retry()
  }, [retry])
  const allStops = useKmbStops()
  const stopsById = React.useMemo(() => getRouteStopsByIdCached(allStops), [allStops])

  const [query, setQuery] = React.useState('')
  const [debouncedQuery, setDebouncedQuery] = React.useState('')
  const [operators, setOperators] = React.useState<string[]>([])
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const routeStopsAll = usePaneStore((s) => s.kmbRouteStops)
  const setRouteStopsAll = usePaneStore((s) => s.setKmbRouteStops)
  const [fuse, setFuse] = React.useState<RouteFuseInstance | null>(null)
  const [manualSelection, setManualSelection] = React.useState<{
    sourceKey: string
    routeKey: RouteSelection | null
    variant: RouteVariant | null
  }>({ sourceKey: '', routeKey: null, variant: null })
  const [variantStops, setVariantStops] = React.useState<KmbRouteStopLite[]>([])
  const [stopsVariantKey, setStopsVariantKey] = React.useState<string | null>(null)
  const [etas, setEtas] = React.useState<Record<string, KmbEtaEntryWithLeg[]>>({})
  const [expandedStop, setExpandedStop] = React.useState<{
    variantKey: string
    cardKey: string
  } | null>(null)
  // Map camera and selected-marker updates wait for the card transition to
  // finish. Updating the map on the same frame as the row expansion makes
  // the map repaint compete with the card for every frame.
  const [mapExpandedStop, setMapExpandedStop] = React.useState<{
    variantKey: string
    cardKey: string
  } | null>(null)

  const addFavorite = useAppStore((s) => s.addFavorite)
  const jointRouteInfoOperator = useAppStore((s) => s.jointRouteInfoOperator)

  const routeEntries = React.useMemo(
    () => getRouteSelectionsCached(routes, jointRouteInfoOperator),
    [routes, jointRouteInfoOperator]
  )

  const initialKey = React.useMemo(
    () =>
      initialSelection
        ? `${resolveAppCompany(initialSelection.co, initialSelection.route)}|${initialSelection.route}|${regionOrdinal(initialSelection.region ?? '')}|${initialSelection.bound ?? ''}|${initialSelection.serviceType ?? ''}|@${selectionRevision}`
        : '',
    [initialSelection, selectionRevision]
  )

  const autoRouteKey = React.useMemo(() => {
    if (!initialSelection || routes.length === 0) return null
    const co = resolveAppCompany(initialSelection.co, initialSelection.route)
    const route = initialSelection.route
    const region = initialSelection.region
    const jointSelection =
      Boolean(initialSelection.routeGroupKey) || (initialSelection.operators?.length ?? 0) > 1
    const inRegion = routeEntries.filter(
      (e) =>
        e.route === route &&
        (jointSelection || e.co === co || e.operators.includes(co)) &&
        (jointSelection || region === undefined || region === '' || sameRegion(e.region, region))
    )
    return inRegion[0] ?? null
  }, [initialSelection, routes, routeEntries])

  const autoVariant = React.useMemo(() => {
    if (!initialSelection || !autoRouteKey || routes.length === 0) return null
    const co = resolveAppCompany(initialSelection.co, initialSelection.route)
    const route = initialSelection.route
    const jointSelection =
      Boolean(initialSelection.routeGroupKey) || (initialSelection.operators?.length ?? 0) > 1
    const matchingVariants = routes.filter(
      (r) =>
        r.route === route &&
        (jointSelection ||
          normalizeOperator(String(r.co ?? 'kmb')) === co ||
          (r.operators ?? []).includes(co)) &&
        (jointSelection || sameRegion(String(r.region ?? '').trim(), autoRouteKey.region))
    )
    if (!matchingVariants.length) return null
    const matchedVariant =
      initialSelection.bound !== undefined
        ? matchingVariants.find(
            (v) =>
              v.bound === initialSelection.bound &&
              (initialSelection.serviceType ? v.serviceType === initialSelection.serviceType : true)
          )
        : undefined
    const target =
      matchedVariant ??
      pickCanonicalVariant(
        matchingVariants.map((v) => ({
          bound: v.bound,
          serviceType: v.serviceType,
          source: v,
        }))
      )?.source ??
      matchingVariants[0]
    if (!target) return null
    const targetGtfsId = String(target.gtfsId ?? '').trim()
    const operators = routeOperators(target)
    return {
      key: targetGtfsId
        ? `${target.co}|${target.route}|${target.bound}|${target.serviceType}|${targetGtfsId}`
        : `${target.co}|${target.route}|${target.bound}|${target.serviceType}`,
      co: String(target.co ?? 'kmb'),
      route: target.route,
      bound: target.bound,
      serviceType: target.serviceType,
      gtfsId: targetGtfsId,
      region: String(target.region ?? '').trim(),
      operators,
      routeGroupKey: String(target.routeGroupKey ?? ''),
      jointVariantKey: String(target.jointVariantKey ?? ''),
      origin: target.origin,
      destination: target.destination,
    }
  }, [autoRouteKey, initialSelection, routes])

  const selectedRouteKey =
    manualSelection.sourceKey === initialKey || initialKey === ''
      ? manualSelection.routeKey
      : autoRouteKey
  const selectedVariant =
    manualSelection.sourceKey === initialKey || initialKey === ''
      ? manualSelection.variant
      : autoVariant

  const setSelectedRouteKey = React.useCallback(
    (routeKey: RouteSelection | null) => {
      setManualSelection((prev) => ({ ...prev, sourceKey: initialKey, routeKey, variant: null }))
    },
    [initialKey]
  )

  const setSelectedVariant = React.useCallback(
    (variant: RouteVariant | null) => {
      setManualSelection((prev) => ({ ...prev, sourceKey: initialKey, variant }))
    },
    [initialKey]
  )

  // Debounce the query so the ranker and Fuse run less often while typing.
  React.useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query), 150)
    return () => window.clearTimeout(id)
  }, [query])

  // Load the full route-stop table for stop-name matching and via lines.
  // Shared through the pane store so the stops pane and routes view reuse
  // the same array. Always revalidates on mount; the cached fetcher plus
  // the store guard make repeat loads cheap and render-free.
  React.useEffect(() => {
    let cancelled = false
    fetchKmbRouteStops()
      .then((data) => {
        if (!cancelled) setRouteStopsAll(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [setRouteStopsAll])

  const searchIndex = React.useMemo(
    () => getRouteSearchIndexCached(routes, routeStopsAll, stopsById, jointRouteInfoOperator),
    [routes, routeStopsAll, stopsById, jointRouteInfoOperator]
  )

  // Fuse loads lazily so the fuzzy index stays out of the first paint. The build
  // follows searchIndex so stop names join the fuzzy fallback once the
  // route-stop table arrives.
  const fuseBuildRef = React.useRef(0)
  React.useEffect(() => {
    if (searchIndex.length === 0) return
    fuseBuildRef.current += 1
    const build = fuseBuildRef.current
    let cancelled = false
    void loadRouteFuseIndex(searchIndex).then((instance) => {
      if (!cancelled && instance && fuseBuildRef.current === build) setFuse(instance)
    })
    return () => {
      cancelled = true
    }
  }, [searchIndex])

  const operatorOptions = React.useMemo(() => operatorCounts(searchIndex), [searchIndex])

  const usageByStopName = React.useMemo(
    () =>
      selectedRouteKey
        ? new Map<string, number>()
        : getUsageByStopNameCached(routeStopsAll, stopsById, lang),
    [routeStopsAll, stopsById, lang, selectedRouteKey]
  )

  const searchHits = React.useMemo(
    () =>
      searchRouteIndex(searchIndex, debouncedQuery, {
        operator: operators.length > 0 ? operators : null,
        lang,
        fuse,
        stopsById,
      }),
    [searchIndex, debouncedQuery, operators, lang, fuse, stopsById]
  )

  const { visibleCount, hasMore, sentinelRef, loadMore } = useInfiniteScroll({
    totalItems: searchHits.length,
    initialPageSize: 40,
    pageSize: 30,
  })
  const visibleHits = searchHits.slice(0, visibleCount)

  const handleOperatorChange = React.useCallback((codes: string[]) => {
    setOperators(codes)
  }, [])

  const handleClearSearch = React.useCallback(() => {
    setQuery('')
    setDebouncedQuery('')
  }, [])

  const handleClearFilters = React.useCallback(() => {
    setQuery('')
    setDebouncedQuery('')
    setOperators([])
  }, [])

  const variantsForRoute = React.useMemo(() => {
    if (!selectedRouteKey) return []
    const grouped = new Map<string, { rows: KmbRouteInfoLite[]; operators: Set<string> }>()
    const jointSelection =
      Boolean(selectedRouteKey.routeGroupKey) || selectedRouteKey.operators.length > 1
    for (const r of routes) {
      const operators = routeOperators(r)
      const isSelectedOperator =
        normalizeOperator(String(r.co ?? 'kmb')) === selectedRouteKey.co ||
        operators.some((op) => selectedRouteKey.operators.includes(op))
      if (r.route !== selectedRouteKey.route) continue
      const inJointGroup =
        Boolean(r.routeGroupKey) &&
        String(r.routeGroupKey) === String(selectedRouteKey.routeGroupKey ?? '')
      const sharesOperator = operators.some((op) => selectedRouteKey.operators.includes(op))
      if (jointSelection) {
        if (!inJointGroup && !sharesOperator) continue
      } else if (
        !isSelectedOperator ||
        !sameRegion(String(r.region ?? '').trim(), selectedRouteKey.region)
      ) {
        continue
      }
      const gtfsId = String(r.gtfsId ?? '').trim()
      const jointVariantKey = String(r.jointVariantKey ?? '').trim()
      const routeGroupKey = String(r.routeGroupKey ?? '').trim()
      // Normalize termini the same way as joint inference and index
      // cross-pairing (case/space/punctuation-insensitive), so KMB
      // `HAPPY VALLEY RACE COURSE` and CTB `Happy Valley Racecourse`
      // land in one merged variant group instead of splitting.
      const groupKey = [
        String(r.origin.en ?? '')
          .trim()
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, ''),
        String(r.destination.en ?? '')
          .trim()
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, ''),
      ]
        .sort()
        .join('|')
      const key = jointVariantKey
        ? `joint:${jointVariantKey}`
        : routeGroupKey
          ? `group:${routeGroupKey}|${String(r.serviceType)}|${groupKey}`
          : gtfsId
            ? `${r.co}|${r.route}|${r.bound}|${r.serviceType}|${gtfsId}`
            : `${r.co}|${r.route}|${r.bound}|${r.serviceType}`
      let group = grouped.get(key)
      if (!group) {
        group = { rows: [], operators: new Set() }
        grouped.set(key, group)
      }
      group.rows.push(r)
      for (const op of operators) group.operators.add(op)
    }

    const out: RouteVariant[] = []
    for (const [key, group] of grouped) {
      const operators = Array.from(group.operators).sort()
      const primary = pickPrimaryOperator(operators, jointRouteInfoOperator)
      const orderedOperators = [primary, ...operators.filter((op) => op !== primary)]
      const display =
        group.rows.find((row) => normalizeOperator(String(row.co)) === primary) ?? group.rows[0]
      if (!display) continue
      out.push({
        key,
        co: String(display.co ?? primary),
        route: display.route,
        bound: display.bound,
        serviceType: display.serviceType,
        gtfsId: String(display.gtfsId ?? '').trim(),
        region: String(display.region ?? '').trim(),
        operators: orderedOperators,
        routeGroupKey: String(display.routeGroupKey ?? '').trim(),
        jointVariantKey: String(display.jointVariantKey ?? '').trim(),
        origin: display.origin,
        destination: display.destination,
      })
    }
    // Outbound (O, 去程) before inbound (I, 回程); normal timetable
    // (service type 1) before specials.
    out.sort(compareRouteVariants)
    const stopNotesByKey = getRouteVariantStopNotesCached({
      variants: out,
      routeStops: routeStopsAll,
      stopsById,
      lang,
    })
    for (const variant of out) {
      const stopNote = stopNotesByKey.get(variant.key)
      if (stopNote) variant.stopNote = stopNote
    }
    return out
  }, [routes, selectedRouteKey, jointRouteInfoOperator, routeStopsAll, stopsById, lang])

  // One arrow rule for both layouts: two-way only when the selected
  // route serves more than one ordered OD pair. Matches the search
  // `directions` rule so the card and the drilldown agree.
  const routeDirectionArrow = React.useMemo(() => {
    const pairs = new Set(
      variantsForRoute.map(
        (v) =>
          `${String(v.origin.en ?? '')
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, '')}|${String(v.destination.en ?? '')
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, '')}`
      )
    )
    return pairs.size > 1 ? '↔' : '→'
  }, [variantsForRoute])

  // Merged joint variants need no operator tag, but rows missing their
  // `jointVariantKey` (stale cache) would render identical variant buttons
  // with no way to tell them apart. Show the operator when two variants
  // share the same visible label. The key mirrors the dropdown's localized
  // destination text: keying on English would miss duplicates that only
  // collide in tc/sc (or vice versa).
  const showOperatorInVariants = React.useMemo(() => {
    const seen = new Set<string>()
    for (const v of variantsForRoute) {
      const label = `${v.bound}|${formatKmbRouteEndpointName(pickLang(v.destination, lang), { co: v.co, lang })}|${v.serviceType}`
      if (seen.has(label)) return true
      seen.add(label)
    }
    return false
  }, [variantsForRoute, lang])

  const currentVariant = React.useMemo(() => {
    if (!selectedRouteKey) return null
    if (selectedVariant) {
      const match = variantsForRoute.find(
        (v) =>
          v.key === selectedVariant.key ||
          (v.jointVariantKey !== '' &&
            v.jointVariantKey === String(selectedVariant.jointVariantKey ?? ''))
      )
      if (match) return match
    }
    return variantsForRoute[0] ?? null
  }, [selectedRouteKey, selectedVariant, variantsForRoute])

  // Fare display state lives here (not in the stop list) so the compact
  // header toggle and the list read and write the same mode. Entries are
  // keyed by variant so switching routes never leaks another variant's mode.
  const [holidayFareOverride, setHolidayFareOverride] = React.useState<{
    listKey: string
    enabled: boolean
  } | null>(null)
  const activeFareKey = currentVariant?.key ?? null
  const { fareTable, fareStopIndices, showFareToggle, holidayFareAvailable, holidayMode } =
    useVariantFareTable(currentVariant, variantStops, holidayFareOverride)
  // Compact (non-desktop) drilldown only: sheet position over the full-bleed
  // map. Persists across route switches within the pane.
  const [sheetSnap, setSheetSnap] = React.useState<SheetSnap>('half')
  const [fareView, setFareView] = React.useState<{
    listKey: string
    mode: FareViewMode
  } | null>(null)
  const [fareFrom, setFareFrom] = React.useState<{ listKey: string; index: number } | null>(null)
  const fareViewMode: FareViewMode =
    fareView?.listKey === activeFareKey ? fareView.mode : 'sections'
  const fareFromIndex =
    fareFrom?.listKey === activeFareKey
      ? Math.min(fareFrom.index, Math.max(0, variantStops.length - 2))
      : 0
  const handleFareViewModeChange = React.useCallback(
    (mode: FareViewMode) => {
      if (activeFareKey) setFareView({ listKey: activeFareKey, mode })
    },
    [activeFareKey]
  )
  const handleFareFromChange = React.useCallback(
    (index: number) => {
      if (activeFareKey) setFareFrom({ listKey: activeFareKey, index })
    },
    [activeFareKey]
  )
  const handleHolidayFareToggle = React.useCallback(
    (enabled: boolean) => {
      if (activeFareKey) setHolidayFareOverride({ listKey: activeFareKey, enabled })
    },
    [activeFareKey]
  )

  // Variant stop list for the current selection. ETA batches live in the
  // effect below so the list and the refresh loop stay independent.
  React.useEffect(() => {
    if (!currentVariant) return
    const variantSnapshot = currentVariant
    const variantRef: RouteVariantRef = {
      co: resolveAppCompany(variantSnapshot.co, variantSnapshot.route),
      route: variantSnapshot.route,
      bound: variantSnapshot.bound,
      serviceType: variantSnapshot.serviceType,
      gtfsId: String(variantSnapshot.gtfsId ?? '').trim(),
      jointVariantKey: String(variantSnapshot.jointVariantKey ?? '').trim(),
    }
    let cancelled = false
    const load = async () => {
      const co = normalizeOperator(variantSnapshot.co)
      const currentGtfsId = variantRef.gtfsId
      const allRouteStops = routeStopsAll.length > 0 ? routeStopsAll : await fetchKmbRouteStops()
      if (cancelled) return
      const currentJointKey = variantRef.jointVariantKey
      const variantOperators = new Set(
        (variantSnapshot.operators ?? [variantSnapshot.co]).map((op) => normalizeOperator(op))
      )
      const primaryFiltered = allRouteStops.filter(
        (rs) =>
          rs.route === variantSnapshot.route &&
          normalizeOperator(rs.co) === co &&
          String(rs.bound) === String(variantSnapshot.bound) &&
          String(rs.serviceType) === String(variantSnapshot.serviceType) &&
          (currentGtfsId ? String(rs.gtfsId ?? '').trim() === currentGtfsId : true)
      )
      // Joint detail keeps the primary stop order, then appends partner-only
      // physical stops (unpaired locations) so they stay reachable. Paired
      // stops share a jointGroupKey with a primary row and are not repeated.
      let filtered = primaryFiltered
      if (currentJointKey) {
        const primaryGroups = new Set(
          primaryFiltered.map((rs) => String(rs.jointGroupKey ?? '').trim()).filter(Boolean)
        )
        const extras = allRouteStops.filter(
          (rs) =>
            rs.route === variantSnapshot.route &&
            String(rs.jointVariantKey ?? '').trim() === currentJointKey &&
            variantOperators.has(normalizeOperator(rs.co)) &&
            normalizeOperator(rs.co) !== co &&
            !String(rs.jointGroupKey ?? '').trim() &&
            !primaryGroups.has(String(rs.jointGroupKey ?? '').trim())
        )
        // Rows with an empty jointGroupKey are unpaired by construction;
        // rows sharing a primary group are the same physical stop.
        const pairedExtras = allRouteStops.filter(
          (rs) =>
            rs.route === variantSnapshot.route &&
            String(rs.jointVariantKey ?? '').trim() === currentJointKey &&
            variantOperators.has(normalizeOperator(rs.co)) &&
            normalizeOperator(rs.co) !== co &&
            String(rs.jointGroupKey ?? '').trim() &&
            !primaryGroups.has(String(rs.jointGroupKey ?? '').trim())
        )
        filtered = [...primaryFiltered, ...extras, ...pairedExtras].sort((a, b) => a.seq - b.seq)
      } else {
        filtered = primaryFiltered.sort((a, b) => a.seq - b.seq)
      }
      setVariantStops(filtered)
      setStopsVariantKey(variantSnapshot.key)
      // Stale ETAs from the previous variant must not linger while the new
      // variant loads in batches below.
      setEtas({})
    }
    void load().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [currentVariant, routeStopsAll])

  // ETA batches for the current stop list, re-polled on the global refresh
  // setting. Mirrors the MTR/LRT route views: off (0) still loads once and
  // still reloads on tab-visible.
  React.useEffect(() => {
    if (!tabActive) return
    if (!currentVariant || variantStops.length === 0) return
    // The stop list resolves async after a variant switch. Skip the window
    // where it still holds the previous variant's stops so the new
    // variant never issues one wasted fetch against old stop ids.
    if (stopsVariantKey !== currentVariant.key) return
    const variantSnapshot = currentVariant
    const variantRef: RouteVariantRef = {
      co: resolveAppCompany(variantSnapshot.co, variantSnapshot.route),
      route: variantSnapshot.route,
      bound: variantSnapshot.bound,
      serviceType: variantSnapshot.serviceType,
      gtfsId: String(variantSnapshot.gtfsId ?? '').trim(),
      jointVariantKey: String(variantSnapshot.jointVariantKey ?? '').trim(),
    }
    // One stop id per physical stop; circular routes list some twice.
    const stopIds = Array.from(new Set(variantStops.map((rs) => rs.stopId)))
    if (stopIds.length === 0) return
    let cancelled = false
    const controller = new AbortController()
    let inFlight = false
    const load = async () => {
      if (cancelled || inFlight) return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      inFlight = true
      try {
        // Batches stream in: the first cards fill after the first batch
        // instead of waiting for the slowest of all stops.
        const batchSize = 5
        for (let i = 0; i < stopIds.length; i += batchSize) {
          if (cancelled || controller.signal.aborted) return
          const chunk = stopIds.slice(i, i + batchSize)
          try {
            const res = await fetchKmbStopEtas(chunk, {
              routeFilter: variantSnapshot.route,
              route: variantSnapshot.route,
              serviceType: variantSnapshot.serviceType,
              includeFares: false,
              preferredJointOperator: jointRouteInfoOperator,
              signal: controller.signal,
            })
            if (cancelled || controller.signal.aborted) return
            const filteredEtas: Record<string, KmbEtaEntryWithLeg[]> = {}
            for (const [stopId, entries] of Object.entries(res.byStopId)) {
              filteredEtas[stopId] = filterRouteStopEtas(entries ?? [], variantRef)
            }
            setEtas((prev) => ({ ...prev, ...filteredEtas }))
          } catch {
            if (cancelled || controller.signal.aborted) return
            // One failed batch must not starve the rest: its stops keep
            // empty ETAs and the next chunk still loads.
            continue
          }
        }
      } finally {
        inFlight = false
      }
    }
    void load().catch(() => {})

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load().catch(() => {})
    }
    document.addEventListener('visibilitychange', onVisibility)

    // Follow the global refresh setting instead of a hardcoded interval.
    // Off (0) still loads once and still reloads on tab-visible.
    const intervalMs = (autoRefreshSeconds ?? 30) * 1000
    if (intervalMs <= 0) {
      return () => {
        cancelled = true
        controller.abort()
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }
    const interval = window.setInterval(() => {
      void load().catch(() => {})
    }, intervalMs)

    return () => {
      cancelled = true
      controller.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [
    currentVariant,
    variantStops,
    stopsVariantKey,
    jointRouteInfoOperator,
    autoRefreshSeconds,
    tabActive,
  ])

  const routePath = React.useMemo(() => {
    return variantStops
      .map((rs) => {
        const stop = stopsById.get(rs.stopId)
        return stop ? { lat: stop.lat, lng: stop.lng } : null
      })
      .filter(Boolean) as Array<{ lat: number; lng: number }>
  }, [variantStops, stopsById])

  const geometryPoints = React.useMemo(
    () => (stopsVariantKey === currentVariant?.key ? routePath : []),
    [stopsVariantKey, currentVariant, routePath]
  )
  const routedGeometry = useKmbRouteGeometry(
    {
      variant: currentVariant,
      points: geometryPoints,
    },
    { stopsVariantKey }
  )
  const displayPath = routedGeometry ?? routePath

  const mapCenter = React.useMemo(() => {
    if (routePath.length) return routePath[Math.floor(routePath.length / 2)]
    return { lat: 22.3193, lng: 114.1694 }
  }, [routePath])

  const mapHidden = !isDesktop && sheetSnap === 'full'
  React.useEffect(() => {
    // The sheet covers the map completely at full snap, so syncing markers
    // and recentering the hidden WebGL canvas only wastes frames.
    if (mapHidden) return
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const apply = () =>
      setMapExpandedStop((prev) =>
        prev === expandedStop || (prev === null && expandedStop === null) ? prev : expandedStop
      )
    if (reduceMotion) {
      apply()
      return
    }
    const id = window.setTimeout(apply, 280)
    return () => window.clearTimeout(id)
  }, [expandedStop, mapHidden])

  const mapMarkers = React.useMemo(() => {
    const activeCardKey =
      mapExpandedStop && mapExpandedStop.variantKey === currentVariant?.key
        ? mapExpandedStop.cardKey
        : null
    return variantStops
      .map((rs) => {
        const stop = stopsById.get(rs.stopId)
        if (!stop) return null
        const cardKey = `${rs.stopId}:${rs.seq}`
        const fullName = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
        const parsed = parseKmbStopNameCached(fullName, {
          isKmb: isKmbStop(stop),
          lang,
        })
        const ctb = normalizeOperator(rs.co) === 'ctb' ? parseCtbStopNameCached(parsed.name) : null
        return {
          id: cardKey,
          lat: stop.lat,
          lng: stop.lng,
          title: pickCtbDisplayName(ctb?.name, parsed.name),
          selected: activeCardKey === cardKey,
        }
      })
      .filter(Boolean) as Array<{
      id: string
      lat: number
      lng: number
      title?: string
      selected?: boolean
    }>
  }, [variantStops, stopsById, lang, currentVariant, mapExpandedStop])

  const mapPolylines = React.useMemo(() => {
    if (!currentVariant) return []
    return [{ id: currentVariant.key, path: displayPath }]
  }, [currentVariant, displayPath])

  const focusPoint = React.useMemo(() => {
    if (!mapExpandedStop || mapExpandedStop.variantKey !== currentVariant?.key) return null
    const match = variantStops.find((rs) => `${rs.stopId}:${rs.seq}` === mapExpandedStop.cardKey)
    if (!match) return null
    const stop = stopsById.get(match.stopId)
    if (!stop) return null
    return { lat: stop.lat, lng: stop.lng, zoom: 15 }
  }, [mapExpandedStop, variantStops, stopsById, currentVariant])

  const scrollStopCardIntoView = React.useCallback((cardKey: string) => {
    if (typeof document === 'undefined') return
    requestAnimationFrame(() => {
      document
        .getElementById(`kmb-route-stop-${cardKey}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }, [])

  const handleToggleStop = React.useCallback(
    (cardKey: string) => {
      const variantKey = currentVariant?.key
      if (!variantKey) return
      setExpandedStop((prev) =>
        prev && prev.variantKey === variantKey && prev.cardKey === cardKey
          ? null
          : { variantKey, cardKey }
      )
    },
    [currentVariant]
  )

  const handleMapStopClick = React.useCallback(
    (id: string) => {
      const variantKey = currentVariant?.key
      if (!variantKey) return
      const directHit = variantStops.some((rs) => `${rs.stopId}:${rs.seq}` === id)
      const fallbackStop = directHit ? null : variantStops.find((rs) => rs.stopId === id)
      const match = directHit
        ? id
        : fallbackStop
          ? `${fallbackStop.stopId}:${fallbackStop.seq}`
          : null
      if (!match) return
      setExpandedStop((prev) =>
        prev && prev.variantKey === variantKey && prev.cardKey === match
          ? null
          : { variantKey, cardKey: match }
      )
      scrollStopCardIntoView(match)
    },
    [variantStops, scrollStopCardIntoView, currentVariant]
  )

  const expandedStopKey =
    expandedStop && expandedStop.variantKey === currentVariant?.key ? expandedStop.cardKey : null

  const onSaveRoute = () => {
    if (!currentVariant) return
    const gtfsId = String(currentVariant.gtfsId ?? '').trim()
    const region = String(currentVariant.region ?? '').trim()
    const item: FavoritesItem = {
      id: gtfsId
        ? `kmb:route:${currentVariant.co}:${currentVariant.route}:${currentVariant.bound}:${currentVariant.serviceType}:${gtfsId}`
        : `kmb:route:${currentVariant.co}:${currentVariant.route}:${currentVariant.bound}:${currentVariant.serviceType}`,
      mode: 'kmb',
      type: 'route',
      title: `${currentVariant.route} ${formatKmbRouteEndpointName(
        pickLang(currentVariant.destination, lang),
        { co: currentVariant.co, lang }
      )}`,
      route: currentVariant.route,
      co: currentVariant.co,
      bound: currentVariant.bound,
      serviceType: currentVariant.serviceType,
      gtfsId: gtfsId || undefined,
      region: region || undefined,
      operators: currentVariant.operators,
      routeGroupKey: currentVariant.routeGroupKey || undefined,
      origin: currentVariant.origin,
      destination: currentVariant.destination,
    }
    addFavorite(item)
  }

  const hasActiveFilters = query.trim() !== '' || operators.length > 0
  const isRouteSelected = selectedRouteKey !== null

  // Mobile is its own layout, not the desktop overlay restacked. Search
  // is a single card with no map: an empty-region map earns none of the
  // screen. Drilldown is a full-bleed column filling the viewport height:
  // compact header, map, then the stop list in its own scroll region.
  // Nothing else on the page scrolls.
  if (!isDesktop) {
    return (
      <div className="space-y-3">
        {!isRouteSelected ? (
          <div>
            <div className="m3-title-md mb-2 sm:mb-3">{t('common.routes')}</div>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="text-on-surface-variant absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('kmb.searchRouteNumberAndPlace')}
                  aria-label={t('kmb.searchBusRoutes')}
                  className="bg-surface-container h-12 rounded-full pr-10 pl-10"
                />
                {query.trim() !== '' && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label={t('kmb.clearSearch')}
                    className="text-on-surface-variant hover:text-on-surface ui-press absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
              <OperatorFilter
                operators={operatorOptions}
                total={searchIndex.length}
                value={operators}
                onChange={handleOperatorChange}
                lang={lang}
              />
            </div>
            <div className="mt-3">
              {loading && <ResultsSkeleton />}
              {error && (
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

              {!loading && !error && searchHits.length === 0 ? (
                <EmptyState
                  title={t('common.noResults')}
                  hint={
                    debouncedQuery.trim() !== ''
                      ? tWithParams('kmb.noRoutesMatch', { query: debouncedQuery.trim() })
                      : undefined
                  }
                  action={
                    hasActiveFilters ? (
                      <button
                        type="button"
                        onClick={handleClearFilters}
                        className="bg-primary text-on-primary m3-label-lg ui-press mt-2 inline-flex min-h-[44px] items-center rounded-full px-5 py-2 transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none"
                      >
                        {t('kmb.clearFilters')}
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                !loading &&
                !error && (
                  <div className="space-y-2 pb-1 sm:space-y-3">
                    <div className="text-on-surface-variant m3-label-md" role="status">
                      {tWithParams('kmb.routesFound', { count: searchHits.length })}
                    </div>
                    <div className="space-y-2 sm:space-y-3">
                      {visibleHits.map((hit, idx) => (
                        <div key={hit.entry.key} className="ui-cv-row">
                          <RouteResultCard
                            entry={hit.entry}
                            stopsById={stopsById}
                            lang={lang}
                            index={idx}
                            matchReason={hit.matchReason}
                            usageByStopName={usageByStopName}
                            onSelect={() =>
                              setSelectedRouteKey({
                                co: hit.entry.co,
                                route: hit.entry.route,
                                region: hit.entry.region,
                                operators: hit.entry.operators,
                                routeGroupKey: hit.entry.routeGroupKey,
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                    {hasMore && (
                      <div ref={sentinelRef}>
                        <button
                          type="button"
                          onClick={loadMore}
                          className="bg-surface-container-high text-on-surface-variant hover:text-on-surface m3-label-lg ui-press inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-5 py-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
                        >
                          {t('kmb.loadMore')}
                        </button>
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        ) : (
          // Full-bleed map with the route header and stops in a draggable
          // bottom sheet: peek leaves only the handle, full covers the map.
          <MapBottomSheet
            lang={lang}
            snap={sheetSnap}
            onSnapChange={setSheetSnap}
            contentId="kmb-route-sheet"
            className="-mx-4 -mt-4 -mb-[calc(6.5rem+env(safe-area-inset-bottom,0px)+1px)] h-[calc(100dvh-3.5rem-1px)] min-h-[480px] sm:-mx-6 sm:-mt-6 sm:-mb-[calc(7rem+env(safe-area-inset-bottom,0px)+1px)]"
            renderMap={(padding) => (
              <TransitMap
                lang={lang}
                center={mapCenter}
                markers={mapMarkers}
                polylines={mapPolylines}
                zoom={13}
                fitKey={currentVariant?.key ?? null}
                fitPadding={padding}
                focusPoint={focusPoint}
                onMarkerClick={handleMapStopClick}
                ariaLabel={t('common.mapInteractive')}
                className="h-full w-full rounded-none"
              />
            )}
          >
            <div className="bg-surface z-10 shrink-0 border-b border-[var(--outline-variant)]/15 px-2.5 pt-1.5 pb-1.5 sm:px-3 sm:pt-2 sm:pb-2">
              <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRouteKey(null)
                    setSelectedVariant(null)
                  }}
                  aria-label={t('common.back')}
                  title={t('common.back')}
                  className="bg-secondary-container text-on-secondary-container ui-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden />
                </button>
                <RouteBadge
                  route={selectedRouteKey.route}
                  company={currentVariant?.co ?? selectedRouteKey.co}
                  size="lg"
                />
                <JointOperatorPill
                  operators={currentVariant?.operators ?? selectedRouteKey.operators}
                />
                {currentVariant && (
                  <Marquee
                    title={`${pickLang(currentVariant.origin, lang)} ${routeDirectionArrow} ${pickLang(currentVariant.destination, lang)}`}
                    className="text-on-surface m3-title-md min-w-0 flex-1 font-medium"
                  >
                    {formatKmbRouteEndpointName(pickLang(currentVariant.origin, lang), {
                      co: currentVariant.co,
                      lang,
                    })}{' '}
                    {routeDirectionArrow}{' '}
                    {formatKmbRouteEndpointName(pickLang(currentVariant.destination, lang), {
                      co: currentVariant.co,
                      lang,
                    })}
                  </Marquee>
                )}
                <Dialog>
                  <DialogTrigger asChild>
                    <button
                      type="button"
                      aria-label={t('common.routeDetails')}
                      title={t('common.routeDetails')}
                      className="text-on-surface-variant hover:text-on-surface ui-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <Info className="h-5 w-5" aria-hidden />
                    </button>
                  </DialogTrigger>
                  <DialogContent className="bg-surface-container-low max-h-[85dvh] gap-0 overflow-y-auto rounded-3xl border-0 p-0">
                    <div className="space-y-4 p-5">
                      <DialogHeader className="text-left">
                        <DialogTitle className="text-on-surface m3-title-lg">
                          {t('common.routeDetails')}
                        </DialogTitle>
                      </DialogHeader>
                      {currentVariant && (
                        <RouteControlBar
                          lang={lang}
                          options={variantsForRoute}
                          currentKey={currentVariant.key}
                          onSelect={setSelectedVariant}
                          showOperator={showOperatorInVariants}
                          showVariantSelect={false}
                          variantKey={`${normalizeOperator(currentVariant.co)}|${currentVariant.route.toUpperCase()}|${currentVariant.bound}|${currentVariant.serviceType}`}
                          onSave={onSaveRoute}
                        />
                      )}
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              {currentVariant && (
                <RouteVariantSelect
                  lang={lang}
                  options={variantsForRoute}
                  currentKey={currentVariant.key}
                  onSelect={setSelectedVariant}
                  showOperator={showOperatorInVariants}
                  className="mt-1 w-full sm:mt-1.5"
                />
              )}
            </div>

            <div className="flex min-h-0 flex-1 flex-col px-2.5 pt-1.5 pb-2 sm:px-3 sm:pt-2 sm:pb-3">
              <div className="m3-title-md mb-1.5 flex shrink-0 flex-wrap items-center gap-2 px-0.5 sm:mb-2 sm:px-1">
                <Clock className="h-5 w-5 shrink-0" />
                {t('kmb.routeStops')}
                {showFareToggle ? (
                  <FareViewToggle
                    lang={lang}
                    mode={fareViewMode}
                    onChange={handleFareViewModeChange}
                  />
                ) : null}
                {holidayFareAvailable ? (
                  <HolidayFareToggle
                    lang={lang}
                    enabled={holidayMode}
                    onChange={handleHolidayFareToggle}
                  />
                ) : null}
                {variantStops.length > 0 && (
                  <span className="text-on-surface-variant m3-body-md ml-auto shrink-0">
                    {variantStops.length}
                  </span>
                )}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(5.5rem+env(safe-area-inset-bottom,0px)+var(--sheet-hidden,0px))]">
                {variantStops.length === 0 ? (
                  <ResultsSkeleton />
                ) : (
                  currentVariant && (
                    <KmbRouteStopList
                      listKey={currentVariant.key}
                      currentVariant={currentVariant}
                      variantStops={variantStops}
                      stopsById={stopsById}
                      etas={etas}
                      lang={lang}
                      onSelectStopGroup={onSelectStopGroup}
                      expandedKey={expandedStopKey}
                      onToggleStop={handleToggleStop}
                      fareTable={fareTable}
                      fareStopIndices={fareStopIndices}
                      fareViewMode={fareViewMode}
                      fareFromIndex={fareFromIndex}
                      onFareFromChange={handleFareFromChange}
                      holidayFareMode={holidayMode}
                    />
                  )
                )}
              </div>
            </div>
          </MapBottomSheet>
        )}
      </div>
    )
  }

  return (
    <div className="bg-surface-container-lowest relative overflow-hidden rounded-3xl border border-[var(--outline-variant)]/15 shadow-sm">
      <div className="relative h-[calc(100dvh-10rem)] max-h-[880px] min-h-[640px]">
        <TransitMap
          lang={lang}
          center={mapCenter}
          markers={isRouteSelected ? mapMarkers : []}
          polylines={isRouteSelected ? mapPolylines : []}
          zoom={isRouteSelected ? 13 : 11}
          fitKey={currentVariant?.key ?? null}
          fitPadding={DESKTOP_MAP_FIT_PADDING}
          focusPoint={focusPoint}
          onMarkerClick={handleMapStopClick}
          ariaLabel={t('common.mapInteractive')}
          className="h-full w-full rounded-none"
        />
      </div>

      <div
        data-testid="kmb-desktop-panel"
        className="absolute top-4 bottom-4 z-10 max-w-[calc(100%-2rem)]"
        style={DESKTOP_PANEL_STYLE}
      >
        <div className="card-m3 flex h-full flex-col overflow-hidden shadow-xl">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
            {!isRouteSelected ? (
              <>
                <div className="m3-title-md mb-3">{t('common.routes')}</div>
                <div className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search className="text-on-surface-variant absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t('kmb.searchRouteNumberAndPlace')}
                      aria-label={t('kmb.searchBusRoutes')}
                      className="bg-surface-container h-12 rounded-full pr-10 pl-10"
                    />
                    {query.trim() !== '' && (
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        aria-label={t('kmb.clearSearch')}
                        className="text-on-surface-variant hover:text-on-surface ui-press absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                  <OperatorFilter
                    operators={operatorOptions}
                    total={searchIndex.length}
                    value={operators}
                    onChange={handleOperatorChange}
                    lang={lang}
                  />
                </div>

                <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
                  {loading && <ResultsSkeleton />}
                  {error && (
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

                  {!loading && !error && searchHits.length === 0 ? (
                    <EmptyState
                      title={t('common.noResults')}
                      hint={
                        debouncedQuery.trim() !== ''
                          ? tWithParams('kmb.noRoutesMatch', { query: debouncedQuery.trim() })
                          : undefined
                      }
                      action={
                        hasActiveFilters ? (
                          <button
                            type="button"
                            onClick={handleClearFilters}
                            className="bg-primary text-on-primary m3-label-lg ui-press mt-2 inline-flex min-h-[44px] items-center rounded-full px-5 py-2 transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none"
                          >
                            {t('kmb.clearFilters')}
                          </button>
                        ) : undefined
                      }
                    />
                  ) : (
                    !loading &&
                    !error && (
                      <div className="space-y-3 pb-1">
                        <div className="text-on-surface-variant m3-label-md" role="status">
                          {tWithParams('kmb.routesFound', { count: searchHits.length })}
                        </div>
                        <div className="space-y-3">
                          {visibleHits.map((hit, idx) => (
                            <div key={hit.entry.key} className="ui-cv-row">
                              <RouteResultCard
                                entry={hit.entry}
                                stopsById={stopsById}
                                lang={lang}
                                index={idx}
                                matchReason={hit.matchReason}
                                usageByStopName={usageByStopName}
                                onSelect={() =>
                                  setSelectedRouteKey({
                                    co: hit.entry.co,
                                    route: hit.entry.route,
                                    region: hit.entry.region,
                                    operators: hit.entry.operators,
                                    routeGroupKey: hit.entry.routeGroupKey,
                                  })
                                }
                              />
                            </div>
                          ))}
                        </div>
                        {hasMore && (
                          <div ref={sentinelRef}>
                            <button
                              type="button"
                              onClick={loadMore}
                              className="bg-surface-container-high text-on-surface-variant hover:text-on-surface m3-label-lg ui-press inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-5 py-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
                            >
                              {t('kmb.loadMore')}
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              </>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <RouteDrilldown
                  lang={lang}
                  onBack={() => {
                    setSelectedRouteKey(null)
                    setSelectedVariant(null)
                  }}
                  title={
                    <span className="flex min-w-0 items-center gap-2">
                      <RouteBadge
                        route={selectedRouteKey.route}
                        company={currentVariant?.co ?? selectedRouteKey.co}
                        size="lg"
                      />
                      <JointOperatorPill
                        operators={currentVariant?.operators ?? selectedRouteKey.operators}
                      />
                      {currentVariant && (
                        <Marquee
                          title={`${pickLang(currentVariant.origin, lang)} ${routeDirectionArrow} ${pickLang(currentVariant.destination, lang)}`}
                          className="text-on-surface m3-title-md min-w-0 flex-1 font-medium"
                        >
                          {formatKmbRouteEndpointName(pickLang(currentVariant.origin, lang), {
                            co: currentVariant.co,
                            lang,
                          })}{' '}
                          {routeDirectionArrow}{' '}
                          {formatKmbRouteEndpointName(pickLang(currentVariant.destination, lang), {
                            co: currentVariant.co,
                            lang,
                          })}
                        </Marquee>
                      )}
                    </span>
                  }
                >
                  {currentVariant && (
                    <RouteControlBar
                      lang={lang}
                      options={variantsForRoute}
                      currentKey={currentVariant.key}
                      onSelect={setSelectedVariant}
                      showOperator={showOperatorInVariants}
                      variantKey={`${normalizeOperator(currentVariant.co)}|${currentVariant.route.toUpperCase()}|${currentVariant.bound}|${currentVariant.serviceType}`}
                      onSave={onSaveRoute}
                    />
                  )}
                </RouteDrilldown>

                <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div className="m3-title-md mb-3 flex flex-wrap items-center gap-2">
                    <Clock className="h-5 w-5 shrink-0" />
                    {t('kmb.routeStops')}
                    {showFareToggle ? (
                      <FareViewToggle
                        lang={lang}
                        mode={fareViewMode}
                        onChange={handleFareViewModeChange}
                      />
                    ) : null}
                    {holidayFareAvailable ? (
                      <HolidayFareToggle
                        lang={lang}
                        enabled={holidayMode}
                        onChange={handleHolidayFareToggle}
                      />
                    ) : null}
                    {variantStops.length > 0 && (
                      <span className="text-on-surface-variant m3-body-md ml-auto shrink-0">
                        {variantStops.length}
                      </span>
                    )}
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto pb-1">
                    {variantStops.length === 0 ? (
                      <ResultsSkeleton />
                    ) : (
                      currentVariant && (
                        <KmbRouteStopList
                          listKey={currentVariant.key}
                          currentVariant={currentVariant}
                          variantStops={variantStops}
                          stopsById={stopsById}
                          etas={etas}
                          lang={lang}
                          onSelectStopGroup={onSelectStopGroup}
                          expandedKey={expandedStopKey}
                          onToggleStop={handleToggleStop}
                          fareTable={fareTable}
                          fareStopIndices={fareStopIndices}
                          fareViewMode={fareViewMode}
                          fareFromIndex={fareFromIndex}
                          onFareFromChange={handleFareFromChange}
                          holidayFareMode={holidayMode}
                        />
                      )
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
