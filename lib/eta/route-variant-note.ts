import { parseCtbStopNameCached } from '@/lib/eta/ctb-stop-street'
import { haversineDistanceKm } from '@/lib/eta/geo'
import { formatKmbRouteEndpointName, parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { normalizeOperator } from '@/lib/eta/operator-colors'
import { pickLang } from '@/lib/eta/pick-lang'
import { isKmbStop, type KmbStopSearchItem, type UiLanguage } from '@/lib/eta/types'

export type RouteVariantViaSource = {
  key: string
  co: string
  route: string
  bound: string
  serviceType: string
  gtfsId?: string
  operators?: string[]
  origin: { en: string; tc: string; sc: string }
}

export type RouteVariantStopSource = {
  co: string
  route: string
  bound: string
  serviceType: string
  gtfsId?: string
  region?: string
  operators?: string[]
  routeGroupKey?: string
  seq: number
  stopId: string
}

export type RouteVariantStopNote = {
  kind: 'via' | 'skips' | 'origin'
  /** Up to MAX_NAMED_STOPS most-served changed stops, or one origin for 'origin'. */
  stops: string[]
  /** Total distinct changed stop ids, including the named ones. */
  total: number
  /** Departure origin when a special both starts elsewhere and changes stops. */
  origin?: string
  /** Skipped stops when a via note also removes stops from the baseline. */
  skipped?: {
    stops: string[]
    total: number
  }
}

/** Max changed stops named in a note; the rest are folded into a count. */
export const MAX_NAMED_STOPS = 2

const LIST_LOCALES: Record<UiLanguage, string> = {
  en: 'en',
  tc: 'zh-HK',
  sc: 'zh-CN',
}

function localizeStopList(items: string[], lang: UiLanguage): string {
  if (items.length <= 1) return items[0] ?? ''
  return new Intl.ListFormat(LIST_LOCALES[lang], { style: 'long', type: 'conjunction' }).format(
    items
  )
}

/** Localized one-line description of a special variant's stop difference. */
export function formatRouteVariantStopNote(
  note: RouteVariantStopNote | undefined,
  lang: UiLanguage,
  tWithParams: (key: string, params: Record<string, string | number>) => string
): string | null {
  const formatStops = (
    baseKey: 'kmb.viaStops' | 'kmb.skippedStops',
    stopList: string[],
    total: number
  ): string => {
    const shown = stopList.slice(0, MAX_NAMED_STOPS)
    const stops = localizeStopList(shown, lang)
    const rest = Math.max(0, total - shown.length)
    if (rest > 0) {
      return tWithParams(`${baseKey}More`, { stops, count: rest, total })
    }
    return tWithParams(baseKey, { stops })
  }

  const primary = (() => {
    if (!note || note.stops.length === 0) return null
    if (note.kind === 'origin') {
      return tWithParams('kmb.departsFrom', { stop: note.stops[0] ?? '' })
    }
    const shown = note.stops.slice(0, MAX_NAMED_STOPS)
    const stops = localizeStopList(shown, lang)
    const rest = Math.max(0, note.total - shown.length)
    const baseKey = note.kind === 'skips' ? 'kmb.skippedStops' : 'kmb.viaStops'
    if (note.origin) {
      const originKey = note.kind === 'skips' ? 'kmb.departsFromSkips' : 'kmb.departsFromVia'
      const key = rest > 0 ? `${originKey}More` : originKey
      return tWithParams(key, {
        origin: note.origin,
        stops,
        count: rest,
        total: note.total,
      })
    }
    if (rest > 0) {
      return tWithParams(`${baseKey}More`, { stops, count: rest, total: note.total })
    }
    return tWithParams(baseKey, { stops })
  })()
  if (!primary || !note?.skipped || note.skipped.stops.length === 0) return primary
  const skipped = formatStops('kmb.skippedStops', note.skipped.stops, note.skipped.total)
  return `${primary}${tWithParams('kmb.noteSeparator', {})}${skipped}`
}

function stopNameKey(text: string): string {
  return String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

function stopLookupKey(params: {
  co: string
  route: string
  bound: string
  serviceType: string
  gtfsId?: string
}): string {
  return [
    normalizeOperator(params.co),
    String(params.route ?? '')
      .trim()
      .toUpperCase(),
    String(params.bound ?? '').trim(),
    String(params.serviceType ?? '').trim(),
    String(params.gtfsId ?? '').trim(),
  ].join('|')
}

function hasUsableCoords(stop: KmbStopSearchItem): boolean {
  return (
    Number.isFinite(stop.lat) && Number.isFinite(stop.lng) && !(stop.lat === 0 && stop.lng === 0)
  )
}

/** Stops in the same complex (e.g. an exhibition centre and its adjacent hotel) read as one place. */
const NEARBY_STOP_RADIUS_KM = 0.4

/** Keep the place name and drop the street suffix (e.g. "Cathay Pacific City, Scenic Road"). */
function displayPlaceName(stop: KmbStopSearchItem, lang: UiLanguage): string {
  const raw = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang).trim()
  if (!raw) return ''
  if (isKmbStop(stop)) {
    return parseKmbStopNameCached(raw, { isKmb: true, lang }).name.trim()
  }
  return parseCtbStopNameCached(raw).name.trim()
}

function collectVariantStops(
  rowsByVariant: Map<string, Array<{ seq: number; stopId: string }>>,
  variant: RouteVariantViaSource
): string[] {
  const cos = Array.from(
    new Set([variant.co, ...(variant.operators ?? [])].map((co) => normalizeOperator(co)))
  )
  for (const co of cos) {
    const rows = rowsByVariant.get(
      stopLookupKey({
        co,
        route: variant.route,
        bound: variant.bound,
        serviceType: variant.serviceType,
        gtfsId: variant.gtfsId,
      })
    )
    if (rows && rows.length > 0) return rows.map((row) => row.stopId)
  }
  return []
}

type StopCandidate = {
  name: string
  score: number
  order: number
}

function collectStopCandidates(params: {
  stopIds: string[]
  stopsById: Map<string, KmbStopSearchItem>
  routeCounts: Map<string, number>
  lang: UiLanguage
  clusterNearby: boolean
}): StopCandidate[] {
  const { stopIds, stopsById, routeCounts, lang, clusterNearby } = params
  const candidates: StopCandidate[] = []
  const seenNames = new Set<string>()
  let lastKeptStop: KmbStopSearchItem | null = null
  let lastCandidate: StopCandidate | null = null
  for (const stopId of stopIds) {
    const stop = stopsById.get(stopId)
    if (!stop) continue
    const name = displayPlaceName(stop, lang)
    const normalizedName = stopNameKey(name)
    if (!name || !normalizedName || seenNames.has(normalizedName)) continue
    const score = routeCounts.get(stopId) ?? 0
    if (
      clusterNearby &&
      lastKeptStop &&
      lastCandidate &&
      hasUsableCoords(lastKeptStop) &&
      hasUsableCoords(stop) &&
      haversineDistanceKm(lastKeptStop, stop) <= NEARBY_STOP_RADIUS_KM
    ) {
      lastCandidate.score = Math.max(lastCandidate.score, score)
      continue
    }
    const candidate: StopCandidate = { name, score, order: candidates.length }
    seenNames.add(normalizedName)
    candidates.push(candidate)
    lastKeptStop = stop
    lastCandidate = candidate
  }
  return candidates
}

function countDistinctStopIds(stopIds: string[]): number {
  const distinct = new Set<string>()
  for (const stopId of stopIds) {
    const trimmed = stopId.trim()
    if (trimmed) distinct.add(trimmed)
  }
  return distinct.size
}

function summarizeCandidates(
  candidates: StopCandidate[],
  totalChangedStops: number
): { stops: string[]; total: number } {
  const ranked = [...candidates].sort((a, b) => b.score - a.score || a.order - b.order)
  const selected = ranked.slice(0, MAX_NAMED_STOPS).sort((a, b) => a.order - b.order)
  return {
    stops: selected.map((candidate) => candidate.name),
    total: Math.max(totalChangedStops, candidates.length),
  }
}

function commonSuffixLength(a: string[], b: string[]): number {
  let aIndex = a.length - 1
  let bIndex = b.length - 1
  let count = 0
  while (aIndex >= 0 && bIndex >= 0 && a[aIndex] === b[bIndex]) {
    count += 1
    aIndex -= 1
    bIndex -= 1
  }
  return count
}

type NormalStopSet = {
  key: string
  bound: string
  stops: string[]
  origin: { en: string; tc: string; sc: string }
}

type SpecialStopSet = {
  key: string
  co: string
  bound: string
  stops: string[]
  origin: { en: string; tc: string; sc: string }
}

function resolveSpecialOrigin(params: {
  special: {
    co: string
    origin: { en: string; tc: string; sc: string }
  }
  firstStopId: string
  normal: NormalStopSet
  stopsById: Map<string, KmbStopSearchItem>
  lang: UiLanguage
}): string {
  const { special, firstStopId, normal, stopsById, lang } = params
  const originName = formatKmbRouteEndpointName(pickLang(special.origin, lang), {
    co: special.co,
    lang,
  }).trim()
  const normalOriginName = formatKmbRouteEndpointName(pickLang(normal.origin, lang), {
    co: special.co,
    lang,
  }).trim()
  // Upstream sometimes leaves the special origin identical to the main route
  // even when the stop sequence starts elsewhere (e.g. CTB 18X).
  if (originName && originName !== normalOriginName) return originName
  const originStop = stopsById.get(firstStopId)
  return originStop ? displayPlaceName(originStop, lang) : ''
}

function stopDisplayNameKey(
  stopId: string,
  stopsById: Map<string, KmbStopSearchItem>,
  lang: UiLanguage
): string {
  const stop = stopsById.get(stopId)
  return stop ? stopNameKey(displayPlaceName(stop, lang)) : ''
}

/** Fallback stop name for id mismatches: keep the full name, including any CTB street. */
function stopMatchNameKey(
  stopId: string,
  stopsById: Map<string, KmbStopSearchItem>,
  lang: UiLanguage
): string {
  const stop = stopsById.get(stopId)
  if (!stop) return ''
  const raw = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang).trim()
  if (!raw) return ''
  if (isKmbStop(stop)) {
    return stopNameKey(parseKmbStopNameCached(raw, { isKmb: true, lang }).name.trim())
  }
  return stopNameKey(raw)
}

