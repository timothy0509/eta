import type {
  DayType,
  HeadwayIndex,
  HeadwayWindow,
  LegacyDayType,
  ScheduledFallback,
  SpanRange,
  SpecialDayDepartures,
  VariantSchedule,
} from '@/lib/eta/headway/types'

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

/** Local YYYY-MM-DD for a Date. */
export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/**
 * Classify a date into a per-calendar-day type. A match on the local
 * YYYY-MM-DD in the holiday list wins; otherwise the calendar day maps to
 * itself (Monday -> monday, ..., Saturday -> saturday, Sunday -> sunday).
 * Frequency bands group days with identical timetables on top of this.
 */
export function getDayType(date: Date, holidays: string[]): DayType {
  if (holidays.includes(toLocalDateKey(date))) return 'holiday'
  const day = date.getDay()
  if (day === 6) return 'saturday'
  if (day === 0) return 'sunday'
  if (day === 1) return 'monday'
  if (day === 2) return 'tuesday'
  if (day === 3) return 'wednesday'
  if (day === 4) return 'thursday'
  return 'friday'
}

function splitBaseKey(baseKey: string): { prefix: string; serviceType: string } | null {
  const parts = baseKey.split('|')
  // 4-part family keys (co|route|bound|serviceType) plus 5-part scoped keys
  // with a gtfsId region segment (co|route|bound|serviceType|gtfsId). The
  // headway index is keyed by family, so scoped keys resolve to their
  // family before lookup.
  if (parts.length === 5) {
    const [co, route, bound, serviceType] = parts
    if (!co || !route || !bound || !serviceType) return null
    return { prefix: `${co}|${route}|${bound}`, serviceType }
  }
  if (parts.length !== 4) return null
  const [co, route, bound, serviceType] = parts
  if (!co || !route || !bound || !serviceType) return null
  return { prefix: `${co}|${route}|${bound}`, serviceType }
}

/**
 * Resolve a variant key against the index. Exact hit first, else the
 * family key (scoped keys strip their gtfsId segment), else retry with
 * serviceType "1". Returns the resolved key, or null when none exists.
 */
export function resolveVariantKey(
  variants: Record<string, VariantSchedule>,
  baseKey: string
): string | null {
  if (variants[baseKey]) return baseKey
  const split = splitBaseKey(baseKey)
  if (!split) return null
  const familyKey = `${split.prefix}|${split.serviceType}`
  if (familyKey !== baseKey && variants[familyKey]) return familyKey
  if (split.serviceType === '1') return null
  const fallback = `${split.prefix}|1`
  return variants[fallback] ? fallback : null
}

/** Weekday keys that may read a legacy folded `weekday` table. */
const LEGACY_WEEKDAYS = new Set<LegacyDayType>([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
])

/**
 * Exact day lookup, with one compatibility exception: snapshots made before
 * per-day data folded Monday to Friday into a single `weekday` table. Read
 * that table for those days only when the day's own key is absent. Other
 * days never borrow a table, so Saturday cannot show weekday buses.
 */
function pickDayTable<T>(
  table: Partial<Record<LegacyDayType, T>> | undefined,
  day: LegacyDayType
): T | null {
  if (!table) return null
  const exact = table[day]
  if (exact !== undefined) return exact
  if (LEGACY_WEEKDAYS.has(day)) {
    const folded = table.weekday
    return folded !== undefined ? folded : null
  }
  return null
}

function hhmmToDisplay(hhmm: string): string | null {
  const normalized = hhmm.trim()
  const len = normalized.length
  if (len !== 3 && len !== 4) return null
  for (let i = 0; i < len; i += 1) {
    const code = normalized.charCodeAt(i)
    if (code < 48 || code > 57) return null
  }
  const padded = len === 3 ? `0${normalized}` : normalized
  const hh = (padded.charCodeAt(0) - 48) * 10 + (padded.charCodeAt(1) - 48)
  const mm = (padded.charCodeAt(2) - 48) * 10 + (padded.charCodeAt(3) - 48)
  if (hh > 23 || mm > 59) return null
  return `${padded.slice(0, 2)}:${padded.slice(2, 4)}`
}

function spanToDisplay(span: SpanRange | null | undefined): {
  first: string | null
  last: string | null
} {
  if (!span) return { first: null, last: null }
  return { first: hhmmToDisplay(span[0]), last: hhmmToDisplay(span[1]) }
}

/**
 * Half-open [start, end) match. Overnight spans (end < start) are treated as
 * end += 1440, i.e. they match mins >= start (late evening) or mins < end
 * (early morning).
 */
