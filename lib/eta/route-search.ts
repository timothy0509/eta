import type { KmbRouteInfoLite, KmbRouteStopLite } from '@/lib/eta/client'
import { pickPrimaryOperator, regionOrdinal } from '@/lib/eta/eta-db-index'
import { staleJointOperators } from '@/lib/eta/joint-routes'
import { parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { normalizeOperator } from '@/lib/eta/operator-colors'
import { pickLang } from '@/lib/eta/pick-lang'
import { isKmbStop } from '@/lib/eta/types'
import type { KmbStopSearchItem, UiLanguage } from '@/lib/eta/types'

/**
 * Ranked search over bus routes. One entry per region (co|route|region):
 * same-number minibus routes in HKI/Kowloon/NT split into separate entries
 * so each region's termini and stops stay distinct. Legacy rows without a
 * region share one entry per co|route as before.
 */

export type RouteSearchEntry = {
  key: string
  co: string
  route: string
  /** Region group `co|ROUTE|n`. Empty for legacy rows without a region. */
  region: string
  operators: string[]
  /** Joint route number group, present for routes in the TD joint manifest. */
  routeGroupKey?: string
  origin: { en: string; tc: string; sc: string }
  destination: { en: string; tc: string; sc: string }
  /** Ordered stop ids along the route, deduped and capped. */
  stopIds: string[]
  /** One direction of stop ids in seq order, deduped, for the via line. */
  viaStopIds: string[]
  /** Lowercased stop names across all languages, capped, for matching. */
  stopNames: string[]
  /** Lowercased join of number, termini, and stops for fuzzy matching. */
  haystack: string
  /** Lowercased origin/destination names across all variants, so short workings match. */
  altNames: string[]
  stopCount: number
  /** Stop count of the variant backing the via line, drives the via-line count. */
  viaStopCount: number
  variantCount: number
  serviceTypes: string[]
  directions: string[]
}

export type RouteMatchReason = {
  kind: 'number' | 'terminus' | 'stop'
  text: string
}

export type RouteSearchHit = {
  entry: RouteSearchEntry
  score: number
  matchReason?: RouteMatchReason
}

/** Structural Fuse instance so callers can lazy-load fuse.js like stop-search does. */
export type RouteFuseInstance = {
  search: (query: string) => Array<{ item: RouteSearchEntry; score?: number }>
}

export const ROUTE_FUSE_OPTIONS = {
  threshold: 0.35,
  ignoreLocation: true,
  minMatchCharLength: 2,
  includeScore: true,
  shouldSort: true,
  keys: [
    { name: 'route', weight: 0.5 },
    { name: 'haystack', weight: 0.5 },
  ],
}

/** Lazy-load fuse.js and build an index over the docs. Null when unavailable. */
export async function loadRouteFuseIndex(
  docs: RouteSearchEntry[]
): Promise<RouteFuseInstance | null> {
  try {
    const mod = await import('fuse.js')
    const instance = new mod.default(docs, ROUTE_FUSE_OPTIONS)
    return {
      search: (query: string) =>
        instance.search(query).map((r) => ({ item: r.item, score: r.score })),
    }
  } catch {
    return null
  }
}

type RouteKeySource = {
  co?: unknown
  route?: unknown
  region?: unknown
  operators?: string[]
  routeGroupKey?: unknown
}

const rowOperatorsCache = new WeakMap<object, string[]>()
const rowKeyCache = new WeakMap<object, string>()
const routeKeysBySignature = new Map<string, string>()

function operatorsFor(source: RouteKeySource): string[] {
  const key = source as object
  const cached = rowOperatorsCache.get(key)
  if (cached) return cached
  const operators = staleJointOperators(source)
  rowOperatorsCache.set(key, operators)
  return operators
}

function routeKeyFor(source: RouteKeySource): string {
  const row = source as object
  const cached = rowKeyCache.get(row)
  if (cached !== undefined) return cached
  const operators = operatorsFor(source)
  const signature = `${String(source.co ?? '')}\u0000${String(source.route ?? '')}\u0000${String(
    source.region ?? ''
  )}\u0000${String(source.routeGroupKey ?? '')}\u0000${operators.join(',')}`
  let key = routeKeysBySignature.get(signature)
  if (key === undefined) {
    key = canonicalRouteSearchKey(
      source.co,
      source.route,
      source.region,
      operators,
      source.routeGroupKey
    )
    routeKeysBySignature.set(signature, key)
  }
  rowKeyCache.set(row, key)
  return key
}

const MAX_STOP_IDS_PER_ROUTE = 40
const MAX_STOP_NAMES_PER_ROUTE = 60

export function normalizeRouteQuery(query: string): {
  raw: string
  lower: string
  upper: string
  number: string
} {
  const raw = query.trim()
  return {
    raw,
    lower: raw.toLowerCase(),
    upper: raw.toUpperCase(),
    number: raw.toUpperCase().replace(/\s+/g, ''),
  }
}

const naturalCollator = new Intl.Collator(undefined, { numeric: true })
const plainCollator = new Intl.Collator()

export function compareRouteEntries(a: RouteSearchEntry, b: RouteSearchEntry): number {
  return (
    naturalCollator.compare(a.route, b.route) ||
    plainCollator.compare(a.co, b.co) ||
    plainCollator.compare(a.region, b.region)
  )
}

/**
 * Rank a bound so outbound sorts before inbound. Outbound (O, 去程) is the
 * canonical direction; inbound (I, 回程) comes second. Long-form values
 * ('inbound'/'outbound', any case) map to their short form, and
 * pseudo-circular 'OI'/'IO' rank as outbound, matching the waypoint file
 * handling in direct/waypoints.ts where only a literal 'I' takes the
 * inbound file.
 */
export function boundRank(bound: unknown): number {
  const b = String(bound ?? '')
    .trim()
    .toUpperCase()
  if (b === 'O' || b === 'OUTBOUND') return 0
  if (b === 'OI' || b === 'IO') return 1
  if (b === 'I' || b === 'INBOUND') return 2
  return 3
}

function directionEndpointKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

/** Stable key for one ordered origin to destination pair. */
export function directionPairKey(origin: unknown, destination: unknown): string {
  return `${directionEndpointKey(origin)}|${directionEndpointKey(destination)}`
}

/**
 * Show the bidirectional arrow only when the displayed pair also has a
 * reverse journey. A later-start special from A to B stays one-way even when
 * the route's normal inbound service runs from B to a different origin.
 */
export function routeDirectionArrowFor(
  origin: unknown,
  destination: unknown,
  directions: Iterable<string>
): '↔' | '→' {
  const originKey = directionEndpointKey(origin)
  const destinationKey = directionEndpointKey(destination)
  if (!originKey || !destinationKey || originKey === destinationKey) return '→'
  const pairs = directions instanceof Set ? directions : new Set(directions)
  const forward = `${originKey}|${destinationKey}`
  const reverse = `${destinationKey}|${originKey}`
  return pairs.has(forward) && pairs.has(reverse) ? '↔' : '→'
}

/** Rank a service type so the normal timetable (1) sorts before specials. */
export function serviceTypeRank(serviceType: unknown): number {
  return String(serviceType ?? '') === '1' ? 0 : 1
}

export type RouteVariantLike = {
  bound: unknown
  serviceType: unknown
}

/**
 * Sort route variants: normal departures (serviceType 1) first, then
 * outbound before inbound, then remaining types in natural order.
 */
export function compareRouteVariants(a: RouteVariantLike, b: RouteVariantLike): number {
  return (
    serviceTypeRank(a.serviceType) - serviceTypeRank(b.serviceType) ||
    boundRank(a.bound) - boundRank(b.bound) ||
    naturalCollator.compare(String(a.serviceType ?? ''), String(b.serviceType ?? '')) ||
    plainCollator.compare(String(a.bound ?? ''), String(b.bound ?? ''))
  )
}

/** Pick the canonical variant for display: normal outbound first. */
export function pickCanonicalVariant<T extends RouteVariantLike>(variants: T[]): T | null {
  if (variants.length === 0) return null
  let best = variants[0] ?? null
  for (let i = 1; i < variants.length; i += 1) {
    const candidate = variants[i]
    if (!best || !candidate) continue
    if (compareRouteVariants(candidate, best) < 0) best = candidate
  }
  return best
}

function entryDisplayText(
  entry: RouteSearchEntry,
  field: 'origin' | 'destination',
  lang: UiLanguage
): string {
  return pickLang(entry[field], lang)
}

function canonicalRouteSearchKey(
  co: unknown,
  route: unknown,
  region?: unknown,
  operators?: unknown,
  routeGroupKey?: unknown
): string {
  const routeUpper = String(route ?? '').toUpperCase()
  const groupKey = String(routeGroupKey ?? '').trim()
  if (groupKey) {
    // One search entry for the joint route number, including one-operator
    // special variants such as 101R and 101 short workings.
    return `jointroute:${groupKey}`
  }
  const list = Array.isArray(operators)
    ? operators.map((op) => normalizeOperator(String(op))).filter(Boolean)
    : []
  const unique = Array.from(new Set(list)).sort()
  const scope = String(region ?? '').trim()
  if (unique.length > 1) {
    return `joint:${unique.join('+')}|${routeUpper}|${regionOrdinal(scope)}`
  }
  const base = `${unique[0] ?? normalizeOperator(String(co ?? ''))}|${routeUpper}`
  return scope ? `${base}|${scope}` : base
}

/**
 * Build one search entry per region (co|route|region) from the variant list
 * plus the full route-stop table joined with stop names. Pure and
 * memo-friendly.
 */
function* buildRouteSearchIndexSteps(
  routes: KmbRouteInfoLite[],
  routeStops: KmbRouteStopLite[],
  stopsById: Map<string, KmbStopSearchItem>,
  options: { preferredJointOperator?: string | null } = {}
): Generator<void, RouteSearchEntry[]> {
  const variantsByKey = new Map<string, KmbRouteInfoLite[]>()
  for (const r of routes) {
    const key = routeKeyFor(r)
    const list = variantsByKey.get(key)
    if (list) list.push(r)
    else variantsByKey.set(key, [r])
  }

  const primaryByKey = new Map<string, string>()
  for (const [key, variants] of variantsByKey) {
    const ops = variants.flatMap((v) => operatorsFor(v))
    primaryByKey.set(key, pickPrimaryOperator(ops, options.preferredJointOperator))
  }

  const stopIdsByKey = new Map<string, { ids: string[]; seen: Set<string>; total: number }>()
  const allStopIdsByKey = new Map<string, Set<string>>()
  const normalizedCoCache = new Map<string, string>()
  const normalizeCo = (co: unknown) => {
    const raw = String(co ?? '')
    let normalized = normalizedCoCache.get(raw)
    if (normalized === undefined) {
      normalized = normalizeOperator(raw)
      normalizedCoCache.set(raw, normalized)
    }
    return normalized
  }
  const deferredSecondary: Array<{ key: string; rs: KmbRouteStopLite }> = []
  // One pass over the ~78k route-stop rows: group by direction for the via
  // line and fill the primary operator's stop bucket at the same time.
  const rowsByVariantKey = new Map<string, KmbRouteStopLite[]>()
  for (let rsIndex = 0; rsIndex < routeStops.length; rsIndex += 1) {
    if ((rsIndex & 1023) === 1023) yield
    const rs = routeStops[rsIndex]!
    const routeKey = routeKeyFor(rs)
    if (!variantsByKey.has(routeKey)) continue
    const variantKey = rs.jointVariantKey
      ? `${routeKey}|joint:${rs.jointVariantKey}|${String(rs.serviceType ?? '')}`
      : `${routeKey}|${String(rs.bound ?? '')}|${String(rs.serviceType ?? '')}`
    const list = rowsByVariantKey.get(variantKey)
    if (list) list.push(rs)
    else rowsByVariantKey.set(variantKey, [rs])
    let names = allStopIdsByKey.get(routeKey)
    if (!names) {
      names = new Set()
      allStopIdsByKey.set(routeKey, names)
    }
    if (names.size < MAX_STOP_NAMES_PER_ROUTE) names.add(rs.stopId)

    const primary = primaryByKey.get(routeKey) ?? normalizeCo(rs.co)
    if (normalizeCo(rs.co) !== primary) {
      deferredSecondary.push({ key: routeKey, rs })
      continue
    }
    let bucket = stopIdsByKey.get(routeKey)
    if (!bucket) {
      bucket = { ids: [], seen: new Set(), total: 0 }
      stopIdsByKey.set(routeKey, bucket)
    }
    const groupKey = rs.jointGroupKey || rs.stopId
    if (bucket.seen.has(groupKey)) continue
    bucket.seen.add(groupKey)
    bucket.total += 1
    if (bucket.ids.length < MAX_STOP_IDS_PER_ROUTE) bucket.ids.push(rs.stopId)
  }
  let rowGroupIndex = 0
  for (const rows of rowsByVariantKey.values()) {
    if ((rowGroupIndex++ & 127) === 0) yield
    let sorted = true
    for (let i = 1; i < rows.length; i += 1) {
      if ((Number(rows[i - 1]!.seq) || 0) > (Number(rows[i]!.seq) || 0)) {
        sorted = false
        break
      }
    }
    if (!sorted) rows.sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0))
  }
  for (let deferredIndex = 0; deferredIndex < deferredSecondary.length; deferredIndex += 1) {
    if ((deferredIndex & 1023) === 1023) yield
    const { key, rs } = deferredSecondary[deferredIndex]!
    let bucket = stopIdsByKey.get(key)
    if (!bucket) {
      bucket = { ids: [], seen: new Set(), total: 0 }
      stopIdsByKey.set(key, bucket)
    }
    const groupKey = rs.jointGroupKey || rs.stopId
    if (bucket.seen.has(groupKey)) continue
    bucket.seen.add(groupKey)
    bucket.total += 1
    if (bucket.ids.length < MAX_STOP_IDS_PER_ROUTE) bucket.ids.push(rs.stopId)
  }

  const collectStopIds = (rows: KmbRouteStopLite[], primary: string): string[] => {
    const preferred = rows.filter((row) => normalizeOperator(String(row.co)) === primary)
    const source = preferred.length > 0 ? preferred : rows
    const seen = new Set<string>()
    const out: string[] = []
    for (const row of source) {
      const stopId = String(row.stopId ?? '').trim()
      const groupKey = row.jointGroupKey || stopId
      if (!stopId || seen.has(groupKey)) continue
      seen.add(groupKey)
      out.push(stopId)
    }
    return out
  }

  const entries: RouteSearchEntry[] = []
  let entryCounter = 0
  for (const [key, variants] of variantsByKey) {
    if ((entryCounter++ & 31) === 0) yield
    const first = variants[0]
    if (!first) continue
    const co = primaryByKey.get(key) ?? normalizeOperator(String(first.co))
    const bucket = stopIdsByKey.get(key)
    const stopIds = bucket?.ids ?? []
    const primary = co

    // Canonical termini come from the normal outbound variant (O + service
    // type 1) when it exists. The raw route list order follows the upstream
    // db dump, so taking variants[0] shows inbound first for some routes
    // (e.g. 2B, 14) and outbound first for others (e.g. 2A, 2D), which reads
    // as randomly flipped origins.
    const preferredOperator = String(options.preferredJointOperator ?? '')
      .trim()
      .toLowerCase()
    const actualJoint = variants.filter((v) => operatorsFor(v).length > 1)
    const preferredJoint = preferredOperator
      ? actualJoint.filter((v) => operatorsFor(v).includes(preferredOperator))
      : []
    const preferredVariants = preferredOperator
      ? variants.filter((v) => operatorsFor(v).includes(preferredOperator))
      : []
    const canonicalPool =
      preferredJoint.length > 0
        ? preferredJoint
        : actualJoint.length > 0
          ? actualJoint
          : preferredVariants.length > 0
            ? preferredVariants
            : variants
    const canonical = pickCanonicalVariant(canonicalPool) ?? first

    // Via line follows the canonical variant's stop group so the via stops
    // match the header direction. Falls back to the longest direction group
    // when the canonical group has no rows, so O and I stops never mix.
    const canonicalGroupKey = canonical.jointVariantKey
      ? `${key}|joint:${canonical.jointVariantKey}|${String(canonical.serviceType ?? '')}`
      : `${key}|${String(canonical.bound ?? '')}|${String(canonical.serviceType ?? '')}`
    const canonicalRows = rowsByVariantKey.get(canonicalGroupKey)
    let viaStopIds: string[] = []
    let viaStopCount = 0
    if (canonicalRows?.length) {
      viaStopIds = collectStopIds(canonicalRows, primary)
      viaStopCount = viaStopIds.length
    } else {
      for (const [variantKey, rows] of rowsByVariantKey) {
        if (!variantKey.startsWith(`${key}|`)) continue
        const ids = collectStopIds(rows, primary)
        if (ids.length > viaStopIds.length) {
          viaStopIds = ids
          viaStopCount = ids.length
        }
      }
    }
    if (!viaStopIds.length) viaStopIds = bucket?.ids ?? []

    const stopNames: string[] = []
    const stopNameSeen = new Set<string>()
    const nameStopIds = allStopIdsByKey.get(key) ?? new Set(stopIds)
    let nameCounter = 0
    for (const stopId of nameStopIds) {
      if ((nameCounter++ & 31) === 0) yield
      const stop = stopsById.get(stopId)
      if (!stop) continue
      for (const name of [stop.nameEn, stop.nameTc, stop.nameSc]) {
        const lowered = String(name ?? '')
          .trim()
          .toLowerCase()
        if (!lowered || stopNameSeen.has(lowered)) continue
        stopNameSeen.add(lowered)
        if (stopNames.length < MAX_STOP_NAMES_PER_ROUTE) stopNames.push(lowered)
      }
    }

    const operatorSet = new Set(variants.flatMap((v) => operatorsFor(v)))
    const remainingOperators = Array.from(operatorSet)
      .filter((op) => op !== primary)
      .sort()
    const operators = [primary, ...remainingOperators]
    const serviceTypes = Array.from(new Set(variants.map((v) => String(v.serviceType))))
    // One rule for joint and single-operator routes: count distinct ordered
    // OD pairs (origin → destination). Counting raw bounds would show
    // two-way for a joint route whose operators label the same physical
    // direction with opposite bounds; sorting the pair would collapse the
    // two travel directions into one. Ordered pairs handle both.
    const directions = Array.from(
      new Set(variants.map((v) => directionPairKey(v.origin.en, v.destination.en)))
    )

    const altNameSeen = new Set<string>()
    const altNames: string[] = []
    for (const v of variants) {
      for (const record of [v.origin, v.destination]) {
        for (const name of [record.en, record.tc, record.sc]) {
          const lowered = String(name ?? '')
            .trim()
            .toLowerCase()
          if (!lowered || altNameSeen.has(lowered)) continue
          altNameSeen.add(lowered)
          altNames.push(lowered)
        }
      }
    }

    const haystack = [first.route, ...altNames, ...stopNames].join(' ').toLowerCase()

    entries.push({
      key,
      co,
      route: first.route,
      region: String(first.region ?? '').trim(),
      operators,
      routeGroupKey: String(first.routeGroupKey ?? '').trim(),
      origin: canonical.origin,
      destination: canonical.destination,
      stopIds,
      viaStopIds,
      stopNames,
      haystack,
      altNames,
      stopCount: bucket?.total ?? 0,
      /** Stop count of the variant backing the via line, drives the via-line count. */
      viaStopCount,
      variantCount: variants.length,
      serviceTypes,
      directions,
    })
  }

  return entries.sort(compareRouteEntries)
}

