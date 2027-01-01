import type { Company } from 'hk-bus-eta'

import type { KmbEtaEntryWithLeg } from '@/lib/eta/client'
import { resolveAppCompany } from '@/lib/eta/companies'
import {
  jointVariantKeyMatchesFilter,
  parseVariantKey,
  routeVariantKey,
  variantKeyMatches,
} from '@/lib/eta/eta-db-index'

export type ViewEntry = {
  id: string
  stopIds: string[]
  /** Fallback label when the stop list has not loaded yet. */
  title?: string
  /** Route-number text filter, e.g. "968, 968X". */
  route?: string
  /** Exact direction variant filter; wins over `route` when present. */
  entries?: { variantKey: string }[]
}

export type ViewDisplayMode = 'grouped' | 'flat'

export type BoardView = {
  id: string
  name: string
  entries: ViewEntry[]
  /** Defaults to grouped when omitted. */
  displayMode?: ViewDisplayMode
  /** User-arranged stop order for grouped mode. */
  stopOrder?: string[]
}

export function viewDisplayMode(view: Pick<BoardView, 'displayMode'>): ViewDisplayMode {
  return view.displayMode === 'flat' ? 'flat' : 'grouped'
}

export type ViewRouteBadge = {
  route: string
  co: string
}

const naturalCollator = new Intl.Collator(undefined, { numeric: true })