function windowMatches(mins: number, startMin: number, endMin: number): boolean {
  if (endMin < startMin) return mins >= startMin || mins < endMin
  return mins >= startMin && mins < endMin
}

/** Index of the window matching mins (half-open [start, end), overnight wrap), or null. */
export function activeHeadwayIndex(
  windows: Array<readonly [startMin: number, endMin: number, headwayMin?: number]>,
  mins: number
): number | null {
  for (let i = 0; i < windows.length; i += 1) {
    const window = windows[i]
    if (!window) continue
    const [startMin, endMin] = window
    if (windowMatches(mins, startMin, endMin)) return i
  }
  return null
}

function findActiveHeadway(windows: HeadwayWindow[], mins: number): number | null {
  const idx = activeHeadwayIndex(windows, mins)
  if (idx === null) return null
  const window = windows[idx]
  return window ? window[2] : null
}

function distinctHeadwayRange(windows: HeadwayWindow[]): [number, number] | null {
  let min: number | null = null
  let max: number | null = null
  for (const w of windows) {
    const v = w[2]
    if (min === null || v < min) min = v
    if (max === null || v > max) max = v
  }
  if (min === null || max === null || min === max) return null
  return [min, max]
}

/**
 * Resolve special departures for an exact day type. No weekday fallback:
 * fixed trips only run on their own days, so Saturday must not borrow
 * weekday-only times.
 * Pass servingSrc to keep only entries from those TD route ids (per-stop
 * filtering); omit for the variant-level list.
 */
export function specialsForDay(
  schedule: VariantSchedule,
  dayType: LegacyDayType,
  servingSrc?: Set<string> | null
): SpecialDayDepartures[] | null {
  if (!schedule.special || schedule.special.length === 0) return null
  const out: SpecialDayDepartures[] = []
  for (const entry of schedule.special) {
    if (servingSrc && !servingSrc.has(entry.src)) continue
    const list = pickDayTable(entry.departures, dayType)
    if (!list || list.length === 0) continue
    out.push({ origin: entry.origin, departures: [...list] })
  }
  return out.length > 0 ? out : null
}

/**
 * Per-src departure groups for an exact day type, with origin labels.
 * Pass serving rids to keep only those patterns (per-stop filtering);
 * omit for every pattern in the variant. Returns null when nothing runs
 * that day. Covers both windowless per-src tables and window-day
 * specials, so split timetables render wherever fixed trips do.
 */
export function departureGroupsForDay(
  schedule: VariantSchedule,
  dayType: LegacyDayType,
  servingSrc?: Set<string> | null
): SpecialDayDepartures[] | null {
  const out: SpecialDayDepartures[] = []
  if (schedule.depBySrc) {
    const idxs = Object.keys(schedule.depBySrc)
      .map(Number)
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b)
    for (const idx of idxs) {
      const rid = schedule.src[idx]
      if (rid === undefined) continue
      if (servingSrc && !servingSrc.has(rid)) continue
      const entry = schedule.depBySrc[String(idx)]
      const list = pickDayTable(entry?.departures, dayType)
      if (!list || list.length === 0) continue
      out.push({ origin: entry?.origin ?? '', departures: [...list] })
    }
  }
  if (schedule.special) {
    const seenOrigins = new Set(out.map((g) => g.origin))
    for (const entry of schedule.special) {
      if (servingSrc && !servingSrc.has(entry.src)) continue
      const list = pickDayTable(entry.departures, dayType)
      if (!list || list.length === 0) continue
      if (seenOrigins.has(entry.origin)) continue
      seenOrigins.add(entry.origin)
      out.push({ origin: entry.origin, departures: [...list] })
    }
  }
  return out.length > 0 ? out : null
}

/** Minutes since midnight -> zero-padded "HHMM" (hours may exceed 24). */
function minToHhmm(mins: number): string {
  const h = String(Math.floor(mins / 60)).padStart(2, '0')
  const m = String(mins % 60).padStart(2, '0')
  return `${h}${m}`
}

/**
 * Per-stop schedule resolution. Without a stop id, or when the stop has
 * full variant coverage, this is the variant-level tables. At a partial
 * coverage stop (see stopCov) the frequency table applies only when a
 * frequency route serves the stop, and fixed departures filter to the
 * serving routes. Returns windows/departures/specials plus the span to
 * display; first/last come from the serving fixed trips when the
 * frequency table does not apply.
 */