function sameStartStop(params: {
  specialStopId: string
  baselineStopId: string
  stopsById: Map<string, KmbStopSearchItem>
  lang: UiLanguage
}): boolean {
  const { specialStopId, baselineStopId, stopsById, lang } = params
  const specialId = specialStopId.trim()
  const baselineId = baselineStopId.trim()
  if (specialId && baselineId) {
    if (specialId === baselineId) return true
    // Ids differ, so fall back to the stop name to recognise a renamed or
    // re-keyed stop at the same place.
  }
  const specialName = stopMatchNameKey(specialStopId, stopsById, lang)
  const baselineName = stopMatchNameKey(baselineStopId, stopsById, lang)
  return Boolean(specialName && specialName === baselineName)
}

function startMatchesBaseline(params: {
  specialFirstStopId: string
  baseline: NormalStopSet
  co: string
  stopsById: Map<string, KmbStopSearchItem>
  lang: UiLanguage
}): boolean {
  const { specialFirstStopId, baseline, co, stopsById, lang } = params
  const baselineFirstStopId = baseline.stops[0] ?? ''
  if (
    sameStartStop({
      specialStopId: specialFirstStopId,
      baselineStopId: baselineFirstStopId,
      stopsById,
      lang,
    })
  ) {
    return true
  }
  const baselineFirstStopAvailable =
    Boolean(baselineFirstStopId.trim()) &&
    Boolean(stopsById.get(baselineFirstStopId)) &&
    Boolean(stopMatchNameKey(baselineFirstStopId, stopsById, lang))
  if (baselineFirstStopAvailable) return false
  const specialName = stopDisplayNameKey(specialFirstStopId, stopsById, lang)
  if (!specialName) return false
  const baselineOrigin = formatKmbRouteEndpointName(pickLang(baseline.origin, lang), {
    co,
    lang,
  }).trim()
  const baselineOriginKey = stopNameKey(baselineOrigin)
  return Boolean(baselineOriginKey && specialName === baselineOriginKey)
}

