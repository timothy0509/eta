'use client'

import { ArrowLeftRight, CalendarDays, ChevronDown, Clock, MapPin, Ticket } from 'lucide-react'
import * as React from 'react'

import { RouteBadge } from '@/components/eta/route-badge'
import { useFlipExpandPanel } from '@/components/eta/expand-flip'
import { StopFareTable } from '@/components/eta/stop-fare-table'
import { Marquee } from '@/components/ui/marquee'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { bandLabelKey, bandLabelParts, buildTimetableBands } from '@/lib/eta/headway/bands'
import type { TimetableBand } from '@/lib/eta/headway/bands'
import {
  buildRouteDirectionTimetable,
  buildTimetableVariantInfos,
  parseTimetableKey,
  sameTimetableEndpoints,
  specialHasDataForDay,
  timetableVariantKey,
  type SpecialTimetableEntry,
  type TimetableVariantInfo,
} from '@/lib/eta/headway/route-timetable'
import { getDayType, activeHeadwayIndex, scheduleForStop } from '@/lib/eta/headway/lookup'
import type { LegacyDayType, SpecialDayDepartures, VariantSchedule } from '@/lib/eta/headway/types'
import { useHeadwayIndex } from '@/lib/eta/headway/use-headway-schedule'
import { useTranslations } from '@/lib/eta/i18n'
import { fetchKmbRouteStops, fetchKmbRoutes, fetchKmbStops } from '@/lib/eta/client'
import { getOperatorColor, normalizeOperator } from '@/lib/eta/operator-colors'
import { usePaneStore } from '@/lib/eta/pane-store'
import { mapRouteListCached } from '@/lib/eta/route-search-cache'
import { fareForIndices, resolveFareVariantForStop } from '@/lib/eta/fares/lookup'
import { useFareIndex } from '@/lib/eta/fares/use-fare-index'
import { formatFareHkd, minsToDisplay } from '@/lib/eta/format'
import { formatKmbRouteEndpointName } from '@/lib/eta/kmb-stop-name'
import { pickLang } from '@/lib/eta/pick-lang'
import {
  formatRouteVariantStopNote,
  getRouteVariantStopNotesCached,
} from '@/lib/eta/route-variant-note'
import {
  interleaveServiceGaps,
  simplifyHeadwayWindows,
  TIMETABLE_DETAIL_DEFAULT,
} from '@/lib/eta/timetable-detail'
import { useAppStore } from '@/lib/store'
import type { UiLanguage } from '@/lib/eta/types'
import { useTickingNow } from '@/lib/eta/use-ticking-now'
import { cn } from '@/lib/utils'

export type RouteDetailsDialogProps = {
  trigger: React.ReactNode
  /** Base variant key without leg suffix: co|route|dir|service_type. */
  baseKey: string
  route: string
  co: string
  origin: string | null
  destination: string | null
  operatorName: string
  stopName: string | null
  /** App stop id for per-stop timetable resolution; omit for route-level. */
  stopId?: string | null
  platform: string | null
  stopCode: string | null
  fareLabel: string | null
  lang: UiLanguage
  /** Route variant metadata for direction and special timetable labels. */
  variants?: TimetableVariantInfo[]
}

/** "HHMM" span endpoint to HH:MM display. Falls back to the raw string. */
export function spanHhmmToDisplay(hhmm: string): string {
  const normalized = hhmm.trim()
  if (/^\d{3,4}$/.test(normalized)) {
    const padded = normalized.padStart(4, '0')
    return `${padded.slice(0, 2)}:${padded.slice(2, 4)}`
  }
  return normalized
}

/** Name of a timetable band: a conventional label or compact day runs. */
export function BandLabel({ band, lang }: { band: TimetableBand; lang: UiLanguage }) {
  const { t, tWithParams } = useTranslations(lang)
  const key = bandLabelKey(band)
  if (key) return <>{t(key)}</>
  return (
    <>
      {bandLabelParts(band).map((part, index) => (
        <React.Fragment key={`${part.kind}-${index}`}>
          {index > 0 ? t('kmb.scheduleDaySeparator') : null}
          {part.kind === 'range'
            ? tWithParams('kmb.scheduleDayRange', {
                start: t(part.startKey),
                end: t(part.endKey),
              })
            : t(part.key)}
        </React.Fragment>
      ))}
    </>
  )
}