export function scheduleForStop(
  schedule: VariantSchedule,
  stopId: string | null | undefined,
  dayType: LegacyDayType
): {
  windows: HeadwayWindow[] | null
  departures: number[] | null
  specials: SpecialDayDepartures[] | null
  departureGroups: SpecialDayDepartures[] | null
  span: SpanRange | null | undefined
} {
  const spanEntry = pickDayTable(schedule.span, dayType)
  const variantWindows = pickDayTable(schedule.headway, dayType)
  const variantDepartures = pickDayTable(schedule.departures, dayType)
  const cov = stopId ? schedule.stopCov?.[stopId.trim()] : undefined
  if (!cov || cov.length === 0) {
    const groups = departureGroupsForDay(schedule, dayType)
    return {
      windows: variantWindows,
      // Split timetables replace the merged list wherever they exist.
      departures: groups ? null : variantDepartures ? [...variantDepartures] : null,
      specials: variantWindows ? specialsForDay(schedule, dayType) : null,
      departureGroups: groups,
      span: spanEntry ?? undefined,
    }
  }
  const srcIdx = new Map(schedule.src.map((rid, i) => [rid, i]))
  const serving = new Set<string>()
  for (const i of cov) {
    const rid = schedule.src[i]
    if (rid !== undefined) serving.add(rid)
  }
  const freqSet = new Set<number>(schedule.freqSrc ?? [])
  const freqServing = [...serving].some((rid) => freqSet.has(srcIdx.get(rid) ?? -1))
  const windows = freqServing ? variantWindows : null
  // Fixed departures from serving non-frequency routes: window-day
  // specials plus windowless-day per-src tables, exact day only.
  const fixed: number[] = []
  const pushFixed = (list: number[] | null) => {
    if (list) for (const dep of list) fixed.push(dep)
  }
  for (const rid of serving) {
    if (freqSet.has(srcIdx.get(rid) ?? -1)) continue
    const special = schedule.special?.find((entry) => entry.src === rid)
    pushFixed(pickDayTable(special?.departures, dayType))
    const table = schedule.depBySrc?.[String(srcIdx.get(rid))]
    pushFixed(pickDayTable(table?.departures, dayType))
  }
  fixed.sort((a, b) => a - b)
  if (windows) {
    return {
      windows,
      departures: null,
      specials: specialsForDay(schedule, dayType, serving),
      departureGroups: null,
      span: spanEntry ?? undefined,
    }
  }
  if (fixed.length === 0) {
    // No frequency route serves this stop and no fixed trip does either
    // today: genuinely no service, not the merged span.
    return {
      windows: null,
      departures: null,
      specials: null,
      departureGroups: null,
      span: undefined,
    }
  }
  const groups = departureGroupsForDay(schedule, dayType, serving)
  return {
    windows: null,
    // Split timetables replace the merged list wherever they exist.
    departures: groups ? null : fixed,
    specials: null,
    departureGroups: groups,
    span: [minToHhmm(fixed[0]!), minToHhmm(fixed[fixed.length - 1]!)],
  }
}

/**
 * Look up the scheduled fallback for a variant at a point in time.
 * Pass stopId for per-stop resolution: at partial-coverage stops the
 * frequency table and fixed departures filter to the routes serving
 * that stop. Returns null when the variant key cannot be resolved or
 * the index has no usable tables for the day (or stop).
 */
export function getScheduleForVariant(
  index: HeadwayIndex,
  baseKey: string,
  now: Date = new Date(),
  stopId?: string | null
): ScheduledFallback | null {
  const serviceKey = resolveVariantKey(index.variants, baseKey)
  if (!serviceKey) return null
  const schedule = index.variants[serviceKey]
  if (!schedule) return null

  const dayType = getDayType(now, index.holidays)
  const resolved = scheduleForStop(schedule, stopId, dayType)
  const { first, last } = spanToDisplay(resolved.span)
  if (!resolved.windows) {
    // Span-only entry: no frequency windows, but fixed departures and/or
    // first/last are still useful.
    const departures = resolved.departures
    const groups = resolved.departureGroups
    if (
      (!departures || departures.length === 0) &&
      (!groups || groups.length === 0) &&
      !first &&
      !last
    ) {
      return null
    }
    return {
      headwayMin: null,
      headwayRange: null,
      first,
      last,
      departures: departures && departures.length > 0 ? [...departures] : null,
      special: null,
      departureGroups: groups,
      isHolidayTimetable: dayType === 'holiday',
      serviceKey,
    }
  }
  const mins = now.getHours() * 60 + now.getMinutes()

  return {
    headwayMin: findActiveHeadway(resolved.windows, mins),
    headwayRange: distinctHeadwayRange(resolved.windows),
    first,
    last,
    departures: null,
    special: resolved.specials,
    departureGroups: null,
    isHolidayTimetable: dayType === 'holiday',
    serviceKey,
  }
}