/**
 * Cancel same-named stop ids that swap between the skipped and added sets.
 * Stop ids already failed to match, so the name is the fallback for the same
 * physical stop appearing under another id. Only compare the changed stops
 * against each other: a common stop on a circular return leg must not hide a
 * genuinely skipped outbound stop.
 */
function cancelSameNamedChangedStops(params: {
  skippedIds: string[]
  addedIds: string[]
  stopsById: Map<string, KmbStopSearchItem>
  lang: UiLanguage
}): { skippedIds: string[]; addedIds: string[] } {
  const { skippedIds, addedIds, stopsById, lang } = params
  const skippedNames = skippedIds.map((id) => stopMatchNameKey(id, stopsById, lang))
  const addedNames = addedIds.map((id) => stopMatchNameKey(id, stopsById, lang))
  const skippedCounts = new Map<string, number>()
  const addedCounts = new Map<string, number>()
  for (const key of skippedNames) {
    if (key) skippedCounts.set(key, (skippedCounts.get(key) ?? 0) + 1)
  }
  for (const key of addedNames) {
    if (key) addedCounts.set(key, (addedCounts.get(key) ?? 0) + 1)
  }
  const cancelCounts = new Map<string, number>()
  for (const [key, count] of skippedCounts) {
    const other = addedCounts.get(key) ?? 0
    if (other > 0) cancelCounts.set(key, Math.min(count, other))
  }
  if (cancelCounts.size === 0) return { skippedIds, addedIds }
  const filterCancelled = (ids: string[], names: string[]): string[] => {
    const remaining = new Map(cancelCounts)
    return ids.filter((_, index) => {
      const key = names[index] ?? ''
      const count = remaining.get(key) ?? 0
      if (count > 0) {
        remaining.set(key, count - 1)
        return false
      }
      return true
    })
  }
  return {
    skippedIds: filterCancelled(skippedIds, skippedNames),
    addedIds: filterCancelled(addedIds, addedNames),
  }
}

