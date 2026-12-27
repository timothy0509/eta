export type CachePolicy = {
  ttlMs: number
  maxStaleMs?: number
  persist?: boolean
}

export type CacheEntryMeta = {
  createdAt: number
  expiresAt: number
}

export const CACHE_POLICIES = {
  // Live ETA responses stay fresh across the 15s and 10s poll options so
  // repeat polls are served from memory instead of upstream.
  // maxStaleMs matches the UI stale thresholds in lib/eta/stale.ts so a
  // failed refresh can still show stale data rather than erroring.
  kmbStopEta: { ttlMs: 30_000, maxStaleMs: 60_000, persist: false },
  mtrSchedule: { ttlMs: 30_000, maxStaleMs: 90_000, persist: false },
  lrtSchedule: { ttlMs: 30_000, maxStaleMs: 90_000, persist: false },
  lrtRouteEta: { ttlMs: 30_000, maxStaleMs: 90_000, persist: false },
  // Light Rail route list carved out of the shared ETA DB indexes (issue
  // #152). Fresh for a day; long stale window because the list only changes
  // with dataset releases, and a stale copy keeps the LRT routes tab usable
  // while the heavy index rebuild revalidates in the background.
  lrtRoutes: {
    ttlMs: 24 * 60 * 60 * 1000,
    maxStaleMs: 30 * 24 * 60 * 60 * 1000,
    persist: true,
  },
  etaDb: { ttlMs: 24 * 60 * 60 * 1000, persist: true },
  kmbStaticList: { ttlMs: 24 * 60 * 60 * 1000, persist: true },
  // Route notices change a few times a day, not every minute. The proxy
  // caches upstream reads per route so repeat opens and route switching do
  // not hammer the KMB notice endpoint.
  routeNotices: { ttlMs: 5 * 60 * 1000, maxStaleMs: 10 * 60 * 1000, persist: false },
  kmbRouteGeometry: {
    ttlMs: 30 * 24 * 60 * 60 * 1000,
    maxStaleMs: 90 * 24 * 60 * 60 * 1000,
    persist: true,
  },
  // Prebuilt route waypoint geometry from hkbus.github.io; static dataset
  // files keyed by gtfsId, so they change with dataset releases, not ETAs.
  routeWaypoints: {
    ttlMs: 30 * 24 * 60 * 60 * 1000,
    maxStaleMs: 90 * 24 * 60 * 60 * 1000,
    persist: true,
  },
} as const satisfies Record<string, CachePolicy>

export function createCacheMeta(ttlMs: number, now = Date.now()): CacheEntryMeta {
  return {
    createdAt: now,
    expiresAt: now + ttlMs,
  }
}

export function createMetaForPolicy(policy: CachePolicy, now = Date.now()): CacheEntryMeta {
  return createCacheMeta(policy.ttlMs, now)
}

export function isFresh(meta: CacheEntryMeta, now = Date.now()): boolean {
  return now <= meta.expiresAt
}

export function isWithinStale(meta: CacheEntryMeta, maxStaleMs: number, now = Date.now()): boolean {
  return now <= meta.expiresAt + maxStaleMs
}
