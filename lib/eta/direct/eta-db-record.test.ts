import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ETA_DB_CACHE_KEY, ETA_DB_INDEX_KEY } from '@/lib/eta/cache/keys'

const idbGet = vi.fn()
const idbSet = vi.fn(async () => {})
const idbDelete = vi.fn(async () => true)
const getEtaDbSnapshot = vi.fn()
const loadJointRoutes = vi.fn(async () => null)

vi.mock('@/lib/eta/cache/idb', () => ({ idbGet, idbSet, idbDelete }))
vi.mock('@/lib/eta/direct/eta-db-list', () => ({ getEtaDbSnapshot }))
vi.mock('@/lib/eta/joint-routes', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/eta/joint-routes')>()
  return { ...original, loadJointRoutes }
})
vi.mock('hk-bus-eta', () => ({ fetchEtas: vi.fn() }))

describe('getEtaDbRecord dedupe', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    idbGet.mockResolvedValue(null)
    getEtaDbSnapshot.mockImplementation(async () => {
      // Yield once so both callers are in flight together.
      await Promise.resolve()
      return { db: {} as never, md5: 'test-md5', fetchedAt: Date.now() }
    })
  })

  it('reads IndexedDB once for concurrent cold callers', async () => {
    const { getEtaDbCached } = await import('./eta-db')

    const [a, b] = await Promise.all([getEtaDbCached(), getEtaDbCached()])

    expect(a).toBe(b)
    // One record read plus one md5 read, not two of each.
    expect(idbGet).toHaveBeenCalledTimes(2)
    expect(getEtaDbSnapshot).toHaveBeenCalledTimes(1)
  })

  it('serves the memory cache after the first load', async () => {
    const { getEtaDbCached } = await import('./eta-db')

    await getEtaDbCached()
    await getEtaDbCached()

    expect(idbGet).toHaveBeenCalledTimes(2)
    expect(getEtaDbSnapshot).toHaveBeenCalledTimes(1)
  })
})

describe('getEtaDbIndexes cache', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
  })

  it('builds indexes from the raw ETA DB and drops the legacy serialized index', async () => {
    const now = Date.now()
    const db = {
      holidays: [],
      routeList: {},
      stopList: {},
      stopMap: {},
      serviceDayMap: {},
    }
    idbGet.mockImplementation(async (key: string) => {
      if (key === ETA_DB_CACHE_KEY) {
        return {
          value: { db, md5: 'md5-1', fetchedAt: now },
          createdAt: now,
          expiresAt: now + 60_000,
        }
      }
      if (key === 'hk-bus-eta:md5') {
        return { value: 'md5-1', createdAt: now, expiresAt: now + 60_000 }
      }
      throw new Error(`unexpected IDB read ${key}`)
    })

    const { getEtaDbIndexes } = await import('./eta-db')
    const indexes = await getEtaDbIndexes()

    expect(indexes.kmbStops).toEqual([])
    expect(idbGet).not.toHaveBeenCalledWith(ETA_DB_INDEX_KEY)
    expect(idbDelete).toHaveBeenCalledWith(ETA_DB_INDEX_KEY)
  })
})