const stopRouteCountsCache = new WeakMap<RouteVariantStopSource[], Map<string, number>>()

/**
 * Route identity for stop popularity: one route counts once regardless of how
 * many service types, bounds or gtfs variants it has, while operators and
 * regional route families stay distinct.
 */
function routeServingKey(row: RouteVariantStopSource): string {
  const route = String(row.route ?? '')
    .trim()
    .toUpperCase()
  const groupKey = String(row.routeGroupKey ?? '').trim()
  if (groupKey) return `jointroute:${groupKey}`
  const operators = Array.from(
    new Set(
      (row.operators && row.operators.length > 0 ? row.operators : [row.co])
        .map((co) => normalizeOperator(co))
        .filter(Boolean)
    )
  ).sort()
  const region = String(row.region ?? '').trim()
  if (operators.length > 1) return `joint:${operators.join('+')}|${route}|${region}`
  return `${operators[0] ?? normalizeOperator(row.co)}|${route}|${region}`
}

/** Distinct routes serving each stop id, computed once per full route-stop table. */
function getStopRouteCounts(routeStops: RouteVariantStopSource[]): Map<string, number> {
  const cached = stopRouteCountsCache.get(routeStops)
  if (cached) return cached
  const routesByStop = new Map<string, Set<string>>()
  for (const row of routeStops) {
    const stopId = String(row.stopId ?? '').trim()
    if (!stopId) continue
    let routes = routesByStop.get(stopId)
    if (!routes) {
      routes = new Set()
      routesByStop.set(stopId, routes)
    }
    routes.add(routeServingKey(row))
  }
  const counts = new Map<string, number>()
  for (const [stopId, routes] of routesByStop) counts.set(stopId, routes.size)
  stopRouteCountsCache.set(routeStops, counts)
  return counts
}

export type RouteVariantNoteParams = {
  variants: RouteVariantViaSource[]
  routeStops: RouteVariantStopSource[]
  stopsById: Map<string, KmbStopSearchItem>
  lang: UiLanguage
}

