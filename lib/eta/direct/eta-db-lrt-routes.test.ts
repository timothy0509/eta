import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RouteListEntry } from 'hk-bus-eta'

import type { EtaDbIndexes } from '@/lib/eta/eta-db-index'
import { LRT_ROUTES_CACHE_KEY } from '@/lib/eta/cache/keys'

const idbGet = vi.fn()
const idbSet = vi.fn(async () => {})

vi.mock('@/lib/eta/cache/idb', () => ({ idbGet, idbSet }))
vi.mock('hk-bus-eta', () => ({ fetchEtas: vi.fn() }))

function makeLrtEntry(route: string): RouteListEntry {
  return {
    route,
    co: ['lightRail'],
    bound: { lightRail: 'O' } as unknown as RouteListEntry['bound'],
    serviceType: '1',
    orig: { en: 'A', zh: 'A' },
    dest: { en: 'B', zh: 'B' },
    stops: { lightRail: ['LR1'] } as unknown as RouteListEntry['stops'],
    fares: null,
    faresHoliday: null,
    freq: null,
    jt: null,
    seq: 1,
    nlbId: '',
    gtfsId: '',
  }
}

function indexesFor(routes: RouteListEntry[]): EtaDbIndexes {
  return { lrtRoutes: routes } as unknown as EtaDbIndexes
}

function freshRecord(value: RouteListEntry[]) {
  return {
    value,
    createdAt: Date.now(),
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  }
}

