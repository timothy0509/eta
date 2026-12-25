import { scheduleForStop } from '@/lib/eta/headway/lookup'
import type {
  HeadwayIndex,
  HeadwayWindow,
  LegacyDayType,
  SpanRange,
  VariantSchedule,
} from '@/lib/eta/headway/types'
import type { RouteVariantStopNote } from '@/lib/eta/route-variant-note'

/** Route metadata needed to label a direction and its special timetables. */
export type TimetableVariantInfo = {
  /** App variant key, when known (used to prefer the selected region's info). */
  key?: string
  co?: string
  bound: string
  serviceType: string
  origin: { en: string; tc: string; sc: string }
  destination: { en: string; tc: string; sc: string }
  stopNote?: RouteVariantStopNote
}

/** Route metadata source used to build timetable variant labels. */
export type TimetableRouteInfoSource = {
  co?: string
  route?: string
  bound?: string
  serviceType?: string
  gtfsId?: string
  origin: { en: string; tc: string; sc: string }
  destination: { en: string; tc: string; sc: string }
  stopNote?: RouteVariantStopNote
}

/** Canonical app variant key for route metadata (no trailing empty scope). */
export function timetableVariantKey(info: {
  co?: string
  route?: string
  bound?: string
  serviceType?: string
  gtfsId?: string
}): string | null {
  const co = String(info.co ?? '')
    .trim()
    .toLowerCase()
  const route = String(info.route ?? '')
    .trim()
    .toUpperCase()
  const bound = String(info.bound ?? '').trim()
  const serviceType = String(info.serviceType ?? '').trim()
  if (!co || !route || !bound || !serviceType) return null
  const gtfsId = String(info.gtfsId ?? '').trim()
  return gtfsId
    ? `${co}|${route}|${bound}|${serviceType}|${gtfsId}`
    : `${co}|${route}|${bound}|${serviceType}`
}

export type SpecialTimetableEntry =
  | {
      kind: 'variant'
      key: string
      serviceType: string
      src: string[]
      schedule: VariantSchedule
      info: TimetableVariantInfo | null
    }
  | {
      kind: 'extra'
      key: string
      origin: string
      serviceType: null
      src: string[]
      /** Synthetic span + fixed-departures schedule for the grouped origin. */
      schedule: VariantSchedule
      info: null
    }

export type RouteDirectionTimetable = {
  co: string
  route: string
  bound: string
  familyPrefix: string
  main: VariantSchedule | null
  mainServiceType: string | null
  mainInfo: TimetableVariantInfo | null
  specials: SpecialTimetableEntry[]
  available: boolean
}

/**
 * Parse a lookup key's family segments. Headway index keys are four-part
 * `co|route|bound|serviceType`; callers may also pass five-part scoped keys
 * whose fifth gtfsId segment is ignored for timetable grouping.
 */
export function parseTimetableKey(baseKey: string): {
  co: string
  route: string
  bound: string
  serviceType: string
  familyPrefix: string
} | null {
  const parts = baseKey.trim().split('|')
  if (parts.length < 4) return null
  const co = parts[0]?.trim().toLowerCase()
  const route = parts[1]?.trim().toUpperCase()
  const bound = parts[2]?.trim()
  const serviceType = parts[3]?.trim()
  if (!co || !route || !bound || !serviceType) return null
  return { co, route, bound, serviceType, familyPrefix: `${co}|${route}|${bound}` }
}

function serviceTypeOrder(serviceType: string): number {
  const n = Number(serviceType)
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER
}

function compareServiceType(a: string, b: string): number {
  return serviceTypeOrder(a) - serviceTypeOrder(b) || a.localeCompare(b)
}

function normalizeEndpointName(name: string | undefined): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

export function sameTimetableEndpoints(
  a: Pick<TimetableVariantInfo, 'origin' | 'destination'>,
  b: Pick<TimetableVariantInfo, 'origin' | 'destination'>
): boolean {
  const aOrigin = normalizeEndpointName(a.origin.en || a.origin.tc)
  const bOrigin = normalizeEndpointName(b.origin.en || b.origin.tc)
  const aDestination = normalizeEndpointName(a.destination.en || a.destination.tc)
  const bDestination = normalizeEndpointName(b.destination.en || b.destination.tc)
  return aOrigin === bOrigin && aDestination === bDestination
}

