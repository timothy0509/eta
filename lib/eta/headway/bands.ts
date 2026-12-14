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
 * Fingerprint of the schedule a rider actually sees for one day. Two days
 * belong to the same band only when every table the UI reads matches.
 */
function fingerprint(
  schedule: VariantSchedule,
  stopId: string | null,
  day: DayType
): string | null {
  const resolved = scheduleForStop(schedule, stopId, day)
  const hasData =
    (resolved.windows?.length ?? 0) > 0 ||
    (resolved.departures?.length ?? 0) > 0 ||
    (resolved.specials?.length ?? 0) > 0 ||
    (resolved.departureGroups?.length ?? 0) > 0 ||
    resolved.span !== undefined
  if (!hasData) return null
  return JSON.stringify([
    resolved.span ?? null,
    resolved.windows ?? [],
    resolved.departures ?? [],
    resolved.specials ?? [],
    resolved.departureGroups ?? [],
  ])
}

/**
 * Group days by their resolved timetable. Bands follow calendar order, and
 * days with no service are left out entirely instead of becoming empty tabs.
 */
export function buildTimetableBands(
  schedule: VariantSchedule,
  stopId?: string | null
): TimetableBand[] {
  const groups = new Map<string, TimetableBand>()
  for (const day of ALL_DAYS) {
    const key = fingerprint(schedule, stopId ?? null, day)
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
