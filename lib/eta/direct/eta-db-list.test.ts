import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EtaDb } from 'hk-bus-eta'

import { fetchEtaDb, fetchEtaDbMd5 } from 'hk-bus-eta'
import { idbGet, idbSet } from '@/lib/eta/cache/idb'
import { ETA_DB_CACHE_KEY, ETA_DB_MD5_KEY } from '@/lib/eta/cache/keys'

const mockFetchEtaDb = vi.mocked(fetchEtaDb)
const mockFetchEtaDbMd5 = vi.mocked(fetchEtaDbMd5)
const mockIdbGet = vi.mocked(idbGet)
const mockIdbSet = vi.mocked(idbSet)

vi.mock('hk-bus-eta', () => ({
  fetchEtaDb: vi.fn(),
  fetchEtaDbMd5: vi.fn(),
}))
vi.mock('@/lib/eta/cache/idb', () => ({
  idbGet: vi.fn(),
  idbSet: vi.fn(async () => {}),
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function fakeDb(): EtaDb {
  return { version: 'test' } as unknown as EtaDb
}

async function loadModule(): Promise<typeof import('./eta-db-list')> {
  return await import('./eta-db-list')
}

describe('getEtaDbSnapshot timeout', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    mockIdbGet.mockResolvedValue(null)
    mockIdbSet.mockReset()
    mockIdbSet.mockResolvedValue(true)
    mockFetchEtaDb.mockReset()
    mockFetchEtaDbMd5.mockReset()
  })

  it('resolves and persists the snapshot when upstream answers in time', async () => {
    const { getEtaDbSnapshot } = await loadModule()
    const db = fakeDb()
    mockFetchEtaDb.mockResolvedValue(db)
    mockFetchEtaDbMd5.mockResolvedValue('md5')

    const payload = await getEtaDbSnapshot()

    expect(payload).toMatchObject({ db, md5: 'md5' })
    expect(mockIdbSet).toHaveBeenCalledWith(
      ETA_DB_CACHE_KEY,
      expect.objectContaining({ value: payload })
    )
    expect(mockIdbSet).toHaveBeenCalledWith(
      ETA_DB_MD5_KEY,
      expect.objectContaining({ value: 'md5' })
    )
  })

  it('rejects with UpstreamTimeoutError when the download stalls', async () => {
    vi.useFakeTimers()
    try {
      const { getEtaDbSnapshot } = await loadModule()
      // hk-bus-eta fetches accept no signal: a stalled download would
      // otherwise pend forever and hang every index-backed view (#152).
      mockFetchEtaDb.mockReturnValue(new Promise(() => {}))
      mockFetchEtaDbMd5.mockResolvedValue('md5')

      // The fast-network headroom is 45s; well past it the await settles.
      const assertion = expect(getEtaDbSnapshot()).rejects.toMatchObject({
        name: 'UpstreamTimeoutError',
      })
      await vi.advanceTimersByTimeAsync(60_000)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('clears the in-flight slot after a timeout so a retry can run', async () => {
    vi.useFakeTimers()
    try {
      const { getEtaDbSnapshot } = await loadModule()
      mockFetchEtaDb.mockReturnValue(new Promise(() => {}))
      mockFetchEtaDbMd5.mockResolvedValue('md5')

      const first = getEtaDbSnapshot()
      const firstAssertion = expect(first).rejects.toMatchObject({
        name: 'UpstreamTimeoutError',
      })
      await vi.advanceTimersByTimeAsync(60_000)
      await firstAssertion

      // The retry answers in time and succeeds.
      mockFetchEtaDb.mockResolvedValue(fakeDb())
      mockFetchEtaDbMd5.mockResolvedValue('md5')
      await expect(getEtaDbSnapshot()).resolves.toMatchObject({ md5: 'md5' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('gives weak networks the longer 90s snapshot deadline', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('navigator', { connection: { effectiveType: '3g' } })
      const { getEtaDbSnapshot } = await loadModule()
      mockFetchEtaDb.mockReturnValue(new Promise(() => {}))
      mockFetchEtaDbMd5.mockResolvedValue('md5')

      const pending = getEtaDbSnapshot()
      const assertion = expect(pending).rejects.toMatchObject({
        name: 'UpstreamTimeoutError',
      })

      // Past the fast-network deadline (45s): on 3g the download still
      // has its full headroom.
      await vi.advanceTimersByTimeAsync(60_000)
      const state = await Promise.race([
        pending.then(
          () => 'settled',
          () => 'settled'
        ),
        Promise.resolve('pending'),
      ])
      expect(state).toBe('pending')

      await vi.advanceTimersByTimeAsync(30_001)
      await assertion
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('dedupes concurrent cold downloads into one fetch', async () => {
    const { getEtaDbSnapshot } = await loadModule()
    const gate = deferred<EtaDb>()
    mockFetchEtaDb.mockImplementation(async () => {
      // Yield once so both callers are in flight together.
      await Promise.resolve()
      return gate.promise
    })
    mockFetchEtaDbMd5.mockResolvedValue('md5')

    const pending = [getEtaDbSnapshot(), getEtaDbSnapshot()]
    gate.resolve(fakeDb())
    const [a, b] = await Promise.all(pending)

    expect(mockFetchEtaDb).toHaveBeenCalledTimes(1)
    expect(a.md5).toBe('md5')
    expect(b.md5).toBe('md5')
  })
})
