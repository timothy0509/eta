import { CACHE_POLICIES } from '@/lib/eta/cache/policy'
import { ETA_DB_CACHE_KEY, ETA_DB_MD5_KEY } from '@/lib/eta/cache/keys'
import { idbGet, idbSet } from '@/lib/eta/cache/idb'
import { createMetaForPolicy, isFresh } from '@/lib/eta/cache/policy'
import { fetchEtaDb, fetchEtaDbMd5 } from 'hk-bus-eta'
import { isWeakNetworkConnection, withUpstreamTimeout } from '@/lib/eta/http'

import type { EtaDb } from 'hk-bus-eta'

export type EtaDbCacheValue = {
  db: EtaDb
  md5: string
  fetchedAt: number
}

let inFlightSnapshot: Promise<EtaDbCacheValue> | null = null

/**
 * The full ETA DB is a multi-MB download, so it gets more headroom than a
 * regular API call, but it stays bounded: an unbounded snapshot fetch here
 * is what left every index-backed view (LRT routes tab, issue #152) on its
 * loading state forever when the upstream stalled.
 */
function snapshotTimeoutMs(): number {
  return isWeakNetworkConnection() ? 90_000 : 45_000
}

export async function getEtaDbSnapshot(): Promise<EtaDbCacheValue> {
  const [cached, cachedMd5] = await Promise.all([
    idbGet<EtaDbCacheValue>(ETA_DB_CACHE_KEY),
    idbGet<string>(ETA_DB_MD5_KEY),
  ])

  if (cached && isFresh(cached) && cachedMd5?.value) {
    return cached.value
  }

  if (inFlightSnapshot) {
    return await inFlightSnapshot
  }

  inFlightSnapshot = (async () => {
    try {
      const [db, md5] = await Promise.all([
        withUpstreamTimeout(fetchEtaDb(), { timeoutMs: snapshotTimeoutMs() }),
        withUpstreamTimeout(fetchEtaDbMd5(), { timeoutMs: snapshotTimeoutMs() }),
      ])
      const payload = { db, md5, fetchedAt: Date.now() }
      const meta = createMetaForPolicy(CACHE_POLICIES.etaDb)
      await Promise.all([
        idbSet(ETA_DB_CACHE_KEY, { value: payload, ...meta }),
        idbSet(ETA_DB_MD5_KEY, { value: md5, ...meta }),
      ])
      return payload
    } finally {
      inFlightSnapshot = null
    }
  })()

  return await inFlightSnapshot
}