/**
 * Derive a concise stop-difference note for special variants:
 * - different starting prefix only (later start or different start stops, same ending suffix):
 *   say where it departs from; when no normal matches, try other specials as baselines
 * - origin changes plus stop differences after the join: compare the tails after the
 *   first shared stop and combine the origin with skipped or added stops
 * - origin and destination both differ from the normal: say where it departs from
 * - fewer stops than the normal baseline: rank skipped stops (express/short variants),
 *   keeping nearby stops separate when every skipped stop fits in the note
 * - otherwise: rank added places, collapsing nearby stops and duplicates
 * At most two most-served changed stops are named; the remaining count stays
 * as a number on the note.
 */
export function computeRouteVariantStopNotes(
  params: RouteVariantNoteParams
): Map<string, RouteVariantStopNote> {
  const { variants, routeStops, stopsById, lang } = params
  const out = new Map<string, RouteVariantStopNote>()
  if (variants.length === 0 || routeStops.length === 0) return out

  const route = String(variants[0]?.route ?? '')
    .trim()
    .toUpperCase()
  if (!route) return out

  const rowsByVariant = new Map<string, Array<{ seq: number; stopId: string }>>()
  for (const row of routeStops) {
    if (
      String(row.route ?? '')
        .trim()
        .toUpperCase() !== route
    ) {
      continue
    }
    const key = stopLookupKey(row)
    const list = rowsByVariant.get(key)
    const entry = { seq: Number(row.seq), stopId: String(row.stopId ?? '').trim() }
    if (list) list.push(entry)
    else rowsByVariant.set(key, [entry])
  }
  for (const list of rowsByVariant.values()) list.sort((a, b) => a.seq - b.seq)

  const normalByTermini = new Map<string, NormalStopSet[]>()
  const normalByLastStop = new Map<string, NormalStopSet[]>()
  const normalByBound = new Map<string, NormalStopSet[]>()
  const allNormals: NormalStopSet[] = []
  const allByLastStop = new Map<string, NormalStopSet[]>()
  const specials: SpecialStopSet[] = []
  for (const variant of variants) {
    const stops = collectVariantStops(rowsByVariant, variant)
    if (stops.length < 2) continue
    const first = stops[0]!
    const last = stops[stops.length - 1]!
    const terminiKey = `${first}|${last}`
    const entry: NormalStopSet = {
      key: variant.key,
      bound: String(variant.bound ?? '').trim(),
      stops,
      origin: variant.origin,
    }
    const allLast = allByLastStop.get(last)
    if (allLast) allLast.push(entry)
    else allByLastStop.set(last, [entry])
    if (String(variant.serviceType ?? '').trim() === '1') {
      const normals = normalByTermini.get(terminiKey)
      if (normals) normals.push(entry)
      else normalByTermini.set(terminiKey, [entry])
      const lastNormals = normalByLastStop.get(last)
      if (lastNormals) lastNormals.push(entry)
      else normalByLastStop.set(last, [entry])
      const boundNormals = normalByBound.get(entry.bound)
      if (boundNormals) boundNormals.push(entry)
      else normalByBound.set(entry.bound, [entry])
      allNormals.push(entry)
    } else {
      specials.push({
        key: variant.key,
        co: variant.co,
        bound: entry.bound,
        stops,
        origin: variant.origin,
      })
    }
  }

  const noteAgainstBaseline = (
    special: SpecialStopSet,
    baseline: NormalStopSet
  ): RouteVariantStopNote | null => {
    if (baseline.bound !== special.bound) return null
    const first = special.stops[0]!
    const originChanged = !startMatchesBaseline({
      specialFirstStopId: first,
      baseline,
      co: special.co,
      stopsById,
      lang,
    })
    const displayOrigin = originChanged
      ? resolveSpecialOrigin({
          special,
          firstStopId: first,
          normal: baseline,
          stopsById,
          lang,
        })
      : ''
    const routeCounts = getStopRouteCounts(routeStops)
    const summarizeSkipped = (stopIds: string[]) => {
      const total = countDistinctStopIds(stopIds)
      if (total === 0) return null
      const candidates = collectStopCandidates({
        stopIds,
        stopsById,
        routeCounts,
        lang,
        clusterNearby: total > MAX_NAMED_STOPS,
      })
      return candidates.length > 0 ? summarizeCandidates(candidates, total) : null
    }

    if (!originChanged) {
      const baselineSet = new Set(baseline.stops)
      const specialSet = new Set(special.stops)
      const { skippedIds, addedIds } = cancelSameNamedChangedStops({
        skippedIds: baseline.stops.filter((stopId) => !specialSet.has(stopId)),
        addedIds: special.stops.filter((stopId) => !baselineSet.has(stopId)),
        stopsById,
        lang,
      })
      if (special.stops.length < baseline.stops.length) {
        const skipped = summarizeSkipped(skippedIds)
        if (skipped) return { kind: 'skips', ...skipped }
      }
      const addedTotal = countDistinctStopIds(addedIds)
      if (addedTotal > 0) {
        const addedCandidates = collectStopCandidates({
          stopIds: addedIds,
          stopsById,
          routeCounts,
          lang,
          clusterNearby: true,
        })
        if (addedCandidates.length > 0) {
          const skipped = summarizeSkipped(skippedIds)
          return {
            kind: 'via',
            ...summarizeCandidates(addedCandidates, addedTotal),
            ...(skipped ? { skipped } : {}),
          }
        }
      }
      return null
    }

    let joinSpecialIndex = -1
    let joinBaselineIndex = -1
    for (let index = 0; index < special.stops.length; index += 1) {
      const baselineIndex = baseline.stops.indexOf(special.stops[index]!)
      if (baselineIndex >= 0) {
        joinSpecialIndex = index
        joinBaselineIndex = baselineIndex
        break
      }
    }
    if (joinSpecialIndex < 0) return null
    if (commonSuffixLength(baseline.stops, special.stops) < 2) return null
    const baselineTail = baseline.stops.slice(joinBaselineIndex)
    const specialTail = special.stops.slice(joinSpecialIndex)
    const baselineTailSet = new Set(baselineTail)
    const specialTailSet = new Set(specialTail)
    const { skippedIds, addedIds } = cancelSameNamedChangedStops({
      skippedIds: baselineTail.filter((stopId) => !specialTailSet.has(stopId)),
      addedIds: specialTail.filter((stopId) => !baselineTailSet.has(stopId)),
      stopsById,
      lang,
    })
    if (specialTail.length < baselineTail.length) {
      const skipped = summarizeSkipped(skippedIds)
      if (skipped) {
        const note: RouteVariantStopNote = { kind: 'skips', ...skipped }
        if (displayOrigin) note.origin = displayOrigin
        return note
      }
    }
    const addedTotal = countDistinctStopIds(addedIds)
    if (addedTotal > 0) {
      const addedCandidates = collectStopCandidates({
        stopIds: addedIds,
        stopsById,
        routeCounts,
        lang,
        clusterNearby: true,
      })
      if (addedCandidates.length > 0) {
        const skipped = summarizeSkipped(skippedIds)
        const note: RouteVariantStopNote = {
          kind: 'via',
          ...summarizeCandidates(addedCandidates, addedTotal),
          ...(skipped ? { skipped } : {}),
        }
        if (displayOrigin) note.origin = displayOrigin
        return note
      }
    }
    return displayOrigin ? { kind: 'origin', stops: [displayOrigin], total: 1 } : null
  }

  const sortByCloseness = (special: SpecialStopSet, baselines: NormalStopSet[]) =>
    [...baselines].sort(
      (a, b) =>
        commonSuffixLength(b.stops, special.stops) - commonSuffixLength(a.stops, special.stops)
    )

  for (const special of specials) {
    const first = special.stops[0]!
    const last = special.stops[special.stops.length - 1]!
    const exactNormal = (normalByTermini.get(`${first}|${last}`) ?? []).find(
      (item) => item.bound === special.bound
    )
    if (exactNormal) {
      const note = noteAgainstBaseline(special, exactNormal)
      if (note) out.set(special.key, note)
      continue
    }
    let note: RouteVariantStopNote | null = null
    const exactLastBaselines = normalByLastStop.get(last) ?? []
    for (const baseline of sortByCloseness(special, exactLastBaselines)) {
      note = noteAgainstBaseline(special, baseline)
      if (note) break
    }
    if (!note) {
      const rekeyedLastBaselines = sortByCloseness(
        special,
        allNormals.filter(
          (entry) =>
            entry.bound === special.bound &&
            !exactLastBaselines.includes(entry) &&
            sameStartStop({
              specialStopId: last,
              baselineStopId: entry.stops[entry.stops.length - 1] ?? '',
              stopsById,
              lang,
            })
        )
      )
      for (const baseline of rekeyedLastBaselines) {
        note = noteAgainstBaseline(special, baseline)
        if (note) break
      }
    }
    const startsLikeNormal = allNormals.some(
      (entry) =>
        entry.bound === special.bound &&
        startMatchesBaseline({
          specialFirstStopId: first,
          baseline: entry,
          co: special.co,
          stopsById,
          lang,
        })
    )
    if (!note && !startsLikeNormal) {
      const fallbackBaselines = sortByCloseness(
        special,
        (allByLastStop.get(last) ?? []).filter(
          (entry) => entry.key !== special.key && entry.bound === special.bound
        )
      )
      for (const baseline of fallbackBaselines) {
        note = noteAgainstBaseline(special, baseline)
        if (note) break
      }
    }
    if (!note && !startsLikeNormal) {
      const referenceNormal =
        (normalByBound.get(special.bound) ?? [])[0] ??
        allNormals.find((entry) => entry.bound === special.bound) ??
        allNormals[0]
      if (referenceNormal) {
        const originDifferent = !startMatchesBaseline({
          specialFirstStopId: first,
          baseline: referenceNormal,
          co: special.co,
          stopsById,
          lang,
        })
        const destinationDifferent = !sameStartStop({
          specialStopId: last,
          baselineStopId: referenceNormal.stops[referenceNormal.stops.length - 1] ?? '',
          stopsById,
          lang,
        })
        if (originDifferent && destinationDifferent) {
          const displayOrigin = resolveSpecialOrigin({
            special,
            firstStopId: first,
            normal: referenceNormal,
            stopsById,
            lang,
          })
          if (displayOrigin) {
            note = { kind: 'origin', stops: [displayOrigin], total: 1 }
          }
        }
      }
    }
    if (note) out.set(special.key, note)
  }

  return out
}

