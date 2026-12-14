/**
 * Day-key helpers shared by scripts/fetch-headway.mjs and its tests.
 *
 * Snapshot day keys follow the calendar.txt weekday bitmask individually
 * (monday..sunday); `holiday` mirrors `sunday` at emission time because
 * holiday service runs to Sunday timings.
 */

export const DAY_TYPES = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
  'holiday',
]

export const WEEKDAY_DAYS = DAY_TYPES.slice(0, 5)

/** Expand a calendar.txt weekday bitmask into per-day snapshot keys. */
export function classifyDays(cal) {
  return DAY_TYPES.slice(0, 7).filter((day) => cal[day])
}

/** Copy a table entry so two day keys never alias the same array. */
function copyEntry(value) {
  if (!Array.isArray(value)) return value
  return value.map((item) => (Array.isArray(item) ? [...item] : item))
}

/**
 * Expand a legacy folded `weekday` table to the five per-day keys, copying
 * arrays so a later in-place merge on one day cannot mutate the others.
 */
export function expandFoldedWeekdays(table) {
  if (!table || table.weekday === undefined) return table
  const out = { ...table }
  for (const day of WEEKDAY_DAYS) {
    if (out[day] === undefined) out[day] = copyEntry(table.weekday)
  }
  return out
}

/**
 * Give a day table a `holiday` entry copied from `sunday`, so the app folds
 * holidays into the Sunday band instead of showing a duplicate tab.
 */
export function copySundayToHoliday(table) {
  if (table && table.holiday === undefined && table.sunday !== undefined) {
    table.holiday = copyEntry(table.sunday)
  }
  return table
}
