'use client'

import { CalendarDays, Clock, MapPin, Ticket } from 'lucide-react'
import * as React from 'react'

import { RouteBadge } from '@/components/eta/route-badge'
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
  getDayType,
  activeHeadwayIndex,
  resolveVariantKey,
  scheduleForStop,
} from '@/lib/eta/headway/lookup'
import type { LegacyDayType, SpecialDayDepartures, VariantSchedule } from '@/lib/eta/headway/types'
import { useHeadwayIndex } from '@/lib/eta/headway/use-headway-schedule'
import { useTranslations } from '@/lib/eta/i18n'
import { getOperatorColor } from '@/lib/eta/operator-colors'
import { fareForIndices, resolveFareVariantForStop } from '@/lib/eta/fares/lookup'
import { useFareIndex } from '@/lib/eta/fares/use-fare-index'
import { formatFareHkd, minsToDisplay } from '@/lib/eta/format'
import { simplifyHeadwayWindows, TIMETABLE_DETAIL_DEFAULT } from '@/lib/eta/timetable-detail'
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
 * The row covering the current time gets a highlighted background and a
 * "Now" chip when `isToday` is set and the windows come from today's own
 * day-type table (not the weekday fallback). Pure presentational piece so
 * the dialog shell stays thin and testable.
 */
export function TimetableTable({
  schedule,
  dayType,
  lang,
  isToday = false,
  now,
  stopId = null,
  detail,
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
}) {
  const { t, tWithParams } = useTranslations(lang)
  const tick = useTickingNow(60_000)
  const storedDetail = useAppStore((s) => s.timetableDetail)
  const resolved = scheduleForStop(schedule, stopId, dayType)
  const windows = resolved.windows ?? []
  const merged = simplifyHeadwayWindows(windows, detail ?? storedDetail ?? TIMETABLE_DETAIL_DEFAULT)
  const departures = resolved.departures ?? []
  const specials = resolved.specials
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
          <ul className="divide-outline-variant/15 divide-y">
            {merged.map((window, idx) => {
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
                    '-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 transition-colors',
                    active ? 'bg-primary-container text-on-primary-container' : 'text-on-surface'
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

export function FullTimetable({
  baseKey,
  lang,
  stopId = null,
}: {
  baseKey: string
  lang: UiLanguage
  /** App stop id for per-stop resolution; omit for the variant-level table. */
  stopId?: string | null
}) {
  const index = useHeadwayIndex()
  const { t, tWithParams } = useTranslations(lang)
  const [tab, setTab] = React.useState<TimetableBand['id'] | null>(null)

  const schedule = React.useMemo(() => {
    if (!index) return null
    const resolved = resolveVariantKey(index.variants, baseKey)
    if (!resolved) return null
    return index.variants[resolved] ?? null
  }, [index, baseKey])

  const bands = React.useMemo(
    () => (schedule ? buildTimetableBands(schedule, stopId) : []),
    [schedule, stopId]
  )

  if (!index || !schedule) {
    if (index && !schedule) {
      return <div className="text-on-surface-variant m3-body-md">{t('kmb.scheduleNoData')}</div>
    }
    return <div className="bg-surface-container-high ui-shimmer h-24 rounded-xl" aria-hidden />
  }

  if (bands.length === 0) {
    return <div className="text-on-surface-variant m3-body-md">{t('kmb.scheduleNoData')}</div>
  }
  // The dialog is rendered on demand; resolving today's band from the current date is intentional.
  // oxlint-disable-next-line react/purity
  const today = getDayType(new Date(), index.holidays)
  const active =
    bands.find((band) => band.id === tab) ??
    bands.find((band) => band.days.includes(today)) ??
    bands[0]!

  return (
    <div className="min-w-0 space-y-3">
      <div
        className="bg-surface-container-high flex max-w-full gap-1 overflow-x-auto rounded-full p-1"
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
              'ui-press inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors focus-visible:ring-2 focus-visible:outline-none',
              active.id === band.id
                ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            )}
          >
            <span className="m3-label-lg">
              <BandLabel band={band} lang={lang} />
            </span>
            {band.days.includes(today) ? (
              <span className="bg-primary-container text-on-primary-container m3-label-sm rounded-full px-1.5 py-px">
                {t('kmb.scheduleToday')}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <TimetableTable
        schedule={schedule}
        dayType={active.representative}
        lang={lang}
        isToday={active.days.includes(today)}
        stopId={stopId}
      />
      <div className="text-on-surface-variant m3-label-sm">
        {tWithParams('kmb.scheduleDataDate', { date: index.updated })}
      </div>
    </div>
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
            <FullTimetable baseKey={baseKey} lang={lang} stopId={stopId} />
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