/**
 * Day timetable table: first/last summary plus one row per headway window.
 * Gaps between frequency windows render as divider lines, and embedded
 * specials can be hidden when the caller places them in their own collapsible
 * section. The row covering the current time gets a highlighted background
 * and a "Now" chip when `isToday` is set and the windows come from today's own
 * day-type table (not the weekday fallback).
 */
export function TimetableTable({
  schedule,
  dayType,
  lang,
  isToday = false,
  now,
  stopId = null,
  detail,
  showSpecials = true,
}: {
  schedule: VariantSchedule
  dayType: LegacyDayType
  lang: UiLanguage
  isToday?: boolean
  /** Test override for the live clock; omit in normal use. */
  now?: Date
  /** App stop id for per-stop resolution; omit for the variant-level table. */
  stopId?: string | null
  /** Detail override for tests; defaults to the persisted setting. */
  detail?: number
  /** Render embedded specials inline (legacy cards); false when shown separately. */
  showSpecials?: boolean
}) {
  const { t, tWithParams } = useTranslations(lang)
  const tick = useTickingNow(60_000)
  const storedDetail = useAppStore((s) => s.timetableDetail)
  const resolved = scheduleForStop(schedule, stopId, dayType)
  const windows = resolved.windows ?? []
  const merged = simplifyHeadwayWindows(windows, detail ?? storedDetail ?? TIMETABLE_DETAIL_DEFAULT)
  const displayRows = interleaveServiceGaps(merged)
  const departures = resolved.departures ?? []
  const specials = showSpecials ? resolved.specials : null
  const departureGroups = resolved.departureGroups
  const span = resolved.span
  // Only highlight when the day resolves its own frequency table. Days with
  // no table resolve to null windows and never claim the current time; a
  // legacy folded weekday table does highlight, correctly, since it
  // describes the same service on every weekday.
  const hasExactTable = resolved.windows !== null
  const nowDate = now ?? new Date(tick)
  const activeIdx =
    isToday && hasExactTable
      ? activeHeadwayIndex(
          merged.map((w) => [w.startMin, w.endMin] as const),
          nowDate.getHours() * 60 + nowDate.getMinutes()
        )
      : null

  if (windows.length === 0 && departures.length === 0 && !specials && !departureGroups && !span) {
    return <div className="text-on-surface-variant m3-body-md">{t('kmb.scheduleNoData')}</div>
  }

  return (
    <div className="min-w-0 space-y-2">
      {span ? (
        <div className="bg-surface-container-high flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl px-3 py-2">
          <span className="text-on-surface-variant m3-label-md flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {t('kmb.scheduleFirstBus')}
          </span>
          <span className="text-on-surface font-tabular m3-body-md font-semibold">
            {spanHhmmToDisplay(span[0])}
          </span>
          <span className="text-on-surface-variant m3-label-md flex items-center gap-1.5">
            {t('kmb.scheduleLastBus')}
          </span>
          <span className="text-on-surface font-tabular m3-body-md font-semibold">
            {spanHhmmToDisplay(span[1])}
          </span>
        </div>
      ) : null}
      {merged.length > 0 ? (
        <div className="space-y-1.5">
          <div className="text-on-surface-variant m3-label-md">{t('kmb.scheduleFrequency')}</div>
          <ul className="space-y-0.5">
            {displayRows.map((row) => {
              if (row.kind === 'gap') {
                return (
                  <li
                    key={`gap:${row.startMin}-${row.endMin}`}
                    role="separator"
                    aria-orientation="horizontal"
                    className="-mx-1 py-2"
                  >
                    <span
                      aria-hidden
                      className="border-outline-variant/55 block w-full border-t border-dashed"
                    />
                  </li>
                )
              }
              const window = row.window
              const idx = row.index
              const active = idx === activeIdx
              const label =
                window.minHeadway === window.maxHeadway
                  ? tWithParams('kmb.scheduleEveryRow', { n: window.minHeadway })
                  : tWithParams('kmb.scheduleEveryRangeRow', {
                      min: window.minHeadway,
                      max: window.maxHeadway,
                    })
              return (
                <li
                  key={`${window.startMin}-${window.endMin}-${window.minHeadway}-${window.maxHeadway}:${idx}`}
                  aria-current={active ? 'time' : undefined}
                  className={cn(
                    'flex items-center justify-between gap-3 py-1.5',
                    active
                      ? 'bg-primary-container text-on-primary-container -mx-2 rounded-lg px-2 transition-colors'
                      : 'text-on-surface'
                  )}
                >
                  <span className="m3-body-md font-tabular shrink-0 font-medium tabular-nums">
                    {minsToDisplay(window.startMin)}–{minsToDisplay(window.endMin)}
                  </span>
                  {active ? (
                    <span className="m3-label-sm flex min-w-0 items-center justify-end gap-2 text-right font-medium">
                      {label}
                      <span className="bg-on-primary-container text-primary-container m3-label-sm rounded-full px-1.5 py-px font-semibold">
                        {t('kmb.scheduleNow')}
                      </span>
                    </span>
                  ) : (
                    <span className="m3-body-md text-on-surface-variant min-w-0 text-right">
                      {label}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ) : departureGroups ? (
        <div className="flex flex-col gap-1.5" role="list" aria-label={t('kmb.scheduleSpecial')}>
          {departureGroups.map((group, groupIdx) => (
            <div key={`${group.origin}:${groupIdx}`} className="space-y-1">
              {group.origin ? (
                <div className="text-on-surface m3-label-md font-medium">{group.origin}</div>
              ) : null}
              <div className="flex flex-wrap gap-1.5" role="list">
                {group.departures.map((depMin, idx) => (
                  <span
                    key={`${depMin}:${idx}`}
                    role="listitem"
                    className="bg-surface-container-high text-on-surface font-tabular m3-body-md rounded-lg px-2.5 py-1 font-medium tabular-nums"
                  >
                    {minsToDisplay(depMin)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : departures.length > 0 ? (
        <DepartureChips departures={departures} lang={lang} />
      ) : null}
      {specials ? (
        <div className="space-y-1.5 pt-1">
          <div className="text-on-surface-variant m3-label-md">{t('kmb.scheduleSpecial')}</div>
          {specials.map((group, groupIdx) => (
            <div key={`${group.origin}:${groupIdx}`} className="space-y-1">
              {group.origin ? (
                <div className="text-on-surface m3-label-md font-medium">{group.origin}</div>
              ) : null}
              <div
                className="flex flex-wrap gap-1.5"
                role="list"
                aria-label={group.origin || t('kmb.scheduleSpecial')}
              >
                {group.departures.map((depMin, idx) => (
                  <span
                    key={`${depMin}:${idx}`}
                    role="listitem"
                    className="bg-surface-container-high text-on-surface font-tabular m3-body-md rounded-lg px-2.5 py-1 font-medium tabular-nums"
                  >
                    {minsToDisplay(depMin)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {dayType === 'holiday' ? (
        <div className="text-on-surface-variant m3-label-md">{t('kmb.scheduleHolidayNote')}</div>
      ) : null}
    </div>
  )
}

/** Max time chips per special group on compact cards; the rest fold into +N. */
const CARD_SPECIAL_CHIP_LIMIT = 6

/** Max chips on compact no-ETA cards before folding the rest into +N. */
export const CARD_CHIP_LIMIT = 12

/**
 * Plain fixed-departure chips with an optional cap. List rows cap the
 * array (nlb routes carry 200+ departures); the full timetable leaves it
 * uncapped.
 */
export function DepartureChips({
  departures,
  lang,
  cap,
}: {
  departures: number[]
  lang: UiLanguage
  cap?: number
}) {
  const { t } = useTranslations(lang)
  const capped = typeof cap === 'number' ? cap : departures.length
  const visible = departures.slice(0, capped)
  const overflow = departures.length - visible.length
  return (
    <div className="flex flex-wrap gap-1.5" role="list" aria-label={t('kmb.scheduleTitle')}>
      {visible.map((depMin, idx) => (
        <span
          key={`${depMin}:${idx}`}
          role="listitem"
          className="bg-surface-container-high text-on-surface font-tabular m3-body-md rounded-lg px-2.5 py-1 font-medium tabular-nums"
        >
          {minsToDisplay(depMin)}
        </span>
      ))}
      {overflow > 0 ? (
        <span
          role="listitem"
          className="bg-surface-container-high text-on-surface-variant font-tabular m3-body-md rounded-lg px-2.5 py-1 font-medium tabular-nums"
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  )
}

/**
 * Compact special-departures line for no-ETA cards: origin label plus time
 * chips per group, capped with a +N overflow chip. Route-level info, so it
 * renders wherever the card renders regardless of the current stop.
 */
export function SpecialDeparturesLine({
  special,
  lang,
}: {
  special: SpecialDayDepartures[]
  lang: UiLanguage
}) {
  const { t } = useTranslations(lang)
  if (special.length === 0) return null
  return (
    <div className="space-y-1.5">
      <div className="text-on-surface-variant m3-label-md">{t('kmb.scheduleSpecial')}</div>
      {special.map((group, groupIdx) => {
        const visible = group.departures.slice(0, CARD_SPECIAL_CHIP_LIMIT)
        const overflow = group.departures.length - visible.length
        return (
          <div key={`${group.origin}:${groupIdx}`} className="space-y-1">
            {group.origin ? (
              <div className="text-on-surface m3-label-md font-medium">{group.origin}</div>
            ) : null}
            <div className="flex flex-wrap gap-1.5" role="list">
              {visible.map((depMin, idx) => (
                <span
                  key={`${depMin}:${idx}`}
                  role="listitem"
                  className="bg-surface-container-high text-on-surface font-tabular m3-body-md rounded-lg px-2.5 py-1 font-medium tabular-nums"
                >
                  {minsToDisplay(depMin)}
                </span>
              ))}
              {overflow > 0 ? (
                <span
                  role="listitem"
                  className="bg-surface-container-high text-on-surface-variant font-tabular m3-body-md rounded-lg px-2.5 py-1 font-medium tabular-nums"
                >
                  +{overflow}
                </span>
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function displayEndpoint(
  name: { en: string; tc: string; sc: string } | undefined,
  co: string | undefined,
  lang: UiLanguage
): string {
  if (!name) return ''
  const raw = pickLang(name, lang).trim()
  return raw ? formatKmbRouteEndpointName(raw, { co: co ?? 'kmb', lang }) : ''
}

function specialTimetableTitle(
  entry: SpecialTimetableEntry,
  mainInfo: TimetableVariantInfo | null,
  fallbackCo: string,
  lang: UiLanguage,
  t: (key: string) => string,
  tWithParams: (key: string, params: Record<string, string | number>) => string
): { title: string; subtitle: string | null } {
  if (entry.kind === 'variant') {
    const info = entry.info
    if (info) {
      const co = info.co ?? fallbackCo
      const origin = displayEndpoint(info.origin, co, lang)
      const destination = displayEndpoint(info.destination, co, lang)
      const note = formatRouteVariantStopNote(info.stopNote, lang, tWithParams)
      const routeLine = origin && destination ? `${origin} → ${destination}` : null
      if (note && mainInfo && sameTimetableEndpoints(mainInfo, info) && routeLine) {
        return { title: routeLine, subtitle: note }
      }
      if (routeLine) return { title: routeLine, subtitle: null }
      if (origin) {
        return {
          title: tWithParams('kmb.scheduleExtraDeparturesFrom', { origin }),
          subtitle: null,
        }
      }
    }
    return {
      title: tWithParams('kmb.scheduleSpecialService', { serviceType: entry.serviceType }),
      subtitle: null,
    }
  }
  const co = mainInfo?.co ?? fallbackCo
  const origin = displayEndpoint({ en: entry.origin, tc: entry.origin, sc: entry.origin }, co, lang)
  const destination = displayEndpoint(mainInfo?.destination, co, lang)
  if (origin && destination) {
    return {
      title: tWithParams('kmb.scheduleExtraDeparturesFromTo', { origin, destination }),
      subtitle: null,
    }
  }
  if (origin) {
    return {
      title: tWithParams('kmb.scheduleExtraDeparturesFrom', { origin }),
      subtitle: null,
    }
  }
  return { title: t('kmb.scheduleSpecial'), subtitle: null }
}

const SpecialTimetableCard = React.memo(function SpecialTimetableCard({
  entry,
  mainInfo,
  fallbackCo,
  dayType,
  lang,
  isToday,
  stopId,
}: {
  entry: SpecialTimetableEntry
  mainInfo: TimetableVariantInfo | null
  fallbackCo: string
  dayType: LegacyDayType
  lang: UiLanguage
  isToday: boolean
  stopId: string | null
}) {
  const { t, tWithParams } = useTranslations(lang)
  const heading = specialTimetableTitle(entry, mainInfo, fallbackCo, lang, t, tWithParams)
  return (
    <section className="py-3">
      <div className="mb-2.5 flex items-center gap-2">
        <span aria-hidden className="bg-primary h-1.5 w-1.5 shrink-0 rounded-full" />
        <div className="min-w-0">
          <h3 className="text-on-surface m3-label-lg font-semibold break-words">{heading.title}</h3>
          {heading.subtitle ? (
            <p className="text-on-surface-variant m3-label-md mt-0.5">{heading.subtitle}</p>
          ) : null}
        </div>
      </div>
      <TimetableTable
        schedule={entry.schedule}
        dayType={dayType}
        lang={lang}
        isToday={isToday}
        stopId={stopId}
        showSpecials={false}
      />
    </section>
  )
})

/**
 * Collapsible special timetables. Keeping the open state here means toggling
 * the section only re-renders this subtree; the main timetable and memoized
 * cards stay untouched. The panel animates by clipping and translating the
 * already-laid-out card instead of animating grid-template-rows, which would
 * force the browser to lay out every timetable card on each frame.
 */
function SpecialTimetablesSection({
  entries,
  mainInfo,
  fallbackCo,
  dayType,
  lang,
  isToday,
  stopId,
}: {
  entries: SpecialTimetableEntry[]
  mainInfo: TimetableVariantInfo | null
  fallbackCo: string
  dayType: LegacyDayType
  lang: UiLanguage
  isToday: boolean
  stopId: string | null
}) {
  const { t } = useTranslations(lang)
  const [open, setOpen] = React.useState(false)
  const toggleId = React.useId()
  const panelId = React.useId()
  const { surfaceRef, panelRef, innerRef } = useFlipExpandPanel<HTMLDivElement>(open)

  return (
    <div
      ref={surfaceRef}
      className="bg-surface-container border-outline-variant/20 overflow-hidden rounded-2xl border"
    >
      <button
        id={toggleId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((value) => !value)
        }}
        className="group text-on-surface hover:bg-surface-container-high/65 ui-press focus-visible:ring-primary/40 flex min-h-[54px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-200 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-4"
      >
        <span className="m3-label-lg min-w-0 flex-1 font-semibold">
          {t('kmb.scheduleSpecialTimetables')}
        </span>
        <span className="bg-surface-container-high text-on-surface-variant border-outline-variant/25 m3-label-sm inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border px-1.5 font-semibold tabular-nums">
          {entries.length}
        </span>
        <span className="bg-surface-container-high text-on-surface-variant flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-sm">
          <ChevronDown className={cn('ui-chevron h-4 w-4', open && 'rotate-180')} aria-hidden />
        </span>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        role="region"
        aria-labelledby={toggleId}
        aria-hidden={!open}
        inert={!open}
        className={cn(
          'ui-expand-panel ui-expand-flip grid motion-reduce:transition-none',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            ref={innerRef}
            className={cn(
              'ui-expand-inner px-3.5 pb-1 sm:px-4',
              open ? 'translate-y-0' : '-translate-y-1.5'
            )}
          >
            <div className="divide-outline-variant/15 divide-y border-t border-[var(--outline-variant)]/15">
              {entries.map((entry) => (
                <SpecialTimetableCard
                  key={entry.key}
                  entry={entry}
                  mainInfo={mainInfo}
                  fallbackCo={fallbackCo}
                  dayType={dayType}
                  lang={lang}
                  isToday={isToday}
                  stopId={stopId}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function FullTimetable({
  baseKey,
  lang,
  stopId = null,
  variants,
  currentKey,
}: {
  baseKey: string
  lang: UiLanguage
  /** App stop id for per-stop resolution; omit for the variant-level table. */
  stopId?: string | null
  /** Route metadata for direction labels and special-timetable headings. */
  variants?: TimetableVariantInfo[]
  /** Currently selected variant key, used to prefer its route metadata. */
  currentKey?: string
}) {
  const index = useHeadwayIndex()
  const { t, tWithParams } = useTranslations(lang)
  const parsedKey = React.useMemo(() => parseTimetableKey(baseKey), [baseKey])
  const initialBound = parsedKey?.bound ?? ''
  const [bound, setBound] = React.useState(initialBound)
  const [tab, setTab] = React.useState<TimetableBand['id'] | null>(null)

  const directions = React.useMemo(() => {
    if (!index || !parsedKey) return null
    const current = buildRouteDirectionTimetable(index, baseKey, parsedKey.bound, {
      variants,
      currentKey,
      stopId,
    })
    if (!current) return null
    const otherBound = parsedKey.bound === 'O' ? 'I' : parsedKey.bound === 'I' ? 'O' : null
    const other = otherBound
      ? buildRouteDirectionTimetable(index, baseKey, otherBound, {
          variants,
          currentKey,
          stopId,
        })
      : null
    return { current, other, otherBound }
  }, [index, parsedKey, baseKey, variants, currentKey, stopId])

  const activeDirection = React.useMemo(() => {
    if (!directions) return null
    if (bound === directions.current.bound) return directions.current
    if (directions.other && bound === directions.other.bound) return directions.other
    return directions.current
  }, [directions, bound])

  const bands = React.useMemo(() => {
    if (!activeDirection?.main) return []
    return buildTimetableBands(
      activeDirection.main,
      stopId,
      activeDirection.specials.map((entry) => entry.schedule)
    )
  }, [activeDirection, stopId])

  if (!index || !directions || !activeDirection) {
    return <div className="bg-surface-container-high ui-shimmer h-24 rounded-xl" aria-hidden />
  }

  if (!activeDirection.available || !activeDirection.main || bands.length === 0) {
    return <div className="text-on-surface-variant m3-body-md">{t('kmb.scheduleNoData')}</div>
  }

  // The dialog is rendered on demand; resolving today's band from the current date is intentional.
  // oxlint-disable-next-line react/purity
  const today = getDayType(new Date(), index.holidays)
  const active =
    bands.find((band) => band.id === tab) ??
    bands.find((band) => band.days.includes(today)) ??
    bands[0]!
  // When today falls inside the selected band, show today's own day type so
  // specials that run only on a subset of the band's days are accurate.
  const displayDay = active.days.includes(today) ? today : active.representative
  const isToday = active.days.includes(today)
  const visibleSpecials = activeDirection.specials.filter((entry) =>
    specialHasDataForDay(entry, displayDay, stopId)
  )

  const hasOppositeDirection = Boolean(directions.otherBound && directions.other)
  const alternateDirection =
    activeDirection.bound === directions.current.bound ? directions.other : directions.current
  const alternateBound = alternateDirection?.bound ?? null
  const canSwitch = Boolean(
    alternateDirection?.available &&
    alternateDirection.main &&
    alternateBound &&
    alternateBound !== activeDirection.bound
  )
  const directionName = (value: string) =>
    value === 'I' ? t('common.inbound') : value === 'O' ? t('common.outbound') : value
  const currentDirectionLabel = directionName(activeDirection.bound)
  const alternateDirectionLabel = alternateBound ? directionName(alternateBound) : ''
  const activeDestination = displayEndpoint(
    activeDirection.mainInfo?.destination,
    activeDirection.mainInfo?.co ?? activeDirection.co,
    lang
  )
  const directionActionLabel = canSwitch
    ? tWithParams('kmb.scheduleSwitchDirection', { direction: alternateDirectionLabel })
    : t('kmb.scheduleDirectionUnavailable')

  return (
    <div data-expand-frame className="min-w-0 space-y-3">
      {hasOppositeDirection ? (
        <button
          type="button"
          disabled={!canSwitch}
          aria-label={directionActionLabel}
          title={directionActionLabel}
          onClick={(e) => {
            e.stopPropagation()
            if (!canSwitch || !alternateBound) return
            setBound(alternateBound)
            setTab(null)
          }}
          className={cn(
            'ui-press inline-flex min-h-[44px] w-full min-w-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-left transition-[background-color,opacity] duration-200 focus-visible:ring-2 focus-visible:outline-none',
            canSwitch
              ? 'bg-primary-container text-on-primary-container focus-visible:ring-primary/40 shadow-sm hover:opacity-95'
              : 'bg-surface-container-high text-on-surface border-outline-variant/20 cursor-default border'
          )}
        >
          <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden />
          <span className="m3-label-lg shrink-0 font-semibold">{currentDirectionLabel}</span>
          {activeDestination ? (
            <span className="m3-label-md min-w-0 truncate font-normal">· {activeDestination}</span>
          ) : null}
        </button>
      ) : null}
      <div
        className="bg-surface-container-high flex max-w-full flex-wrap gap-1 rounded-2xl p-1"
        role="group"
        aria-label={t('kmb.scheduleFullTitle')}
      >
        {bands.map((band) => (
          <button
            key={band.id}
            type="button"
            aria-pressed={active.id === band.id}
            onClick={(e) => {
              e.stopPropagation()
              setTab(band.id)
            }}
            className={cn(
              'ui-press m3-label-lg inline-flex min-h-[44px] max-w-full min-w-0 flex-auto items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-center transition-colors focus-visible:ring-2 focus-visible:outline-none',
              active.id === band.id
                ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            )}
          >
            <span className="min-w-0">
              <BandLabel band={band} lang={lang} />
            </span>
            {band.days.includes(today) ? (
              <span className="bg-primary-container text-on-primary-container m3-label-sm shrink-0 rounded-full px-1.5 py-px whitespace-nowrap">
                {t('kmb.scheduleToday')}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <TimetableTable
        schedule={activeDirection.main}
        dayType={displayDay}
        lang={lang}
        isToday={isToday}
        stopId={stopId}
        showSpecials={false}
      />
      {visibleSpecials.length > 0 ? (
        <SpecialTimetablesSection
          key={activeDirection.bound}
          entries={visibleSpecials}
          mainInfo={activeDirection.mainInfo}
          fallbackCo={activeDirection.co}
          dayType={displayDay}
          lang={lang}
          isToday={isToday}
          stopId={stopId}
        />
      ) : null}
      <div className="text-on-surface-variant m3-label-sm">
        {tWithParams('kmb.scheduleDataDate', { date: index.updated })}
      </div>
    </div>
  )
}

function useResolvedRouteTimetableVariants({
  baseKey,
  route,
  co,
  lang,
  initial,
}: {
  baseKey: string
  route: string
  co: string
  lang: UiLanguage
  initial?: TimetableVariantInfo[]
}): TimetableVariantInfo[] {
  const [loaded, setLoaded] = React.useState<{
    key: string
    variants: TimetableVariantInfo[]
  } | null>(null)
  const requestKey = `${baseKey}|${co}|${route}|${lang}`

  React.useEffect(() => {
    let cancelled = false
    const load = async () => {
      const pane = usePaneStore.getState()
      const [routeList, routeStops, stops] = await Promise.all([
        fetchKmbRoutes(),
        pane.kmbRouteStops.length > 0 ? Promise.resolve(pane.kmbRouteStops) : fetchKmbRouteStops(),
        pane.kmbStops.length > 0 ? Promise.resolve(pane.kmbStops) : fetchKmbStops(),
      ])
      if (cancelled) return
      const normalizedCo = normalizeOperator(co)
      const routeUpper = route.trim().toUpperCase()
      const matched = mapRouteListCached(routeList).filter(
        (info) =>
          normalizeOperator(String(info.co ?? 'kmb')) === normalizedCo &&
          String(info.route ?? '')
            .trim()
            .toUpperCase() === routeUpper
      )
      if (matched.length === 0) return
      const records: Record<string, (typeof matched)[number]> = {}
      const noteVariants = []
      for (const info of matched) {
        const key = timetableVariantKey(info)
        if (!key) continue
        records[key] = info
        noteVariants.push({
          key,
          co: normalizeOperator(info.co),
          route: info.route,
          bound: info.bound,
          serviceType: info.serviceType,
          gtfsId: info.gtfsId,
          operators: info.operators,
          origin: info.origin,
        })
      }
      const stopsById = new Map(stops.map((stop) => [stop.stopId, stop]))
      const stopNotes = getRouteVariantStopNotesCached({
        variants: noteVariants,
        routeStops,
        stopsById,
        lang,
      })
      const next = buildTimetableVariantInfos(baseKey, records, stopNotes)
      if (!cancelled && next.length > 0) setLoaded({ key: requestKey, variants: next })
    }
    void load().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [baseKey, co, route, lang, requestKey])

  return loaded?.key === requestKey ? loaded.variants : (initial ?? [])
}

/**
 * Loads the full route-family metadata (both bounds, all service types and
 * stop-difference notes) when the details dialog opens. Stop-search rows only
 * have route info for the ETA rows at that stop, so opposite-bound labels and
 * same-endpoint special descriptions need this refinement for that entry
 * point.
 */
function RouteDetailsFullTimetable({
  baseKey,
  route,
  co,
  lang,
  stopId,
  variants,
}: {
  baseKey: string
  route: string
  co: string
  lang: UiLanguage
  stopId: string | null
  variants?: TimetableVariantInfo[]
}) {
  const resolved = useResolvedRouteTimetableVariants({
    baseKey,
    route,
    co,
    lang,
    initial: variants,
  })
  return (
    <FullTimetable
      baseKey={baseKey}
      lang={lang}
      stopId={stopId}
      variants={resolved}
      currentKey={baseKey}
    />
  )
}

/** Fare card value: both weekday and holiday fares on applicable routes. */
export function RouteFareSummary({
  baseKey,
  stopId,
  fareLabel,
  lang,
}: {
  baseKey: string
  stopId: string | null
  fareLabel: string | null
  lang: UiLanguage
}) {
  const { t } = useTranslations(lang)
  const fareIndex = useFareIndex()
  const farePair = React.useMemo(() => {
    if (!fareIndex || !stopId) return null
    const variant = resolveFareVariantForStop(fareIndex, baseKey, stopId)
    if (!variant?.holidayFares) return null
    const from = variant.stops.indexOf(stopId)
    const to = variant.stops.length - 1
    if (from < 0 || from >= to) return null
    const weekday = fareForIndices(variant, from, to)
    const holiday = fareForIndices({ stops: variant.stops, fares: variant.holidayFares }, from, to)
    if (weekday === null || holiday === null || weekday === holiday) return null
    return { weekday: formatFareHkd(weekday), holiday: formatFareHkd(holiday) }
  }, [fareIndex, baseKey, stopId])
  if (farePair) {
    return (
      <div className="text-on-surface m3-body-md flex flex-wrap items-baseline gap-x-3 gap-y-0.5 font-medium">
        <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-on-surface-variant">{t('kmb.fareWeekday')}</span>
          <span className="font-tabular">{farePair.weekday}</span>
        </span>
        <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-on-surface-variant">{t('kmb.fareHoliday')}</span>
          <span className="font-tabular">{farePair.holiday}</span>
        </span>
      </div>
    )
  }
  return (
    <div className="text-on-surface font-tabular m3-body-md font-medium">{fareLabel ?? '—'}</div>
  )
}

/**
 * Route details dialog: header with badge plus destination, stop and fare
 * cards, next departures, and the full day-by-day timetable from the
 * prebuilt headway index.
 */
export function RouteDetailsDialog({
  trigger,
  baseKey,
  route,
  co,
  origin,
  destination,
  operatorName,
  stopName,
  stopId = null,
  platform,
  stopCode,
  fareLabel,
  lang,
  variants,
}: RouteDetailsDialogProps) {
  const { t } = useTranslations(lang)
  const operatorColor = getOperatorColor(co)
  const stopCodeLabel = [platform, stopCode].filter(Boolean).join(' · ') || null
  const routeLine =
    origin && destination ? `${origin} → ${destination}` : (destination ?? origin ?? '')
  const screenReaderTitle = destination ? `${route} → ${destination}` : route

  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="bg-surface-container-low max-h-[85dvh] gap-0 overflow-x-hidden overflow-y-auto rounded-3xl border-0 p-0 sm:max-w-xl">
        <div
          className="h-1.5 w-full shrink-0"
          style={{ backgroundColor: operatorColor }}
          aria-hidden
        />
        <div className="min-w-0 space-y-5 p-5 sm:p-6">
          <DialogHeader className="min-w-0 text-left">
            <div className="flex flex-wrap items-center gap-2 pr-8">
              <RouteBadge route={route} company={co} size="lg" />
              <span className="bg-surface-container-high text-on-surface-variant m3-label-md rounded-full px-2.5 py-1">
                {operatorName}
              </span>
            </div>
            <DialogTitle className="sr-only">{screenReaderTitle}</DialogTitle>
            <DialogDescription className="text-on-surface m3-title-md min-w-0 font-medium">
              <Marquee title={routeLine || undefined}>{routeLine || t('common.route')}</Marquee>
            </DialogDescription>
          </DialogHeader>

          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="bg-surface-container-high flex items-start gap-2.5 rounded-2xl px-3.5 py-3">
              <MapPin className="text-on-surface-variant mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="text-on-surface-variant m3-label-md">{t('common.stop')}</div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-on-surface m3-body-md min-w-0 flex-1 font-medium break-words">
                    {stopName ?? t('common.unknown')}
                  </div>
                  {stopCodeLabel ? (
                    <div className="text-on-surface-variant m3-label-md shrink-0 font-mono">
                      {stopCodeLabel}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="bg-surface-container-high flex items-start gap-2.5 rounded-2xl px-3.5 py-3">
              <Ticket className="text-on-surface-variant mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0">
                <div className="text-on-surface-variant m3-label-md">{t('common.fare')}</div>
                <RouteFareSummary
                  baseKey={baseKey}
                  stopId={stopId}
                  fareLabel={fareLabel}
                  lang={lang}
                />
              </div>
            </div>
          </div>

          {stopId ? <StopFareTable variantKey={baseKey} stopId={stopId} lang={lang} /> : null}

          <section aria-label={t('kmb.scheduleFullTitle')} className="min-w-0">
            <div className="text-on-surface-variant m3-label-md mb-2 flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden />
              {t('kmb.scheduleFullTitle')}
            </div>
            <RouteDetailsFullTimetable
              baseKey={baseKey}
              route={route}
              co={co}
              lang={lang}
              stopId={stopId}
              variants={variants}
            />
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
