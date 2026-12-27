export const ETA_DB_CACHE_KEY = 'hk-bus-eta:db'
export const ETA_DB_MD5_KEY = 'hk-bus-eta:md5'
// Compact serialized ETA DB index (version 2 columnar layout).
export const ETA_DB_INDEX_KEY = 'hk-bus-eta:db-index:v7'
// Old v6 serialized the derived maps with duplicated entries (~140 MB).
// Startup deletes this record once so existing installs reclaim the space.
export const LEGACY_ETA_DB_INDEX_KEY = 'hk-bus-eta:db-index:v6'
// Persisted mapped stop list. This is what lets a warm launch paint the
// stop picker without waiting for the full ETA DB index rebuild.
export const KMB_STOPS_MAPPED_CACHE_KEY = 'kmb:stops:mapped:v3'
// Direct-layer raw cache for the route list (lib/eta/direct/kmb.ts). The
// client layer wraps it into the `:mapped:` key below, so both bump together.
export const KMB_ROUTES_CACHE_KEY = 'kmb:routes:v4'
export const KMB_ROUTES_MAPPED_CACHE_KEY = 'kmb:routes:mapped:v5'

export function kmbStopEtaKey(
  stopId: string,
  preferredOperator?: string | null,
  route?: string | null,
  serviceType?: string | null
): string {
  const stop = String(stopId ?? '').trim()
  const preferred = String(preferredOperator ?? '')
    .trim()
    .toLowerCase()
  const base = preferred ? `stop-eta:${stop}:${preferred}` : `stop-eta:${stop}`
  // Narrowed per-variant fetches cache separately from the full stop fetch
  // so a route-scoped result never serves an unscoped reader. Segments are
  // named so a numeric route (e.g. "1") can never collide with a service
  // type, and absent hints leave no empty `:` segments behind.
  const routeSegment = String(route ?? '')
    .trim()
    .toUpperCase()
  const serviceSegment = String(serviceType ?? '').trim()
  let key = base
  if (routeSegment) key += `:r:${routeSegment}`
  if (serviceSegment) key += `:s:${serviceSegment}`
  return key
}

export function mtrScheduleKey(params: { line: string; sta: string; lang: string }): string {
  return `mtr:${params.line}:${params.sta}:${params.lang}`
}

export function lrtScheduleKey(params: {
  route: string
  stationId: string
  lang?: string
}): string {
  const lang = params.lang ? `:${params.lang}` : ''
  return `lrt:${params.route}:${params.stationId}${lang}`
}

export function kmbRouteGeometryKey(variantKey: string): string {
  return `kmb-route-geometry:${variantKey}`
}

export function routeWaypointsKey(gtfsId: string, direction: string): string {
  return `route-waypoints:${gtfsId}:${direction}`
}

export function lrtRouteEtaKey(params: {
  route: string
  bound: string
  serviceType: string
  stationId: string
  language: string
}): string {
  return `lrt-route-eta:${params.route}|${params.bound}|${params.serviceType}|${params.stationId}|${params.language}`
}

export function routeNoticesKey(company: string, route: string): string {
  return `route-notices:${company}:${route}`
}

// Stale-while-revalidate copy of the Light Rail route list (issue #152):
// small enough to persist on its own so the LRT routes view can render
// instantly while the shared ETA DB index rebuild revalidates behind it.
export const LRT_ROUTES_CACHE_KEY = 'lrt:routes:v1'