function cleanStopIds(stopIds: readonly string[]): string[] {
  const seen = new Set<string>()
  const cleaned: string[] = []
  for (const raw of stopIds) {
    const id = String(raw ?? '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    cleaned.push(id)
  }
  return cleaned
}

export function viewEntryFilterToken(
  route?: string,
  entries?: readonly { variantKey: string }[]
): string {
  const keys = (entries ?? [])
    .map((entry) => entry.variantKey.trim())
    .filter(Boolean)
    .sort()
  if (keys.length) return `adv:${keys.join('~')}`
  return route?.trim() || '__all__'
}

/** Stable id for a route-stop combo, used for dedupe inside a View. */
export function makeViewEntryId(
  stopIds: readonly string[],
  route?: string,
  entries?: readonly { variantKey: string }[]
): string {
  return `${cleanStopIds(stopIds).join(',')}:${viewEntryFilterToken(route, entries)}`
}

export function createViewEntry(input: {
  stopIds: readonly string[]
  title?: string
  route?: string
  entries?: readonly { variantKey: string }[]
}): ViewEntry | null {
  const stopIds = cleanStopIds(input.stopIds)
  if (stopIds.length === 0) return null
  const route = input.route?.trim() || undefined
  const entries = (input.entries ?? [])
    .map((entry) => ({ variantKey: entry.variantKey.trim() }))
    .filter((entry) => entry.variantKey.length > 0)
  const title = input.title?.trim() || undefined
  return {
    id: makeViewEntryId(stopIds, route, entries),
    stopIds,
    ...(title ? { title } : {}),
    ...(route ? { route } : {}),
    ...(entries.length ? { entries } : {}),
  }
}

/** Unique stop ids referenced by a View's route-stop combos, in entry order. */
export function collectViewStopIds(entries: readonly ViewEntry[]): string[] {
  return cleanStopIds(entries.flatMap((entry) => entry.stopIds))
}

/** Route badges shown for a View entry's selected filter. */
export function getViewEntryRouteBadges(entry: ViewEntry): ViewRouteBadge[] {
  const byKey = new Map<string, ViewRouteBadge>()
  const entries = entry.entries ?? []
  if (entries.length > 0) {
    for (const item of entries) {
      const parsed = parseVariantKey(item.variantKey)
      if (!parsed.route) continue
      const co = parsed.co || 'kmb'
      byKey.set(`${co}|${parsed.route.toUpperCase()}`, { route: parsed.route, co })
    }
  } else {
    const routes = (entry.route ?? '')
      .split(',')
      .map((route) => route.trim())
      .filter(Boolean)
    for (const route of routes) {
      const upper = route.toUpperCase()
      byKey.set(`kmb|${upper}`, { route: upper, co: resolveAppCompany('kmb', route) })
    }
  }
  return Array.from(byKey.values()).sort(
    (a, b) => naturalCollator.compare(a.route, b.route) || a.co.localeCompare(b.co)
  )
}

function etaMatchesEntryFilter(eta: KmbEtaEntryWithLeg, entry: ViewEntry): boolean {
  const variantKeys = (entry.entries ?? []).map((item) => item.variantKey.trim()).filter(Boolean)
  if (variantKeys.length > 0) {
    const etaKey = routeVariantKey({
      co: String(eta.co ?? 'kmb') as Company,
      route: (eta.route ?? '').toUpperCase(),
      bound: eta.dir,
      serviceType: String(eta.service_type),
      gtfsId: eta.gtfsId,
    })
    return variantKeys.some(
      (filterKey) =>
        variantKeyMatches(filterKey, etaKey) ||
        (String(eta.jointVariantKey ?? '').trim() !== '' &&
          jointVariantKeyMatchesFilter(filterKey, {
            route: eta.route,
            serviceType: eta.service_type,
            gtfsId: eta.gtfsId,
          }))
    )
  }

  const routes = (entry.route ?? '')
    .split(',')
    .map((route) => route.trim().toUpperCase())
    .filter(Boolean)
  if (routes.length > 0) {
    return routes.includes((eta.route ?? '').toUpperCase())
  }
  return true
}

/**
 * ETAs at one stop allowed by the View's entries that reference that stop.
 * Entries union together, so two combos at the same stop show both routes.
 */
export function filterViewStopEtas(
  entries: readonly ViewEntry[],
  stopId: string,
  etas: readonly KmbEtaEntryWithLeg[]
): KmbEtaEntryWithLeg[] {
  const relevant = entries.filter((entry) => entry.stopIds.includes(stopId))
  if (relevant.length === 0 || etas.length === 0) return []
  return etas.filter((eta) => relevant.some((entry) => etaMatchesEntryFilter(eta, entry)))
}

type EtaLikeGroup = {
  key: string
  hasEta?: boolean
  items: readonly { eta?: string }[]
}

function earliestEtaMs(items: readonly { eta?: string }[]): number {
  let earliest = Number.POSITIVE_INFINITY
  for (const item of items) {
    if (!item.eta) continue
    const parsed = Date.parse(item.eta)
    if (Number.isNaN(parsed)) continue
    if (parsed < earliest) earliest = parsed
  }
  return earliest
}

export function earliestGroupEtaMs(group: EtaLikeGroup): number {
  return earliestEtaMs(group.items)
}

/** Live groups sorted by their next departure; no-ETA groups keep route order. */
export function sortGroupsBySoonest<T extends EtaLikeGroup>(groups: readonly T[]): T[] {
  return groups
    .map((group, index) => ({ group, index, time: earliestGroupEtaMs(group) }))
    .sort((a, b) => {
      const aLive = Number.isFinite(a.time)
      const bLive = Number.isFinite(b.time)
      if (aLive && bLive) {
        if (a.time !== b.time) return a.time - b.time
        return naturalCollator.compare(a.group.key, b.group.key) || a.index - b.index
      }
      if (aLive !== bLive) return aLive ? -1 : 1
      return a.index - b.index
    })
    .map((item) => item.group)
}

/**
 * Effective custom stop order: saved positions first, then any stops added
 * after the order was saved appended in their current order.
 */
export function resolveViewStopOrder(
  view: Pick<BoardView, 'stopOrder'>,
  stopIds: readonly string[]
): string[] {
  const stopSet = new Set(stopIds)
  const seen = new Set<string>()
  const order: string[] = []
  for (const raw of view.stopOrder ?? []) {
    const id = String(raw ?? '').trim()
    if (!id || !stopSet.has(id) || seen.has(id)) continue
    seen.add(id)
    order.push(id)
  }
  for (const id of stopIds) {
    if (seen.has(id)) continue
    seen.add(id)
    order.push(id)
  }
  return order
}

/**
 * Grouped-mode section order for a view. Stops use the saved user order;
 * stops that were not in it yet append in their current order.
 */
export function orderViewStopSections<
  T extends { stopId: string; groups: readonly EtaLikeGroup[] },
>(sections: readonly T[], view: Pick<BoardView, 'stopOrder'>, stopIds: readonly string[]): T[] {
  const order = resolveViewStopOrder(view, stopIds)
  const indexById = new Map(order.map((id, index) => [id, index]))
  return sections
    .map((section, index) => ({ section, index }))
    .sort((a, b) => {
      const aIndex = indexById.get(a.section.stopId) ?? order.length + a.index
      const bIndex = indexById.get(b.section.stopId) ?? order.length + b.index
      return aIndex - bIndex || a.index - b.index
    })
    .map((item) => item.section)
}
