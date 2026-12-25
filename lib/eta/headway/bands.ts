import { scheduleForStop } from '@/lib/eta/headway/lookup'
import type { DayType, VariantSchedule } from '@/lib/eta/headway/types'

/** Calendar days in display order, with holidays after Sunday. */
export const ALL_DAYS: DayType[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
  'holiday',
]

export const WEEKDAYS: DayType[] = ALL_DAYS.slice(0, 5)

export const DAY_LABEL_KEYS: Record<DayType, string> = {
  monday: 'kmb.scheduleMonday',
  tuesday: 'kmb.scheduleTuesday',
  wednesday: 'kmb.scheduleWednesday',
  thursday: 'kmb.scheduleThursday',
  friday: 'kmb.scheduleFriday',
  saturday: 'kmb.scheduleSaturday',
  sunday: 'kmb.scheduleSunday',
  holiday: 'kmb.scheduleHoliday',
}

/** Short day keys for the end of a range: 星期一至四, not 星期一至星期四. */
export const DAY_RANGE_END_KEYS: Record<DayType, string> = {
  monday: 'kmb.scheduleMondayShort',
  tuesday: 'kmb.scheduleTuesdayShort',
  wednesday: 'kmb.scheduleWednesdayShort',
  thursday: 'kmb.scheduleThursdayShort',
  friday: 'kmb.scheduleFridayShort',
  saturday: 'kmb.scheduleSaturdayShort',
  sunday: 'kmb.scheduleSundayShort',
  holiday: 'kmb.scheduleHoliday',
}

/**
 * One timetable shown as a tab. Days in a band resolve to the same schedule,
 * so `representative` can answer any lookup for the whole band.
 */
export interface TimetableBand {
  /** Stable tab key: the first day in the band. */
  id: DayType
  days: DayType[]
  representative: DayType
}

/**
 * Fingerprint of the schedule a rider actually sees for one day. Days belong
 * to the same band only when every table the UI reads matches across the
 * main schedule and any separately rendered special schedules.
 */
function fingerprint(
  schedule: VariantSchedule,
  stopId: string | null,
  day: DayType,
  extras: VariantSchedule[]
): string | null {
  const resolved = scheduleForStop(schedule, stopId, day)
  const hasData =
    (resolved.windows?.length ?? 0) > 0 ||
    (resolved.departures?.length ?? 0) > 0 ||
    (resolved.specials?.length ?? 0) > 0 ||
    (resolved.departureGroups?.length ?? 0) > 0 ||
    resolved.span !== undefined
  const mainPart = hasData
    ? JSON.stringify([
        resolved.span ?? null,
        resolved.windows ?? [],
        resolved.departures ?? [],
        resolved.specials ?? [],
        resolved.departureGroups ?? [],
      ])
    : null
  if (extras.length === 0) return mainPart

  const extraParts = extras.map((extra) => {
    const extraResolved = scheduleForStop(extra, stopId, day)
    const extraHasData =
      (extraResolved.windows?.length ?? 0) > 0 ||
      (extraResolved.departures?.length ?? 0) > 0 ||
      (extraResolved.specials?.length ?? 0) > 0 ||
      (extraResolved.departureGroups?.length ?? 0) > 0 ||
      extraResolved.span !== undefined
    if (!extraHasData) return null
    return JSON.stringify([
      extraResolved.span ?? null,
      extraResolved.windows ?? [],
      extraResolved.departures ?? [],
      extraResolved.specials ?? [],
      extraResolved.departureGroups ?? [],
    ])
  })
  if (mainPart === null && extraParts.every((part) => part === null)) return null
  return JSON.stringify([mainPart, ...extraParts])
}

/**
 * Group days by their resolved timetable. Bands follow calendar order, and
 * days with no service are left out entirely instead of becoming empty tabs.
 * Pass extraSchedules (specials shown alongside the main table) so a day
 * whose special availability differs gets its own tab.
 */
export function buildTimetableBands(
  schedule: VariantSchedule,
  stopId?: string | null,
  extraSchedules: VariantSchedule[] = []
): TimetableBand[] {
  const groups = new Map<string, TimetableBand>()
  for (const day of ALL_DAYS) {
    const key = fingerprint(schedule, stopId ?? null, day, extraSchedules)
    if (key === null) continue
    const existing = groups.get(key)
    if (existing) {
      existing.days.push(day)
    } else {
      groups.set(key, { id: day, days: [day], representative: day })
    }
  }
  return [...groups.values()]
}

/**
 * i18n key for bands with a conventional name. Mixed or partial weeks fall
 * back to a joined list of day names in the UI.
 */
export function bandLabelKey(band: TimetableBand): string | null {
  const days = new Set(band.days)
  // "Every day" must cover holidays too: a Mon-Sun band with its own holiday
  // timetable falls through to the joined day list instead.
  if (ALL_DAYS.every((day) => days.has(day))) return 'kmb.scheduleEveryDay'
  if (band.days.length === WEEKDAYS.length && WEEKDAYS.every((day) => days.has(day))) {
    return 'kmb.scheduleWeekday'
  }
  if (band.days.length === 2 && days.has('sunday') && days.has('holiday')) {
    return 'kmb.scheduleSundayHoliday'
  }
  if (
    days.has('saturday') &&
    days.has('sunday') &&
    band.days.every((day) => day === 'saturday' || day === 'sunday' || day === 'holiday')
  ) {
    return 'kmb.scheduleWeekend'
  }
  if (band.days.length === 1) return DAY_LABEL_KEYS[band.days[0]!]
  return null
}

/** A piece of a band's day label: one translated key or an inclusive range. */
export type BandLabelPart =
  { kind: 'key'; key: string } | { kind: 'range'; startKey: string; endKey: string }

/**
 * Split a band's days into consecutive calendar runs for compact labels.
 * Runs of three or more days become an inclusive range ("Mondays to
 * Thursdays"); shorter runs list each day. Holidays are never folded into a
 * range, so "Fridays to holidays" cannot happen.
 */
export function bandLabelParts(band: TimetableBand): BandLabelPart[] {
  const order = new Map(ALL_DAYS.map((day, index) => [day, index]))
  const days = [...band.days].sort((a, b) => order.get(a)! - order.get(b)!)
  const parts: BandLabelPart[] = []
  let runStart = 0
  const flush = (end: number) => {
    const run = days.slice(runStart, end)
    if (run.length >= 3) {
      parts.push({
        kind: 'range',
        startKey: DAY_LABEL_KEYS[run[0]!],
        endKey: DAY_RANGE_END_KEYS[run[run.length - 1]!],
      })
    } else {
      for (const day of run) parts.push({ kind: 'key', key: DAY_LABEL_KEYS[day] })
    }
    runStart = end
  }
  for (let i = 1; i <= days.length; i++) {
    const prev = days[i - 1]!
    const next = days[i]
    const continues =
      next !== undefined &&
      prev !== 'holiday' &&
      next !== 'holiday' &&
      order.get(next)! - order.get(prev)! === 1
    if (!continues) flush(i)
  }
  return parts
}
