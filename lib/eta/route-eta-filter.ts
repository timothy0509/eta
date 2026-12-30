import type { AppCompany } from '@/lib/eta/companies'
import { resolveAppCompany } from '@/lib/eta/companies'

import type { KmbEtaEntryWithLeg } from '@/lib/eta/direct/kmb'
import { routeVariantKey, variantKeyMatches } from '@/lib/eta/eta-db-index'

/** Minimal variant identity for post-fetch ETA filtering in route views. */
export type RouteVariantRef = {
  co: AppCompany
  route: string
  bound: string
  serviceType: string
  gtfsId: string
  jointVariantKey: string
}

function legForStopSeq(seq: number, stopSeqs: readonly number[]): 'A' | 'B' | null {
  const unique = Array.from(new Set(stopSeqs)).sort((a, b) => a - b)
  if (unique.length < 2) return null
  const first = unique[0]!
  const last = unique[unique.length - 1]!
  return Math.abs(seq - first) <= Math.abs(seq - last) ? 'A' : 'B'
}

/**
 * Keep the ETAs that belong to one occurrence of a stop. Circular routes
 * list the first stop again at the end, so the stop-eta response holds both
 * the departing and the arriving buses under the same stop id. Split them
 * by the occurrence's sequence, matching stop mode's leg resolution.
 */
export function filterStopEtasForOccurrence(
  entries: KmbEtaEntryWithLeg[],
  occurrenceSeq: number,
  stopSeqs: readonly number[]
): KmbEtaEntryWithLeg[] {
  if (entries.length === 0) return entries
  const occurrenceLeg = legForStopSeq(occurrenceSeq, stopSeqs)
  if (!occurrenceLeg) return entries
  return entries.filter(
    (entry) => (entry.leg ?? legForStopSeq(entry.seq, stopSeqs)) === occurrenceLeg
  )
}

/**
 * Keep only the ETAs that belong to the selected route variant.
 *
 * Joint variants match on the shared jointVariantKey across operators.
 * Single-operator variants match with variantKeyMatches, which tolerates a
 * missing gtfsId on either side: official KMB stop-eta rows carry none
 * while the index variant does. Two different non-empty gtfsIds never
 * match, so same-number routes in different regions stay separate.
 */
export function filterRouteStopEtas(
  entries: KmbEtaEntryWithLeg[],
  variant: RouteVariantRef
): KmbEtaEntryWithLeg[] {
  if (!entries.length) return []
  const jointKey = String(variant.jointVariantKey ?? '').trim()
  if (jointKey) {
    return entries.filter((eta) => String(eta.jointVariantKey ?? '').trim() === jointKey)
  }
  const filterKey = routeVariantKey({
    co: variant.co,
    route: variant.route,
    bound: variant.bound,
    serviceType: variant.serviceType,
    gtfsId: variant.gtfsId,
  })
  return entries.filter((eta) => {
    const entryKey = routeVariantKey({
      co: resolveAppCompany(eta.co, eta.route),
      route: (eta.route ?? '').toUpperCase(),
      bound: eta.dir,
      serviceType: String(eta.service_type),
      gtfsId: eta.gtfsId,
    })
    return variantKeyMatches(filterKey, entryKey)
  })
}
