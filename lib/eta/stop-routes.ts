import { normalizeStopOrderCompany, type StopOrderCompany } from '@/lib/eta/companies'
import { pickPrimaryOperator } from '@/lib/eta/eta-db-index'

/** One route serving a stop, with the operator that picks its badge color. */
export type StopRouteBadge = {
  route: string
  co: string
}

type RouteStopRow = {
  stopId?: string | null
  route?: string | null
  co?: string | null
}

/** Max badges shown on a stop row. More than this collapses to 4 + a +N pill. */
const MAX_STOP_ROUTE_BADGES = 5

/** Visible badges when the list overflows; the rest fold into the +N pill. */
const MAX_VISIBLE_BEFORE_OVERFLOW = 4

// One shared collator. Calling String.localeCompare with an options object
// rebuilds collation data on every comparison, which made sorting the badge
// lists the single hottest function during startup.
const badgeCollator = new Intl.Collator('en', { numeric: true })

function compareBadges(a: StopRouteBadge, b: StopRouteBadge): number {
  return badgeCollator.compare(a.route, b.route) || badgeCollator.compare(a.co, b.co)
}

/**
 * Build a stopId -> distinct routes index from the route-stop table.
 * One pass over the rows. Distinct by route number: variants that differ
 * only by bound, service type, or region collapse into one badge, and a
 * route served by several operators keeps the primary one for coloring.
 * Each list is sorted for stable display. The returned Map is the cache:
 * build it once per route-stop load and reuse it for every keystroke.
 */
export function buildStopRoutesIndex(
  rows: RouteStopRow[],
  preferred?: string | null
): Map<string, StopRouteBadge[]> {
  // Most stop/route pairs are served by one operator, so keep a plain string
  // until a second operator shows up. That avoids allocating a Set per pair
  // across ~78k route-stop rows.
  const operatorsByStopRoute = new Map<string, Map<string, string | string[]>>()
  for (const row of rows) {
    const stopId = String(row.stopId ?? '').trim()
    const route = String(row.route ?? '')
      .trim()
      .toUpperCase()
    if (!stopId || !route) continue
    const co =
      String(row.co ?? 'kmb')
        .trim()
        .toLowerCase() || 'kmb'
    let byRoute = operatorsByStopRoute.get(stopId)
    if (!byRoute) {
      byRoute = new Map()
      operatorsByStopRoute.set(stopId, byRoute)
    }
    const existing = byRoute.get(route)
    if (existing === undefined) {
      byRoute.set(route, co)
    } else if (typeof existing === 'string') {
      if (existing !== co) byRoute.set(route, [existing, co])
    } else if (!existing.includes(co)) {
      existing.push(co)
    }
  }

  const out = new Map<string, StopRouteBadge[]>()
  for (const [stopId, byRoute] of operatorsByStopRoute) {
    const badges: StopRouteBadge[] = []
    for (const [route, operators] of byRoute) {
      badges.push({
        route,
        co: typeof operators === 'string' ? operators : pickPrimaryOperator(operators, preferred),
      })
    }
    if (badges.length > 1) badges.sort(compareBadges)
    out.set(stopId, badges)
  }
  return out
}

/**
 * Build a stopId -> companies index from the route-stop table. Unlike the
 * badge index (which collapses a jointly served route to its primary
 * operator), this keeps the operator that actually owns each stop row, so a
 * stop can be prioritised for its own company even when its only route is
 * jointly operated.
 */
export function buildStopCompaniesIndex(rows: RouteStopRow[]): Map<string, StopOrderCompany[]> {
  const companiesByStop = new Map<string, StopOrderCompany | StopOrderCompany[]>()
  for (const row of rows) {
    const stopId = String(row.stopId ?? '').trim()
    if (!stopId) continue
    const co = normalizeStopOrderCompany(row.co ?? 'kmb')
    if (!co) continue
    const existing = companiesByStop.get(stopId)
    if (existing === undefined) {
      companiesByStop.set(stopId, co)
    } else if (typeof existing === 'string') {
      if (existing !== co) companiesByStop.set(stopId, [existing, co])
    } else if (!existing.includes(co)) {
      existing.push(co)
    }
  }
  const out = new Map<string, StopOrderCompany[]>()
  for (const [stopId, companies] of companiesByStop) {
    out.set(stopId, typeof companies === 'string' ? [companies] : companies.sort())
  }
  return out
}

/**
 * Union the badge lists of several stops (sequential-code groups share one
 * row). Distinct by route number, sorted. Cheap: groups hold a few stops
 * with a few dozen variants at most, so call it per rendered row.
 */
export function getRoutesForStopIds(
  index: Map<string, StopRouteBadge[]>,
  stopIds: string[],
  preferred?: string | null
): StopRouteBadge[] {
  const byRoute = new Map<string, StopRouteBadge>()
  for (const stopId of stopIds) {
    const badges = index.get(stopId)
    if (!badges) continue
    for (const badge of badges) {
      const existing = byRoute.get(badge.route)
      if (!existing) {
        byRoute.set(badge.route, badge)
        continue
      }
      if (existing.co !== badge.co) {
        byRoute.set(badge.route, {
          route: badge.route,
          co: pickPrimaryOperator([existing.co, badge.co], preferred),
        })
      }
    }
  }
  return Array.from(byRoute.values()).sort(compareBadges)
}

/**
 * Split a badge list for display: up to 5 badges, or the first 4 plus an
 * overflow count when there are more than 5.
 */
export function sliceStopRoutesForDisplay(routes: StopRouteBadge[]): {
  visible: StopRouteBadge[]
  overflow: number
} {
  if (routes.length <= MAX_STOP_ROUTE_BADGES) return { visible: routes, overflow: 0 }
  return {
    visible: routes.slice(0, MAX_VISIBLE_BEFORE_OVERFLOW),
    overflow: routes.length - MAX_VISIBLE_BEFORE_OVERFLOW,
  }
}