export function buildRouteSearchIndex(
  routes: KmbRouteInfoLite[],
  routeStops: KmbRouteStopLite[],
  stopsById: Map<string, KmbStopSearchItem>,
  options: { preferredJointOperator?: string | null } = {}
): RouteSearchEntry[] {
  const steps = buildRouteSearchIndexSteps(routes, routeStops, stopsById, options)
  let result = steps.next()
  while (!result.done) result = steps.next()
  return result.value
}

function yieldToMainThread(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (typeof scheduler?.yield === 'function') return scheduler.yield()
  if (typeof MessageChannel === 'function') {
    return new Promise((resolve) => {
      const channel = new MessageChannel()
      channel.port1.onmessage = () => {
        channel.port1.close()
        resolve()
      }
      channel.port2.postMessage(null)
    })
  }
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** Build the route search index in ~4 ms slices so background warm-up never stalls a frame. */
export async function buildRouteSearchIndexAsync(
  routes: KmbRouteInfoLite[],
  routeStops: KmbRouteStopLite[],
  stopsById: Map<string, KmbStopSearchItem>,
  options: { preferredJointOperator?: string | null } = {}
): Promise<RouteSearchEntry[]> {
  const steps = buildRouteSearchIndexSteps(routes, routeStops, stopsById, options)
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
  let sliceStart = now()
  let result = steps.next()
  while (!result.done) {
    if (now() - sliceStart >= 4) {
      await yieldToMainThread()
      sliceStart = now()
    }
    result = steps.next()
  }
  return result.value
}

type ScoredHit = {
  entry: RouteSearchEntry
  score: number
  matchReason?: RouteMatchReason
}

function matchEntrySync(
  entry: RouteSearchEntry,
  norm: ReturnType<typeof normalizeRouteQuery>,
  lang: UiLanguage,
  stopsById?: Map<string, KmbStopSearchItem>
): ScoredHit | null {
  const routeUpper = entry.route.toUpperCase()

  if (norm.number && routeUpper === norm.number) {
    return { entry, score: 0, matchReason: { kind: 'number', text: entry.route } }
  }
  if (norm.number && routeUpper.startsWith(norm.number)) {
    return { entry, score: 1, matchReason: { kind: 'number', text: entry.route } }
  }

  const termini: Array<{ lowered: string; display: string }> = []
  for (const field of ['origin', 'destination'] as const) {
    const record = entry[field]
    const display = entryDisplayText(entry, field, lang)
    for (const raw of [record.en, record.tc, record.sc]) {
      termini.push({
        lowered: String(raw ?? '')
          .trim()
          .toLowerCase(),
        display,
      })
    }
  }
  if (norm.lower) {
    for (const t of termini) {
      if (t.lowered === norm.lower) {
        return { entry, score: 2, matchReason: { kind: 'terminus', text: t.display } }
      }
    }
    for (const name of entry.altNames) {
      if (name === norm.lower) {
        return { entry, score: 2, matchReason: { kind: 'terminus', text: name } }
      }
    }
  }
  if (norm.lower) {
    for (const t of termini) {
      if (t.lowered.startsWith(norm.lower)) {
        return { entry, score: 3, matchReason: { kind: 'terminus', text: t.display } }
      }
    }
    for (const name of entry.altNames) {
      if (name.startsWith(norm.lower)) {
        return { entry, score: 3, matchReason: { kind: 'terminus', text: name } }
      }
    }
    for (const t of termini) {
      if (t.lowered.includes(norm.lower)) {
        return { entry, score: 4, matchReason: { kind: 'terminus', text: t.display } }
      }
    }
    for (const name of entry.altNames) {
      if (name.includes(norm.lower)) {
        return { entry, score: 4, matchReason: { kind: 'terminus', text: name } }
      }
    }
  }

  if (norm.number.length >= 2 && routeUpper.includes(norm.number)) {
    return { entry, score: 5, matchReason: { kind: 'number', text: entry.route } }
  }

  if (!norm.lower) return null
  // The haystack is the lowercase route, terminus and stop-name text. If the
  // query is not in it at all, the stop-name loops below cannot match either.
  if (!entry.haystack.includes(norm.lower)) return null
  for (const name of entry.stopNames) {
    if (name.startsWith(norm.lower)) {
      return {
        entry,
        score: 6,
        matchReason: stopMatchReason(entry, norm.lower, lang, stopsById) ?? {
          kind: 'stop',
          text: name,
        },
      }
    }
  }
  for (const name of entry.stopNames) {
    if (name.includes(norm.lower)) {
      return {
        entry,
        score: 7,
        matchReason: stopMatchReason(entry, norm.lower, lang, stopsById) ?? {
          kind: 'stop',
          text: name,
        },
      }
    }
  }

  return null
}

function stopMatchReason(
  entry: RouteSearchEntry,
  needle: string,
  lang: UiLanguage,
  stopsById?: Map<string, KmbStopSearchItem>
): RouteMatchReason | undefined {
  if (!stopsById) return undefined
  for (const stopId of entry.stopIds) {
    const stop = stopsById.get(stopId)
    if (!stop) continue
    const names = [stop.nameEn, stop.nameTc, stop.nameSc]
    if (
      names.some((n) =>
        String(n ?? '')
          .toLowerCase()
          .includes(needle)
      )
    ) {
      const full = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
      const parsed = parseKmbStopNameCached(full, { isKmb: isKmbStop(stop), lang })
      return { kind: 'stop', text: parsed.name }
    }
  }
  return undefined
}

function compareHits(a: ScoredHit, b: ScoredHit): number {
  if (a.score !== b.score) return a.score - b.score
  return compareRouteEntries(a.entry, b.entry)
}

export type SearchRouteOptions = {
  operator?: string | string[] | null
  lang?: UiLanguage
  limit?: number
  fuse?: RouteFuseInstance | null
  stopsById?: Map<string, KmbStopSearchItem>
}

/** Rank entries for a query. Empty query returns numeric order. */
export function searchRouteIndex(
  index: RouteSearchEntry[],
  query: string,
  opts: SearchRouteOptions = {}
): RouteSearchHit[] {
  const rawOperators = opts.operator
    ? (Array.isArray(opts.operator) ? opts.operator : [opts.operator])
        .map((o) => o.trim().toLowerCase())
        .filter(Boolean)
    : []
  const operatorSet = rawOperators.length > 0 ? new Set(rawOperators) : null
  const lang = opts.lang ?? 'tc'
  const limit = opts.limit ?? 500
  const norm = normalizeRouteQuery(query)

  const pool = operatorSet
    ? index.filter((e) => e.operators.some((o) => operatorSet.has(o.toLowerCase())))
    : index

  if (!norm.lower) {
    return pool.map((entry) => ({ entry, score: 0 })).slice(0, limit)
  }

  const hits: ScoredHit[] = []
  for (const entry of pool) {
    const m = matchEntrySync(entry, norm, lang, opts.stopsById)
    if (m) hits.push(m)
  }
  hits.sort(compareHits)

  if (opts.fuse && hits.length < 20) {
    const seen = new Set(hits.map((h) => h.entry.key))
    for (const r of opts.fuse.search(norm.lower).slice(0, 60)) {
      if (seen.has(r.item.key)) continue
      if (operatorSet && !r.item.operators.some((o) => operatorSet.has(o.toLowerCase()))) continue
      hits.push({ entry: r.item, score: 8 + (r.score ?? 0.5) })
    }
    hits.sort(compareHits)
  }

  return hits
    .slice(0, limit)
    .map(({ entry, score, matchReason }) => ({ entry, score, matchReason }))
}

/** Operator codes present in the index with entry counts, most common first. */
export function operatorCounts(index: RouteSearchEntry[]): Array<{ code: string; count: number }> {
  const counts = new Map<string, number>()
  for (const entry of index) {
    for (const code of entry.operators) {
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
  }
  return Array.from(counts.entries())
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
}

/**
 * Count distinct region entries per stop-name group (parsed base name,
 * lowercased). Stops sharing a name form one group, so the count is the
 * number of routes serving the group. Used to rank via-line candidates
 * so busy interchanges win over quiet stops.
 */
export function countRoutesByStopName(
  routeStops: Array<{ co: string; route: string; stopId: string; region?: string }>,
  stopsById: Map<string, KmbStopSearchItem>,
  lang: UiLanguage
): Map<string, number> {
  const nameByStopId = new Map<string, string>()
  for (const [stopId, stop] of stopsById) {
    const full = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
    const parsed = parseKmbStopNameCached(full, { isKmb: isKmbStop(stop), lang })
    const key = parsed.name.trim().toLowerCase()
    if (key) nameByStopId.set(stopId, key)
  }
  const byName = new Map<string, Set<string>>()
  for (const rs of routeStops) {
    const stopId = String(rs.stopId ?? '').trim()
    if (!stopId) continue
    const key = nameByStopId.get(stopId)
    if (!key) continue
    const routeKey = routeKeyFor(rs as RouteKeySource)
    let set = byName.get(key)
    if (!set) {
      set = new Set()
      byName.set(key, set)
    }
    set.add(routeKey)
  }
  const out = new Map<string, number>()
  for (const [key, set] of byName) out.set(key, set.size)
  return out
}

/**
 * Absolute cap on via stops shown. resolveKeyStopCount never returns
 * more than this, even if a larger max is passed.
 */
export const MAX_KEY_STOPS = 7

/**
 * How many via stops to show for a route of `totalStops` length,
 * capped at MAX_KEY_STOPS. Short routes show a single midpoint,
 * long routes scale up. Larger `max` values are clamped to the cap.
 */
export function resolveKeyStopCount(totalStops: number, max = MAX_KEY_STOPS): number {
  const cap = Math.max(0, Math.min(MAX_KEY_STOPS, max))
  if (totalStops <= 2) return 0
  if (totalStops <= 5) return Math.min(1, cap)
  if (totalStops <= 12) return Math.min(2, cap)
  if (totalStops <= 20) return Math.min(3, cap)
  if (totalStops <= 30) return Math.min(4, cap)
  if (totalStops <= 45) return Math.min(5, cap)
  if (totalStops <= 65) return Math.min(6, cap)
  return cap
}

/**
 * Pick via-line stops: never the first or last stop, up to MAX_KEY_STOPS
 * based on route length, spread evenly along the route, preferring stops
 * served by many routes within each segment. Falls back to segment centres
 * when no usage data is given.
 */
export function getKeyStops(
  entry: RouteSearchEntry,
  stopsById: Map<string, KmbStopSearchItem>,
  lang: UiLanguage,
  max = MAX_KEY_STOPS,
  usageByStopName?: Map<string, number>
): string[] {
  const orderedIds = entry.viaStopIds.length > 0 ? entry.viaStopIds : entry.stopIds
  const total = orderedIds.length
  if (total <= 2) return []
  const k = resolveKeyStopCount(entry.viaStopCount > 0 ? entry.viaStopCount : total, max)
  if (k <= 0) return []

  const skip = new Set<string>()
  // Skip only the canonical termini. Short-working termini stay in
  // `altNames` for search, but they are valid interior via stops for the
  // full-length variant and must not vanish from the via line.
  for (const field of ['origin', 'destination'] as const) {
    for (const name of Object.values(entry[field])) {
      const lowered = String(name ?? '')
        .trim()
        .toLowerCase()
      if (lowered) skip.add(lowered)
    }
  }

  // Interior window with an end margin so picks stay clear of the
  // termini. Indices are positions in the single-direction via list.
  let start = Math.max(1, Math.floor(total * 0.12))
  let end = Math.min(total - 1, Math.ceil(total * 0.88))
  if (end <= start) {
    start = 1
    end = total - 1
  }

  type Candidate = { name: string; pos: number; usage: number }
  const candidates: Candidate[] = []
  const seen = new Set<string>()
  for (let idx = start; idx < end; idx += 1) {
    // First and last physical stops never show, even if margins change.
    if (idx <= 0 || idx >= total - 1) continue
    const stopId = orderedIds[idx]
    if (!stopId) continue
    const stop = stopsById.get(stopId)
    if (!stop) continue
    const full = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
    if (skip.has(full.trim().toLowerCase())) continue
    const parsed = parseKmbStopNameCached(full, { isKmb: isKmbStop(stop), lang })
    const name = parsed.name.trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    // Route index, not filtered index, so the centre tie-break below
    // measures distance along the route.
    candidates.push({ name, pos: idx, usage: usageByStopName?.get(key) ?? 0 })
  }

  if (candidates.length <= k) return candidates.map((c) => c.name)

  // Split the ordered candidates into k contiguous bins and take the
  // highest-usage stop in each bin, breaking ties toward the bin centre
  // so picks stay evenly spaced.
  const picked: Candidate[] = []
  for (let i = 0; i < k; i += 1) {
    const binStart = Math.floor((i * candidates.length) / k)
    const binEnd = Math.floor(((i + 1) * candidates.length) / k)
    const bin = candidates.slice(binStart, binEnd)
    if (!bin.length) continue
    const centre = ((bin[0]?.pos ?? 0) + (bin[bin.length - 1]?.pos ?? 0)) / 2
    let best = bin[0]
    if (!best) continue
    for (const c of bin) {
      if (c.usage !== best.usage) {
        if (c.usage > best.usage) best = c
        continue
      }
      const distC = Math.abs(c.pos - centre)
      const distBest = Math.abs(best.pos - centre)
      if (distC < distBest) best = c
    }
    picked.push(best)
  }
  picked.sort((a, b) => a.pos - b.pos)
  return picked.map((c) => c.name)
}