/**
 * Build timetable variant metadata from route info entries, keeping both
 * bounds and deduping same bound/service-type regions (preferring the
 * selected base key's region when present).
 */
export function buildTimetableVariantInfos(
  baseKey: string,
  routeInfos: Record<string, TimetableRouteInfoSource | null | undefined>,
  stopNotesByKey?: Map<string, RouteVariantStopNote>
): TimetableVariantInfo[] {
  const parsed = parseTimetableKey(baseKey)
  if (!parsed) return []
  const byDedupeKey = new Map<string, { variant: TimetableVariantInfo; exact: boolean }>()
  for (const [recordKey, info] of Object.entries(routeInfos)) {
    if (!info) continue
    const co = String(info.co ?? parsed.co)
      .trim()
      .toLowerCase()
    const route = String(info.route ?? '')
      .trim()
      .toUpperCase()
    if (co !== parsed.co || route !== parsed.route) continue
    const bound = String(info.bound ?? '').trim()
    const serviceType = String(info.serviceType ?? '').trim()
    if (!bound || !serviceType) continue
    const key = timetableVariantKey({
      co,
      route,
      bound,
      serviceType,
      gtfsId: info.gtfsId,
    })
    if (!key) continue
    const stopNote = stopNotesByKey?.get(key) ?? info.stopNote
    const variant: TimetableVariantInfo = {
      key,
      co,
      bound,
      serviceType,
      origin: info.origin,
      destination: info.destination,
      ...(stopNote ? { stopNote } : {}),
    }
    const dedupeKey = `${bound}|${serviceType}`
    const exact = key === baseKey || recordKey === baseKey
    const existing = byDedupeKey.get(dedupeKey)
    if (!existing || (exact && !existing.exact)) {
      byDedupeKey.set(dedupeKey, { variant, exact })
    }
  }
  return [...byDedupeKey.values()].map((entry) => entry.variant)
}

function hasFrequencyWindows(schedule: VariantSchedule): boolean {
  return Object.values(schedule.headway ?? {}).some(
    (windows) => Array.isArray(windows) && windows.length > 0
  )
}

function pickVariantInfo(
  variants: TimetableVariantInfo[] | undefined,
  bound: string,
  serviceType: string,
  preferredKey: string | undefined,
  co: string
): TimetableVariantInfo | null {
  if (!variants || variants.length === 0) return null
  const matches = variants.filter(
    (variant) =>
      String(variant.bound).trim() === bound &&
      String(variant.serviceType).trim() === serviceType &&
      (!variant.co || variant.co.trim().toLowerCase() === co)
  )
  if (matches.length === 0) return null
  return matches.find((variant) => variant.key && variant.key === preferredKey) ?? matches[0]!
}

function parseHhmm(hhmm: string): number | null {
  const normalized = hhmm.trim()
  if (!/^\d{3,4}$/.test(normalized)) return null
  const padded = normalized.padStart(4, '0')
  const hours = Number(padded.slice(0, 2))
  const minutes = Number(padded.slice(2, 4))
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  return hours * 60 + minutes
}

