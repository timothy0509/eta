import { getEtaDbIndexes } from '@/lib/eta/direct/eta-db'
import { markPerf, timeAsync } from '@/lib/eta/perf'
import { prefetchRouteSearchIndex } from '@/lib/eta/route-search-cache'

let prefetched = false

/**
 * Start warming the full ETA DB index after the opening animation has had a
 * chance to paint. The builder yields roughly every 4 ms so the work does not
 * hold onto a frame, and warm launches already have the stop picker painted
 * from its small cached list by the time this runs.
 */
function scheduleWarmup(callback: () => void): void {
  const start = () => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(callback, { timeout: 1500 })
    } else {
      setTimeout(callback, 0)
    }
  }
  setTimeout(start, 300)
}

function shouldDeferPrefetch(): boolean {
  if (typeof navigator === 'undefined') return false
  const connection = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }
  const net = connection.connection
  if (net?.saveData) return true
  const effectiveType = net?.effectiveType ?? ''
  return effectiveType.includes('2g')
}

export function prefetchEtaDb(preferredJointOperator?: string | null): void {
  if (prefetched) return
  // Skip early prefetch on saveData or 2G until a view actually needs it.
  if (shouldDeferPrefetch()) return
  prefetched = true

  scheduleWarmup(() => {
    markPerf('eta-db:prefetch-start')
    void timeAsync('eta-db:prefetch', () => getEtaDbIndexes())
      .then(() => {
        // Timesliced builder yields every ~4 ms, so start it right away.
        void prefetchRouteSearchIndex(preferredJointOperator).catch(() => {})
      })
      .catch(() => {
        // Prefetch failure is silent — the view will retry when it needs the index.
        prefetched = false
      })
  })
}
