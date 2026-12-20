import { entryStops, extractCompanyFares } from './fare-holiday.mjs'

function toPrice(value) {
  const price = Number(value)
  return Number.isFinite(price) && price > 0 ? price : null
}

function matchInOrderPositions(stops, candidateStops) {
  const positions = []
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

function alignHolidayForEntry(entry, co, holidayRaw, entries) {
  const stops = entryStops(entry, co)
  if (!stops) return holidayRaw
  const weekday = extractCompanyFares(entry.fares, co)
  const ownLength = weekday?.length ?? stops.length - 1
  if (ownLength > 0 && holidayRaw.length === ownLength) return holidayRaw
  const route = String(entry.route ?? '').toUpperCase()
  const serviceType = String(entry.serviceType ?? '')
  let best = null
  for (const candidate of entries) {
    if (candidate === entry) continue
    if (String(candidate.route ?? '').toUpperCase() !== route) continue
    const candidateStops = entryStops(candidate, co)
    if (!candidateStops || candidateStops.length <= stops.length) continue
    const candidateHoliday = extractCompanyFares(candidate.faresHoliday, co)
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

function boundForEntry(entry, co) {
  const bound = entry?.bound
  if (!bound || typeof bound !== 'object' || Array.isArray(bound)) return ''
  const company = String(co ?? '')
  const value = bound[company] ?? bound[company.toLowerCase()] ?? bound[company.toUpperCase()]
  return value == null ? '' : String(value).trim().toUpperCase()
}

/**
 * Build weekday-to-holiday fare price mappings per company, route and bound
 * from hk-bus-eta stop-to-terminus arrays. Conflicting variants are resolved
 * by majority vote so a short-working anomaly does not override the full
 * route. Entries without a bound key feed the route-only fallback.
 */
export function buildRouteHolidayMappings(entries) {
  const votes = new Map()
  for (const entry of entries ?? []) {
    if (!entry || !Array.isArray(entry.co)) continue
    const route = String(entry.route ?? '').toUpperCase()
    if (!route) continue
    for (const rawCo of entry.co) {
      const co = String(rawCo ?? '').toLowerCase()
      if (!co) continue
      const holidayRaw = extractCompanyFares(entry.faresHoliday, co)
      if (!holidayRaw || holidayRaw.length === 0) continue
      const weekday = extractCompanyFares(entry.fares, co)
      if (!weekday || weekday.length === 0) continue
      const holiday = alignHolidayForEntry(entry, co, holidayRaw, entries)
      const bound = boundForEntry(entry, co)
      const routeKey = bound ? `${co}|${route}|${bound}` : `${co}|${route}`
      let byWeekday = votes.get(routeKey)
      if (!byWeekday) {
        byWeekday = new Map()
        votes.set(routeKey, byWeekday)
      }
      const count = Math.min(weekday.length, holiday.length)
      for (let i = 0; i < count; i += 1) {
        const w = toPrice(weekday[i])
        const h = toPrice(holiday[i])
        if (w === null || h === null) continue
        let counts = byWeekday.get(w)
        if (!counts) {
          counts = new Map()
          byWeekday.set(w, counts)
        }
        counts.set(h, (counts.get(h) ?? 0) + 1)
      }
    }
  }
  const out = new Map()
  for (const [routeKey, byWeekday] of votes) {
    const map = new Map()
    let differs = false
    for (const [weekday, counts] of byWeekday) {
      let bestHoliday = null
      let bestCount = -1
      for (const [holiday, count] of counts) {
        if (count > bestCount) {
          bestHoliday = holiday
          bestCount = count
        }
      }
      if (bestHoliday === null) continue
      map.set(weekday, bestHoliday)
      if (bestHoliday !== weekday) differs = true
    }
    if (map.size > 0) out.set(routeKey, { map, differs })
  }
  return out
}

/**
 * Transform a weekday origin/destination fare matrix into holiday fares.
 * Returns null when the route has no distinct holiday fares or when any tier
 * lacks an exact stop-to-terminus mapping; never guess an unsourced price.
 */
export function mapFareTableToHoliday(fares, mapping) {
  if (!mapping?.differs || !mapping.map || mapping.map.size === 0) return null
  let changed = false
  const holidayFares = []
  for (const ranges of fares) {
    if (!ranges) {
      holidayFares.push(null)
      continue
    }
    const mappedRanges = []
    for (const [end, price] of ranges) {
      const mapped = mapping.map.get(price)
      if (mapped === undefined) return null
      const rounded = Math.round(mapped * 10) / 10
      if (rounded !== price) changed = true
      mappedRanges.push([end, rounded])
    }
    holidayFares.push(mappedRanges)
  }
  return changed ? holidayFares : null
}