function minToHhmm(mins: number): string {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}`
}

function mergeSpans(schedules: VariantSchedule[]): Partial<Record<LegacyDayType, SpanRange>> {
  const keys = new Set<LegacyDayType>()
  for (const schedule of schedules) {
    for (const key of Object.keys(schedule.span) as LegacyDayType[]) keys.add(key)
  }
  const out: Partial<Record<LegacyDayType, SpanRange>> = {}
  for (const key of keys) {
    let start: { raw: string; mins: number } | null = null
    let end: { raw: string; mins: number } | null = null
    for (const schedule of schedules) {
      const span = schedule.span[key]
      if (!span) continue
      const startMins = parseHhmm(span[0])
      const endMins = parseHhmm(span[1])
      if (startMins !== null && (!start || startMins < start.mins)) {
        start = { raw: span[0], mins: startMins }
      }
      if (endMins !== null && (!end || endMins > end.mins)) {
        end = { raw: span[1], mins: endMins }
      }
    }
    if (start && end) out[key] = [start.raw, end.raw]
  }
  return out
}

function mergeWindows(
  schedules: VariantSchedule[]
): Partial<Record<LegacyDayType, HeadwayWindow[]>> | undefined {
  const keys = new Set<LegacyDayType>()
  for (const schedule of schedules) {
    for (const key of Object.keys(schedule.headway ?? {}) as LegacyDayType[]) keys.add(key)
  }
  const out: Partial<Record<LegacyDayType, HeadwayWindow[]>> = {}
  for (const key of keys) {
    const seen = new Set<string>()
    const windows: HeadwayWindow[] = []
    for (const schedule of schedules) {
      for (const window of schedule.headway?.[key] ?? []) {
        const id = `${window[0]}|${window[1]}|${window[2]}`
        if (seen.has(id)) continue
        seen.add(id)
        windows.push([window[0], window[1], window[2]])
      }
    }
    windows.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    if (windows.length > 0) out[key] = windows
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function mergeDepartures(
  schedules: VariantSchedule[]
): Partial<Record<LegacyDayType, number[]>> | undefined {
  const keys = new Set<LegacyDayType>()
  for (const schedule of schedules) {
    for (const key of Object.keys(schedule.departures ?? {}) as LegacyDayType[]) keys.add(key)
  }
  const out: Partial<Record<LegacyDayType, number[]>> = {}
  for (const key of keys) {
    const set = new Set<number>()
    for (const schedule of schedules) {
      for (const dep of schedule.departures?.[key] ?? []) set.add(dep)
    }
    if (set.size > 0) out[key] = [...set].sort((a, b) => a - b)
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * Aggregate several variants of the same main service (same origin and
 * destination) into one timetable. Route ids, windows, spans, fixed
 * departures and per-src departure groups are unioned per day; stop-coverage
 * tables are intentionally omitted because this aggregate is only used for
 * route-level timetables.
 */
function mergeCoreSchedules(schedules: VariantSchedule[]): VariantSchedule {
  const src: string[] = []
  const srcIndex = new Map<string, number>()
  for (const schedule of schedules) {
    for (const id of schedule.src) {
      if (srcIndex.has(id)) continue
      srcIndex.set(id, src.length)
      src.push(id)
    }
  }
  const depBySrc: NonNullable<VariantSchedule['depBySrc']> = {}
  for (const schedule of schedules) {
    for (const [idxStr, entry] of Object.entries(schedule.depBySrc ?? {})) {
      const rid = schedule.src[Number(idxStr)]
      if (rid === undefined) continue
      const mapped = srcIndex.get(rid)
      if (mapped === undefined) continue
      const target =
        depBySrc[String(mapped)] ??
        (depBySrc[String(mapped)] = { origin: entry.origin, departures: {} })
      for (const [day, list] of Object.entries(entry.departures) as Array<
        [LegacyDayType, number[]]
      >) {
        if (!list || list.length === 0) continue
        const merged = new Set([...(target.departures[day] ?? []), ...list])
        target.departures[day] = [...merged].sort((a, b) => a - b)
      }
    }
  }
  const freqSrc = new Set<number>()
  for (const schedule of schedules) {
    for (const idx of schedule.freqSrc ?? []) {
      const rid = schedule.src[idx]
      if (rid === undefined) continue
      const mapped = srcIndex.get(rid)
      if (mapped !== undefined) freqSrc.add(mapped)
    }
  }
  const headway = mergeWindows(schedules)
  const departures = mergeDepartures(schedules)
  return {
    src,
    span: mergeSpans(schedules),
    ...(headway ? { headway } : {}),
    ...(departures ? { departures } : {}),
    ...(Object.keys(depBySrc).length > 0 ? { depBySrc } : {}),
    ...(freqSrc.size > 0 ? { freqSrc: [...freqSrc].sort((a, b) => a - b) } : {}),
  }
}

function routeIdServesStop(
  schedule: VariantSchedule,
  routeId: string,
  stopId?: string | null
): boolean {
  const normalizedStop = stopId?.trim()
  if (!normalizedStop) return true
  const coverage = schedule.stopCov?.[normalizedStop]
  if (!coverage || coverage.length === 0) return true
  return coverage.some((index) => schedule.src[index] === routeId)
}

function extraEntriesForVariants(
  variants: Array<{ key: string; schedule: VariantSchedule }>,
  specialVariantBySrc: Map<string, string>,
  stopId?: string | null
): Array<{
  key: string
  origin: string
  src: string[]
  schedule: VariantSchedule
}> {
  const seen = new Set<string>()
  const raw: Array<{
    src: string
    origin: string
    departures: Partial<Record<LegacyDayType, number[]>>
  }> = []
  for (const variant of variants) {
    for (const special of variant.schedule.special ?? []) {
      // Embedded extras from main whose route id is carried by a separate
      // special variant are already shown by that variant's timetable. An
      // embedded extra on the special variant itself still belongs to it.
      const ownerKey = specialVariantBySrc.get(special.src)
      if (ownerKey && ownerKey !== variant.key) continue
      if (!routeIdServesStop(variant.schedule, special.src, stopId)) continue
      const days = Object.entries(special.departures).filter(
        ([, list]) => Array.isArray(list) && list.length > 0
      )
      if (days.length === 0) continue
      const id = `${variant.key}|${special.src}|${special.origin}|${JSON.stringify(special.departures)}`
      if (seen.has(id)) continue
      seen.add(id)
      raw.push({
        src: special.src,
        origin: special.origin,
        departures: special.departures,
      })
    }
  }
  if (raw.length === 0) return []

  const byOrigin = new Map<
    string,
    { origin: string; src: Set<string>; departures: Map<LegacyDayType, Set<number>> }
  >()
  for (const entry of raw) {
    const key = normalizeEndpointName(entry.origin)
    let group = byOrigin.get(key)
    if (!group) {
      group = { origin: entry.origin, src: new Set(), departures: new Map() }
      byOrigin.set(key, group)
    }
    group.src.add(entry.src)
    for (const [day, list] of Object.entries(entry.departures) as Array<
      [LegacyDayType, number[]]
    >) {
      let set = group.departures.get(day)
      if (!set) {
        set = new Set()
        group.departures.set(day, set)
      }
      for (const dep of list) set.add(dep)
    }
  }

  return [...byOrigin.values()]
    .map((group) => {
      const departures: Partial<Record<LegacyDayType, number[]>> = {}
      const span: Partial<Record<LegacyDayType, SpanRange>> = {}
      for (const [day, set] of group.departures) {
        const sorted = [...set].sort((a, b) => a - b)
        if (sorted.length === 0) continue
        departures[day] = sorted
        span[day] = [minToHhmm(sorted[0]!), minToHhmm(sorted[sorted.length - 1]!)]
      }
      const schedule: VariantSchedule = {
        src: [...group.src],
        span,
        departures,
      }
      return {
        key: `extra:${group.origin}`,
        origin: group.origin,
        src: [...group.src],
        schedule,
      }
    })
    .filter((entry) => Object.keys(entry.schedule.departures ?? {}).length > 0)
}

/**
 * Build one direction's timetable: a main schedule aggregating same-endpoint
 * main-service variants, plus separate special entries (other variants and
 * embedded fixed extra departures).
 */
export function buildRouteDirectionTimetable(
  index: HeadwayIndex,
  baseKey: string,
  bound: string,
  options?: {
    variants?: TimetableVariantInfo[]
    currentKey?: string
    stopId?: string | null
  }
): RouteDirectionTimetable | null {
  const parsed = parseTimetableKey(baseKey)
  if (!parsed) return null
  const { co, route } = parsed
  const targetBound = bound.trim()
  const directionPrefix = `${co}|${route}|${targetBound}|`

  const variants = Object.entries(index.variants)
    .filter(([key]) => key.startsWith(directionPrefix))
    .map(([key, schedule]) => ({
      key,
      serviceType: key.slice(directionPrefix.length),
      schedule,
    }))
    .filter((entry) => entry.serviceType.length > 0)
    .sort((a, b) => compareServiceType(a.serviceType, b.serviceType))

  if (variants.length === 0) {
    return {
      co,
      route,
      bound: targetBound,
      familyPrefix: `${co}|${route}|${targetBound}`,
      main: null,
      mainServiceType: null,
      mainInfo: null,
      specials: [],
      available: false,
    }
  }

  const mainVariant = variants.find((entry) => entry.serviceType === '1') ?? variants[0]!
  const infoFor = (serviceType: string) =>
    pickVariantInfo(options?.variants, targetBound, serviceType, options?.currentKey, co)
  const mainInfo = infoFor(mainVariant.serviceType)

  // Route-level timetables combine frequency variants with the same endpoints:
  // those are the same journey with minor routing/stop differences (e.g. 224X
  // service type 2), so their windows belong in the main frequency table.
  // Fixed-departure variants stay separate special timetables even when their
  // endpoints match (e.g. 290X service type 3 departs Lohas Park at 17:50).
  // Stop-level lookups keep per-stop coverage exact and only use the main.
  const core = [mainVariant]
  if (!options?.stopId) {
    for (const variant of variants) {
      if (variant.key === mainVariant.key) continue
      const info = infoFor(variant.serviceType)
      if (
        mainInfo &&
        info &&
        sameTimetableEndpoints(mainInfo, info) &&
        hasFrequencyWindows(variant.schedule)
      ) {
        core.push(variant)
      }
    }
  }
  const coreKeys = new Set(core.map((entry) => entry.key))
  const mainSchedule =
    core.length > 1 ? mergeCoreSchedules(core.map((entry) => entry.schedule)) : mainVariant.schedule

  const specialVariantEntries: SpecialTimetableEntry[] = variants
    .filter((entry) => !coreKeys.has(entry.key))
    .map((entry) => ({
      kind: 'variant' as const,
      key: entry.key,
      serviceType: entry.serviceType,
      src: [...entry.schedule.src],
      schedule: entry.schedule,
      info: infoFor(entry.serviceType),
    }))
  const specialVariantBySrc = new Map<string, string>()
  for (const entry of specialVariantEntries) {
    if (entry.kind !== 'variant') continue
    for (const id of entry.src) {
      if (!specialVariantBySrc.has(id)) specialVariantBySrc.set(id, entry.key)
    }
  }
  const extras = extraEntriesForVariants(
    variants.map((entry) => ({ key: entry.key, schedule: entry.schedule })),
    specialVariantBySrc,
    options?.stopId
  )
  const specials: SpecialTimetableEntry[] = [
    ...specialVariantEntries,
    ...extras.map((entry): SpecialTimetableEntry => ({
      kind: 'extra',
      key: entry.key,
      origin: entry.origin,
      serviceType: null,
      src: entry.src,
      schedule: entry.schedule,
      info: null,
    })),
  ]

  return {
    co,
    route,
    bound: targetBound,
    familyPrefix: `${co}|${route}|${targetBound}`,
    main: mainSchedule,
    mainServiceType: mainVariant.serviceType,
    mainInfo,
    specials,
    available: true,
  }
}

/** Whether a special entry has any departures/frequency on the given day. */
export function specialHasDataForDay(
  entry: SpecialTimetableEntry,
  dayType: LegacyDayType,
  stopId?: string | null
): boolean {
  const resolved = scheduleForStop(entry.schedule, stopId ?? null, dayType)
  return Boolean(
    (resolved.windows && resolved.windows.length > 0) ||
    (resolved.departures && resolved.departures.length > 0) ||
    (resolved.specials && resolved.specials.length > 0) ||
    (resolved.departureGroups && resolved.departureGroups.length > 0) ||
    resolved.span
  )
}
