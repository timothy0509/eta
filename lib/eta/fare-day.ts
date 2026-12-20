import { isKmbFamily } from '@/lib/eta/companies'

export type EntryFareSource = {
  route?: string
  fares?: unknown
  faresHoliday?: unknown
  stops?: unknown
  bound?: unknown
}

export type FareDayOptions = {
  /** Date used to pick weekday vs holiday fares. Defaults to now. */
  date?: Date
  /** Holiday dates as YYYY-MM-DD or YYYYMMDD. */
  holidays?: readonly string[]
  /** Explicit override when the caller already resolved the day type. */
  isHoliday?: boolean
  /** Route entries used to align holiday arrays with a variant's stop list. */
  entries?: Iterable<EntryFareSource> | ReadonlyMap<string, EntryFareSource>
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : `${value}`
}

/**
 * NLB charges Sunday/public-holiday fares on Sundays and listed holidays.
 * Holiday lists appear as YYYY-MM-DD in the TD snapshot and YYYYMMDD in the
 * hk-bus-eta database, so both forms match.
 */
export function isHolidayFareDay(date: Date, holidays: readonly string[] = []): boolean {
  if (date.getDay() === 0) return true
  const iso = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  const compact = iso.replaceAll('-', '')
  return holidays.some((holiday) => holiday === iso || holiday === compact)
}

/** Read an array or per-company fare map from hk-bus-eta. */
export function extractFareArray(source: unknown, co: string): string[] | undefined {
  if (Array.isArray(source)) return source as string[]
  if (!source || typeof source !== 'object') return undefined
  const table = source as Record<string, string[] | undefined>
  const lower = co.toLowerCase()
  return table[co] ?? table[lower] ?? (isKmbFamily(co) ? table.kmb : undefined)
}

function stopsForEntry(entry: EntryFareSource, co: string): string[] | undefined {
  if (!entry.stops || typeof entry.stops !== 'object') return undefined
  const table = entry.stops as Record<string, string[] | undefined>
  return table[co] ?? table[co.toLowerCase()]
}

/**
 * Some upstream holiday arrays cover the full route while a short-working
 * variant carries a shorter stop list. When lengths disagree, align the
 * holiday values by stop id against the longest sibling variant with a
 * matching holiday array instead of indexing by sequence.
 */
function alignHolidayFares(
  entry: EntryFareSource,
  co: string,
  holidayRaw: string[],
  entries: Iterable<EntryFareSource>
): string[] {
  const stops = stopsForEntry(entry, co)
  if (!stops || holidayRaw.length === stops.length - 1 || holidayRaw.length === stops.length) {
    return holidayRaw
  }
  const route = String(entry.route ?? '').toUpperCase()
  let best: { stops: string[]; holiday: string[] } | null = null
  for (const candidate of entries) {
    if (candidate === entry) continue
    if (String(candidate.route ?? '').toUpperCase() !== route) continue
    const candidateStops = stopsForEntry(candidate, co)
    if (!candidateStops || candidateStops.length <= (best?.stops.length ?? 0)) continue
    // Bound labels disagree between service types upstream (e.g. NLB 11
    // labels the same direction O and I), so require the candidate to
    // contain every stop in this variant instead of comparing bound.
    const candidateStopSet = new Set(candidateStops)
    if (!stops.every((stop) => candidateStopSet.has(stop))) continue
    const candidateHoliday = extractFareArray(candidate.faresHoliday, co)
    if (!candidateHoliday || candidateHoliday.length !== candidateStops.length - 1) continue
    best = { stops: candidateStops, holiday: candidateHoliday }
  }
  if (!best) return holidayRaw
  const indexByStop = new Map(best.stops.map((stop, index) => [stop, index]))
  const aligned: string[] = []
  for (const stop of stops) {
    const index = indexByStop.get(stop)
    if (index === undefined) return holidayRaw
    aligned.push(best.holiday[index] ?? '')
  }
  return aligned
}

/**
 * Fare array for one entry on the current day. Weekday entries return
 * `fares`; holiday days use `faresHoliday` when hk-bus-eta supplies one.
 */
export function resolveEntryFareArray(
  entry: EntryFareSource,
  co: string,
  options?: FareDayOptions
): string[] | undefined {
  const weekday = extractFareArray(entry.fares, co)
  const isHoliday =
    options?.isHoliday ?? isHolidayFareDay(options?.date ?? new Date(), options?.holidays ?? [])
  if (!isHoliday) return weekday
  const holidayRaw = extractFareArray(entry.faresHoliday, co)
  if (!holidayRaw || holidayRaw.length === 0) return weekday
  if (!options?.entries) return holidayRaw
  const entries =
    options.entries instanceof Map
      ? Array.from(options.entries.values())
      : Array.from(options.entries as Iterable<EntryFareSource>)
  return alignHolidayFares(entry, co, holidayRaw, entries)
}
