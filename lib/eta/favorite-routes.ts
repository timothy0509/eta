import { resolveAppCompany } from '@/lib/eta/companies'
import { parseVariantKey } from '@/lib/eta/eta-db-index'
import {
  buildStopRoutesIndex,
  getRoutesForStopIds,
  type StopRouteBadge,
} from '@/lib/eta/stop-routes'
import type { FavoritesItem } from '@/lib/store'

type StopRouteRow = {
  route?: string | null
  co?: string | null
}

const LEGACY_ROUTE_COUNT_SUFFIX = /\s+\u00b7\s+\d+\s+(?:route|routes|條路線|条路线)$/

/**
 * Strip the route suffix older saves appended to stop titles. Filtered saves
 * built the suffix from the entry count or route text, so only those known
 * forms are removed.
 */
export function stripLegacyFavoriteTitleSuffix(item: FavoritesItem): string {
  if (item.mode !== 'kmb') return item.title
  if ('type' in item && item.type === 'route') return item.title
  if ('query' in item) return item.title

  const entries = 'entries' in item ? (item.entries ?? []) : []
  if (entries.length > 0) {
    return item.title.replace(LEGACY_ROUTE_COUNT_SUFFIX, '')
  }

  const route = item.route?.trim()
  if (route) {
    const suffix = ` \u00b7 ${route}`
    if (item.title.endsWith(suffix)) return item.title.slice(0, -suffix.length)
  }

  return item.title
}

/**
 * Route badges selected by a saved stop's route filter, or null when the stop
 * has no filter. Saved routes and non-bus items never carry a stop filter. A
 * contains query can still show its filter routes, but has no serving-stop
 * fallback.
 */
export function getFavoriteFilterRoutes(item: FavoritesItem): StopRouteBadge[] | null {
  if (item.mode !== 'kmb') return null
  if ('type' in item && item.type === 'route') return null

  const entries = 'entries' in item ? (item.entries ?? []) : []
  if (entries.length > 0) {
    const rows = entries.map((entry) => {
      const parsed = parseVariantKey(entry.variantKey)
      return { stopId: 'filter', route: parsed.route, co: parsed.co }
    })
    return buildStopRoutesIndex(rows).get('filter') ?? []
  }

  const routeText = (item.route ?? '').trim()
  if (routeText) {
    const rows = routeText.split(',').map((route) => ({
      stopId: 'filter',
      route,
      co: resolveAppCompany('kmb', route.trim()),
    }))
    return buildStopRoutesIndex(rows).get('filter') ?? []
  }

  return null
}

/** Stop ids addressed by a saved bus stop or grouped-stop favorite. */
export function getFavoriteStopIds(item: FavoritesItem): string[] {
  if (item.mode !== 'kmb') return []
  if ('type' in item && item.type === 'route') return []
  if ('query' in item) return []

  if ('stopId' in item) {
    const stopId = item.stopId.trim()
    return stopId ? [stopId] : []
  }

  if ('stopIds' in item) {
    return item.stopIds.map((id) => id.trim()).filter(Boolean)
  }

  return []
}

function getServingRoutes(
  item: FavoritesItem,
  stopRoutesIndex: ReadonlyMap<string, ReadonlyArray<StopRouteRow>> | null | undefined
): StopRouteBadge[] {
  const stopIds = getFavoriteStopIds(item)
  if (!stopIds.length || !stopRoutesIndex) return []

  const rows: { stopId: string; route?: string | null; co?: string | null }[] = []
  for (const stopId of stopIds) {
    for (const entry of stopRoutesIndex.get(stopId) ?? []) {
      rows.push({ stopId, route: entry.route, co: entry.co })
    }
  }

  return getRoutesForStopIds(buildStopRoutesIndex(rows), stopIds)
}

/**
 * Subtitle route badges for a saved item: the routes selected by its filter,
 * or every route serving its stop(s) when no filter is set.
 */
export function getFavoriteSubtitleRoutes(
  item: FavoritesItem,
  stopRoutesIndex: ReadonlyMap<string, ReadonlyArray<StopRouteRow>> | null | undefined
): StopRouteBadge[] {
  const filterRoutes = getFavoriteFilterRoutes(item)
  if (filterRoutes !== null) return filterRoutes
  return getServingRoutes(item, stopRoutesIndex)
}