type NoteCacheEntry = {
  stopsById: Map<string, KmbStopSearchItem>
  lang: UiLanguage
  variantsKey: string
  result: Map<string, RouteVariantStopNote>
}

const noteCache = new WeakMap<RouteVariantStopSource[], NoteCacheEntry[]>()

function variantsCacheKey(variants: RouteVariantViaSource[]): string {
  return variants
    .map((variant) =>
      [
        variant.key,
        variant.co,
        variant.bound,
        variant.serviceType,
        variant.gtfsId ?? '',
        variant.operators?.join(',') ?? '',
        variant.origin.en,
        variant.origin.tc,
        variant.origin.sc,
      ].join('|')
    )
    .join('\n')
}

/**
 * Cached wrapper around computeRouteVariantStopNotes. The stop-name parsing
 * and comparison run once per route data set, variant set, and language, then
 * reopenings reuse the Map instead of re-parsing the route's stops.
 */
export function getRouteVariantStopNotesCached(
  params: RouteVariantNoteParams
): Map<string, RouteVariantStopNote> {
  const { variants, routeStops, stopsById, lang } = params
  if (variants.length === 0 || routeStops.length === 0) return new Map()
  const variantsKey = variantsCacheKey(variants)
  const entries = noteCache.get(routeStops) ?? []
  const hit = entries.find(
    (entry) =>
      entry.stopsById === stopsById && entry.lang === lang && entry.variantsKey === variantsKey
  )
  if (hit) return hit.result
  const result = computeRouteVariantStopNotes(params)
  entries.push({ stopsById, lang, variantsKey, result })
  noteCache.set(routeStops, entries)
  return result
}
