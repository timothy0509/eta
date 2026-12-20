import {
  fetchKmbRoutes,
  fetchKmbRouteStops,
  fetchKmbStops,
  type KmbRouteInfoLite,
  type KmbRouteStopLite,
} from '@/lib/eta/client'
import type { KmbRouteListEntry } from '@/lib/eta/direct/kmb'
import { mapKmbRouteListEntry } from '@/lib/eta/route-list'
import {
  buildRouteSearchIndex,
  buildRouteSearchIndexAsync,
  type RouteSearchEntry,
} from '@/lib/eta/route-search'
import type { KmbStopSearchItem } from '@/lib/eta/types'

let routeListSourceCache: WeakMap<KmbRouteListEntry[], KmbRouteInfoLite[]> | null = null

export function mapRouteListCached(data: KmbRouteListEntry[]): KmbRouteInfoLite[] {
  if (!routeListSourceCache) routeListSourceCache = new WeakMap()
  const cached = routeListSourceCache.get(data)
  if (cached) return cached
  const mapped = data.map(mapKmbRouteListEntry)
  routeListSourceCache.set(data, mapped)
  return mapped
}

const routeStopsByIdCache = new WeakMap<KmbStopSearchItem[], Map<string, KmbStopSearchItem>>()

export function getRouteStopsByIdCached(
  allStops: KmbStopSearchItem[]
): Map<string, KmbStopSearchItem> {
  const cached = routeStopsByIdCache.get(allStops)
  if (cached) return cached
  const map = new Map(allStops.map((stop) => [stop.stopId, stop]))
  routeStopsByIdCache.set(allStops, map)
  return map
}

const routeSearchCache = new WeakMap<
  object,
  {
    routeStops: KmbRouteStopLite[]
    stopsById: Map<string, KmbStopSearchItem>
    preferred: string | null | undefined
    index: RouteSearchEntry[]
  }
>()

export function getRouteSearchIndexCached(
  routes: KmbRouteInfoLite[],
  routeStops: KmbRouteStopLite[],
  stopsById: Map<string, KmbStopSearchItem>,
  preferred: string | null | undefined
): RouteSearchEntry[] {
  const cached = routeSearchCache.get(routes)
  if (
    cached &&
    cached.routeStops === routeStops &&
    cached.stopsById === stopsById &&
    cached.preferred === preferred
  ) {
    return cached.index
  }
  const index = buildRouteSearchIndex(routes, routeStops, stopsById, {
    preferredJointOperator: preferred,
  })
  routeSearchCache.set(routes, { routeStops, stopsById, preferred, index })
  return index
}

let routePrefetchInFlight: Promise<void> | null = null

/**
 * Warm the routes view's search index in time-sliced chunks after the ETA DB
 * index is ready. First opening of Routes then does not hold the main thread
 * while the bottom-nav pill and pane transition are animating.
 */
export function prefetchRouteSearchIndex(preferred?: string | null): Promise<void> {
  if (routePrefetchInFlight) return routePrefetchInFlight
  const effectivePreferred = preferred ?? null
  routePrefetchInFlight = (async () => {
    try {
      const [rawRoutes, stops, routeStops] = await Promise.all([
        fetchKmbRoutes(),
        fetchKmbStops(),
        fetchKmbRouteStops(),
      ])
      const routes = mapRouteListCached(rawRoutes)
      const stopsById = getRouteStopsByIdCached(stops)
      const cached = routeSearchCache.get(routes)
      if (
        cached &&
        cached.routeStops === routeStops &&
        cached.stopsById === stopsById &&
        cached.preferred === effectivePreferred
      ) {
        return
      }
      const index = await buildRouteSearchIndexAsync(routes, routeStops, stopsById, {
        preferredJointOperator: effectivePreferred,
      })
      routeSearchCache.set(routes, {
        routeStops,
        stopsById,
        preferred: effectivePreferred,
        index,
      })
    } finally {
      routePrefetchInFlight = null
    }
  })()
  return routePrefetchInFlight
}
