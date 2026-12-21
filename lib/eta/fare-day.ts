import { isKmbFamily } from '@/lib/eta/companies'

export type EntryFareSource = {
  route?: string
  serviceType?: string | number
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
 * Positions of `stops` inside `candidateStops` in route order. Repeated stops
 * consume successive occurrences, so circular routes keep their legs and a
 * reversed direction never matches.
 */
function matchInOrderPositions(stops: string[], candidateStops: string[]): number[] | null {
  const positions: number[] = []
  let cursor = 0
  for (const stop of stops) {
    let found = -1
    for (let i = cursor; i < candidateStops.length; i += 1) {
      if (candidateStops[i] === stop) {
        found = i
        break
      }
    }
    if (found === -1) return null
    positions.push(found)
    cursor = found + 1
  }
  return positions
}

/**
 * Some upstream holiday arrays cover the full route while a short-working
 * variant carries a shorter stop list. When the holiday array is not owned by
 * this variant, align its values by stop id against a longer sibling variant
 * whose stop order contains this variant as an in-order subsequence.
 */
function alignHolidayFares(
  entry: EntryFareSource,
  co: string,
  holidayRaw: string[],
  entries: Iterable<EntryFareSource>
): string[] {
  const stops = stopsForEntry(entry, co)
  if (!stops) return holidayRaw
  // Variant-owned holiday tables mirror this entry's weekday stop-to-terminus
  // array length. Anything else (notably a full-route array whose length
  // happens to equal this variant's stop count) needs stop-id alignment.
  const weekday = extractFareArray(entry.fares, co)
  const ownLength = weekday?.length ?? stops.length - 1
  if (ownLength > 0 && holidayRaw.length === ownLength) return holidayRaw

  const route = String(entry.route ?? '').toUpperCase()
  const serviceType = String(entry.serviceType ?? '')
  let best: {
    stops: string[]
    holiday: string[]
    positions: number[]
    sameService: boolean
  } | null = null
  for (const candidate of entries) {
    if (candidate === entry) continue
    if (String(candidate.route ?? '').toUpperCase() !== route) continue
    const candidateStops = stopsForEntry(candidate, co)
    if (!candidateStops || candidateStops.length <= stops.length) continue
    const candidateHoliday = extractFareArray(candidate.faresHoliday, co)
    if (!candidateHoliday || candidateHoliday.length !== candidateStops.length - 1) continue
    const positions = matchInOrderPositions(stops, candidateStops)
    if (!positions) continue
    const sameService = String(candidate.serviceType ?? '') === serviceType
    if (
      !best ||
      (sameService && !best.sameService) ||
      (sameService === best.sameService && candidateStops.length > best.stops.length)
    ) {
      best = { stops: candidateStops, holiday: candidateHoliday, positions, sameService }
    }
  }
  if (!best) return holidayRaw
  return best.positions.map((index) => best.holiday[index] ?? '')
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
  let raw = holidayRaw
  if (options?.entries) {
    const entries =
      options.entries instanceof Map
        ? Array.from(options.entries.values())
        : Array.from(options.entries as Iterable<EntryFareSource>)
    raw = alignHolidayFares(entry, co, holidayRaw, entries)
  }
  if (!weekday) return raw
  // Upstream uses 0.0 for missing holiday entries (e.g. NLB 37) and repeats
  // weekday values on routes without a holiday difference. Fall back per stop
  // when the holiday value is unusable and keep the weekday table otherwise.
  let differs = false
  const holiday = raw.map((value, index) => {
    const holidayValue = Number(value)
    const weekdayValue = weekday[index]
    if (String(value ?? '').trim() !== '' && Number.isFinite(holidayValue) && holidayValue > 0) {
      if (weekdayValue === undefined || Number(weekdayValue) !== holidayValue) differs = true
      return value
    }
    return weekdayValue ?? ''
  })
  return differs ? holiday : weekday
}
