/**
 * Route-variant matching helpers shared by scripts/fetch-headway.mjs and tests.
 *
 * TD GTFS groups special workings under their own route_id while hk-bus-eta
 * lists them as separate service types of the same route number. Match each
 * TD trip to its app variant by shared gtfsId and direction first, then by
 * first-stop proximity for app rows without a usable gtfsId. This keeps
 * timetables separate even when variants share the same first stop.
 */

export const ASSIGN_RADIUS_M = 50
export const ASSIGN_MARGIN_M = 200

function approxMeters(lat1, lng1, lat2, lng2) {
  const dLat = (lat1 - lat2) * 111320
  const dLng = (lng1 - lng2) * 101000
  return Math.sqrt(dLat * dLat + dLng * dLng)
}

/**
 * Index app route variants by `co|ROUTE` with the identity fields needed to
 * match TD trips: gtfsId, bound, serviceType, and first-stop coordinates.
 */
export function buildAppVariantIndex(appRoutes, appStopMap, { lwbShortNames, agencyToCo } = {}) {
  const index = new Map()
  for (const entry of appRoutes ?? []) {
    if (!entry || typeof entry.route !== 'string') continue
    const short = entry.route.toUpperCase()
    if (!short || !entry.co || !entry.bound || !entry.stops) continue
    for (const rawCo of entry.co) {
      const up = String(rawCo ?? '').toUpperCase()
      let co = agencyToCo[up] ?? String(rawCo ?? '').toLowerCase()
      // The upstream db files LWB routes under "kmb"; mirror the app's
      // operator split so serviceType matching still resolves them.
      if (co === 'kmb' && lwbShortNames?.has(short)) co = 'lwb'
      if (!co) continue
      const bound = entry.bound[rawCo] ?? entry.bound[co]
      if (bound !== 'I' && bound !== 'O') continue
      const firstId = entry.stops[rawCo]?.[0] ?? entry.stops[co]?.[0]
      const coords = firstId !== undefined ? appStopMap?.get(String(firstId).trim()) : undefined
      if (!coords) continue
      const key = `${co}|${short}`
      let list = index.get(key)
      if (!list) {
        list = []
        index.set(key, list)
      }
      const gtfsId = String(entry.gtfsId ?? '').trim()
      const serviceType = String(entry.serviceType ?? '')
      if (
        !list.some(
          (c) =>
            c.gtfsId === gtfsId &&
            c.bound === bound &&
            c.serviceType === serviceType &&
            c.flat === coords.lat &&
            c.flng === coords.lng
        )
      ) {
        list.push({
          gtfsId,
          serviceType,
          bound,
          flat: coords.lat,
          flng: coords.lng,
        })
      }
    }
  }
  return index
}

function pickByFirstStop(candidates, coords) {
  if (!coords) return { candidate: null, reason: 'no-coords' }
  let best = null
  let second = null
  for (const candidate of candidates) {
    const d = approxMeters(coords[0], coords[1], candidate.flat, candidate.flng)
    if (best === null || d < best.d) {
      second = best
      best = { d, candidate }
    } else if (second === null || d < second.d) {
      second = { d, candidate }
    }
  }
  if (!best || best.d > ASSIGN_RADIUS_M) return { candidate: null, reason: 'far' }
  if (second && second.d - best.d < ASSIGN_MARGIN_M) {
    return { candidate: null, reason: 'ambiguous' }
  }
  return { candidate: best.candidate, reason: 'first-stop' }
}

/**
 * Pick the app variant for a TD trip. Exact gtfsId matches win; a single
 * exact match is authoritative even when TD and app direction conventions
 * disagree (e.g. a one-way special route filed under TD direction 1 but app
 * bound I). When the app row carries no matching gtfsId, fall back to unique
 * first-stop proximity across every bound.
 */
export function matchAppVariant(candidates, { routeId, tdBound, firstStopId, stopCoords }) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { candidate: null, reason: 'none' }
  }
  const gtfsId = String(routeId ?? '').trim()
  const exact = gtfsId ? candidates.filter((candidate) => candidate.gtfsId === gtfsId) : []
  const coords =
    firstStopId !== undefined && firstStopId !== null
      ? stopCoords?.get(String(firstStopId).trim())
      : undefined
  if (exact.length > 0) {
    if (exact.length === 1) return { candidate: exact[0], reason: 'gtfs' }
    const bounded = tdBound ? exact.filter((candidate) => candidate.bound === tdBound) : exact
    if (bounded.length === 1) return { candidate: bounded[0], reason: 'gtfs-bound' }
    const pool = bounded.length > 0 ? bounded : exact
    const picked = pickByFirstStop(pool, coords)
    return picked.candidate ? { candidate: picked.candidate, reason: 'gtfs-first-stop' } : picked
  }
  if (candidates.length < 2) return { candidate: null, reason: 'single' }
  return pickByFirstStop(candidates, coords)
}

/**
 * Variant key for a TD trip. Falls back to the merged serviceType "1" key
 * under the TD bound when no app variant can be identified confidently.
 */
export function resolveAppVariantKey(candidates, { co, short, tdBound, ...params }) {
  const mergedKey = `${co}|${short}|${tdBound}|1`
  const matched = matchAppVariant(candidates, { tdBound, ...params })
  if (!matched.candidate) return { key: mergedKey, ...matched }
  const { candidate } = matched
  return {
    key: `${co}|${short}|${candidate.bound}|${candidate.serviceType}`,
    ...matched,
  }
}