function staleRecord(value: RouteListEntry[]) {
  const now = Date.now()
  return {
    value,
    createdAt: now - 25 * 60 * 60 * 1000,
    // Expired a minute ago, well within the 30-day stale window.
    expiresAt: now - 60 * 1000,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function loadModule(): Promise<typeof import('./eta-db')> {
  return await import('./eta-db')
}

describe('listLrtRoutes stale-while-revalidate', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    idbGet.mockResolvedValue(null)
  })

  it('builds on cold start, returns a copy and persists it', async () => {
    const { listLrtRoutes } = await loadModule()
    const entry = makeLrtEntry('505')
    const getIndexes = vi.fn(async () => indexesFor([entry]))

    const load = await listLrtRoutes(undefined, { getIndexes })

    expect(load.routes).toEqual([entry])
    expect(load.refreshed).toBeNull()
    // Copy, not an alias of the shared index array.
    expect(load.routes).not.toBe((await getIndexes.mock.results[0]!.value).lrtRoutes)
    expect(getIndexes).toHaveBeenCalledTimes(1)
    expect(idbSet).toHaveBeenCalledWith(
      LRT_ROUTES_CACHE_KEY,
      expect.objectContaining({ value: [entry] })
    )
  })

  it('serves the memory cache without rebuilding within the TTL', async () => {
    const { listLrtRoutes } = await loadModule()
    const getIndexes = vi.fn(async () => indexesFor([makeLrtEntry('507')]))

    await listLrtRoutes(undefined, { getIndexes })
    const second = await listLrtRoutes(undefined, { getIndexes })

    expect(getIndexes).toHaveBeenCalledTimes(1)
    expect(second.refreshed).toBeNull()
    expect(second.routes[0]!.route).toBe('507')
  })

  it('serves a fresh IDB record without rebuilding after a reload', async () => {
    const { listLrtRoutes } = await loadModule()
    const entry = makeLrtEntry('610')
    idbGet.mockResolvedValue(freshRecord([entry]))
    const getIndexes = vi.fn(async () => indexesFor([makeLrtEntry('other')]))

    const load = await listLrtRoutes(undefined, { getIndexes })

    expect(load.routes).toEqual([entry])
    expect(load.refreshed).toBeNull()
    expect(getIndexes).not.toHaveBeenCalled()
  })

  it('returns a stale copy immediately and revalidates in the background', async () => {
    const { listLrtRoutes } = await loadModule()
    const staleEntry = makeLrtEntry('505')
    const freshEntry = makeLrtEntry('505C')
    idbGet.mockResolvedValue(staleRecord([staleEntry]))
    // The rebuild hangs until the test resolves it, proving the stale copy
    // is returned without waiting on the index build.
    const gate = deferred<EtaDbIndexes>()
    const getIndexes = vi.fn(() => gate.promise)

    const load = await listLrtRoutes(undefined, { getIndexes })

    expect(load.routes).toEqual([staleEntry])
    expect(getIndexes).toHaveBeenCalledTimes(1)

    gate.resolve(indexesFor([freshEntry]))
    await expect(load.refreshed).resolves.toEqual([freshEntry])

    // The rebuilt list landed in the cache: no further rebuild needed.
    const next = await listLrtRoutes(undefined, { getIndexes })
    expect(next.routes).toEqual([freshEntry])
    expect(next.refreshed).toBeNull()
    expect(getIndexes).toHaveBeenCalledTimes(1)
  })

  it('keeps the stale copy when the background rebuild fails', async () => {
    const { listLrtRoutes } = await loadModule()
    const staleEntry = makeLrtEntry('505')
    idbGet.mockResolvedValue(staleRecord([staleEntry]))
    const getIndexes = vi.fn(async () => {
      throw new Error('index build failed')
    })

    const load = await listLrtRoutes(undefined, { getIndexes })

    expect(load.routes).toEqual([staleEntry])
    await expect(load.refreshed).rejects.toThrow('index build failed')

    // The failed rebuild is not remembered as done: the next call still
    // serves the stale copy immediately and retries the rebuild.
    const retry = await listLrtRoutes(undefined, { getIndexes })
    expect(retry.routes).toEqual([staleEntry])
    await expect(retry.refreshed).rejects.toThrow('index build failed')
    expect(getIndexes).toHaveBeenCalledTimes(2)
  })

  it('treats an IDB failure as a miss and builds from the network', async () => {
    const { listLrtRoutes } = await loadModule()
    const entry = makeLrtEntry('505')
    // Quota or private-mode IDB failures must not kill the tab: the call
    // falls through to a fresh build.
    idbGet.mockRejectedValueOnce(new Error('quota'))
    const getIndexes = vi.fn(async () => indexesFor([entry]))

    const load = await listLrtRoutes(undefined, { getIndexes })

    expect(load.routes).toEqual([entry])
    expect(getIndexes).toHaveBeenCalledTimes(1)
  })

  it('hands each caller its own array copy', async () => {
    const { listLrtRoutes } = await loadModule()
    const entry = makeLrtEntry('505')
    const getIndexes = vi.fn(async () => indexesFor([entry]))

    const first = await listLrtRoutes(undefined, { getIndexes })
    const second = await listLrtRoutes(undefined, { getIndexes })

    expect(first.routes).not.toBe(second.routes)
    // An in-place mutation of one caller's list leaves the cache intact.
    first.routes.length = 0
    const third = await listLrtRoutes(undefined, { getIndexes })
    expect(third.routes).toEqual([entry])
  })

  it('dedupes concurrent cold callers into one build', async () => {
    const { listLrtRoutes } = await loadModule()
    const entry = makeLrtEntry('55')
    let released = false
    const getIndexes = vi.fn(async () => {
      // Yield once so both callers are in flight together.
      await Promise.resolve()
      released = true
      return indexesFor([entry])
    })

    const [a, b] = await Promise.all([
      listLrtRoutes(undefined, { getIndexes }),
      listLrtRoutes(undefined, { getIndexes }),
    ])

    expect(released).toBe(true)
    expect(getIndexes).toHaveBeenCalledTimes(1)
    expect(a.routes).toEqual([entry])
    expect(b.routes).toEqual([entry])
  })

  it('rejects without building when the signal is already aborted', async () => {
    const { listLrtRoutes } = await loadModule()
    const getIndexes = vi.fn(async () => indexesFor([makeLrtEntry('505')]))
    const controller = new AbortController()
    controller.abort()

    await expect(
      listLrtRoutes({ signal: controller.signal }, { getIndexes })
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(getIndexes).not.toHaveBeenCalled()
  })

  it('aborts the cold await but lets the detached build land in the cache', async () => {
    const { listLrtRoutes } = await loadModule()
    const entry = makeLrtEntry('505')
    const gate = deferred<EtaDbIndexes>()
    const getIndexes = vi.fn(() => gate.promise)
    const controller = new AbortController()

    const pending = listLrtRoutes({ signal: controller.signal }, { getIndexes })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })

    // The shared build was not wasted: finish it and the cache goes fresh.
    gate.resolve(indexesFor([entry]))
    const next = await listLrtRoutes(undefined, { getIndexes })
    expect(next.routes).toEqual([entry])
    expect(next.refreshed).toBeNull()
    expect(getIndexes).toHaveBeenCalledTimes(1)
  })
})
