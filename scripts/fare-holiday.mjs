/**
 * Helpers shared by the fare snapshot builder for hk-bus-eta fare tables.
 * Runtime mirrors live in lib/eta/fare-day.ts.
 */

function companyFareTable(source, co) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null
  const company = String(co ?? '')
  const lower = company.toLowerCase()
  const upper = company.toUpperCase()
  return source[company] ?? source[lower] ?? source[upper] ?? null
}

/** Read an array or per-company fare map from hk-bus-eta for one company. */
export function extractCompanyFares(source, co) {
  if (Array.isArray(source)) return source
  const company = String(co ?? '')
  const lower = company.toLowerCase()
  let list = companyFareTable(source, co)
  if (!Array.isArray(list) && (lower === 'kmb' || lower === 'lwb')) {
    list = companyFareTable(source, 'kmb')
  }
  return Array.isArray(list) ? list : undefined
}

/** Whether one hk-bus-eta route entry carries holiday fares for a company. */
export function entryHasHolidayFares(entry, co) {
  const list = extractCompanyFares(entry?.faresHoliday, co)
  return Boolean(list && list.length > 0)
}

/** Read the stop-id list for one company from a hk-bus-eta route entry. */
export function entryStops(entry, co) {
  const stops = entry?.stops
  if (!stops || typeof stops !== 'object' || Array.isArray(stops)) return undefined
  const company = String(co ?? '')
  const lower = company.toLowerCase()
  const upper = company.toUpperCase()
  const list = stops[company] ?? stops[lower] ?? stops[upper]
  return Array.isArray(list) ? list : undefined
}
