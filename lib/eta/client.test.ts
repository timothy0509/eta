import { beforeEach, describe, expect, it, vi } from 'vitest'

import { idbDelete } from '@/lib/eta/cache/idb'
import { KMB_ROUTES_MAPPED_CACHE_KEY, KMB_STOPS_MAPPED_CACHE_KEY } from '@/lib/eta/cache/keys'
import {
  fetchKmbRouteInfo,
  fetchKmbRoutes,
  fetchKmbRouteStops,
  fetchKmbStopEtas,
  fetchKmbStops,
  fetchLrtEtasForStop,
} from './client'
import {
  fetchKmbStopEtas as fetchKmbStopEtasDirect,
  getKmbRouteInfo,
  getKmbRouteList,
  type KmbStopEtasResponse as DirectKmbStopEtasResponse,
} from '@/lib/eta/direct/kmb'
import {
  fetchLrtEtasForStop as fetchLrtEtasForStopDirect,
  getEtaDbIndexes,
  listKmbRouteStops,
  listKmbStops,
} from '@/lib/eta/direct/eta-db'
import { getCachedValue } from '@/lib/eta/direct/shared'

vi.mock('@/lib/eta/direct/kmb', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/eta/direct/kmb')>()
  return {
    ...original,
    getKmbRouteInfo: vi.fn(),
    getKmbRouteList: vi.fn(),
    fetchKmbStopEtas: vi.fn(),
  }
})

vi.mock('@/lib/eta/direct/eta-db', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/eta/direct/eta-db')>()
  return {
    ...original,
    fetchLrtEtasForStop: vi.fn(),
    getEtaDbIndexes: vi.fn(),
    listKmbStops: vi.fn(),
    listKmbRouteStops: vi.fn(),
  }
})

vi.mock('@/lib/eta/direct/shared', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/eta/direct/shared')>()
  return { ...original, getCachedValue: vi.fn() }
})

const mockGetEtaDbIndexes = vi.mocked(getEtaDbIndexes)
const mockListKmbStops = vi.mocked(listKmbStops)
const mockListKmbRouteStops = vi.mocked(listKmbRouteStops)
const mockGetKmbRouteInfo = vi.mocked(getKmbRouteInfo)
const mockGetKmbRouteList = vi.mocked(getKmbRouteList)
const mockFetchKmbStopEtasDirect = vi.mocked(fetchKmbStopEtasDirect)
const mockFetchLrtEtasForStopDirect = vi.mocked(fetchLrtEtasForStopDirect)
const mockGetCachedValue = vi.mocked(getCachedValue)

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function emptyStopEtas(): DirectKmbStopEtasResponse {
  return { byStopId: {}, errors: [], cached: 0, fetched: 1 }
}

async function clearMappedKeys() {
  await Promise.all(
    [KMB_STOPS_MAPPED_CACHE_KEY, KMB_ROUTES_MAPPED_CACHE_KEY].map((key) =>
      idbDelete(key).catch(() => false)
    )
  )
}

describe('fetchKmbStops', () => {
  beforeEach(async () => {
    mockGetEtaDbIndexes.mockReset()
    mockListKmbStops.mockReset()
    mockGetCachedValue.mockReset()
    await clearMappedKeys()
    mockGetCachedValue.mockImplementation(async ({ fetcher }) => ({
      value: await (fetcher as () => Promise<never>)(),
      cached: false,
      stale: false,
      ageMs: null,
    }))
  })

  it('serves stops through the persisted mapped-list cache', async () => {
    mockListKmbStops.mockResolvedValue([
      {
        stopId: 'A',
        nameEn: 'Central',
        nameTc: '中環',
        nameSc: '中环',
        lat: 22.28,
        lng: 114.15,
        isKmb: true,
      },
    ])

    const stops = await fetchKmbStops()

    expect(stops).toMatchObject([{ stopId: 'A', isKmb: true }])
    expect(mockGetCachedValue).toHaveBeenCalledWith(
      expect.objectContaining({
        key: KMB_STOPS_MAPPED_CACHE_KEY,
        policyKey: 'kmbStaticList',
      })
    )
  })

  it('returns cached stops without waiting for the index warm-up', async () => {
    const cachedStops = [
      {
        stopId: 'A',
        nameEn: 'Central',
        nameTc: '中環',
        nameSc: '中环',
        lat: 22.28,
        lng: 114.15,
        isKmb: true,
      },
    ]
    mockGetCachedValue.mockResolvedValue({
      value: cachedStops,
      cached: true,
      stale: false,
      ageMs: null,
    })
    const warm = deferred<never>()
    mockGetEtaDbIndexes.mockReturnValue(warm.promise)

    const stops = await fetchKmbStops()

    expect(stops).toBe(cachedStops)
    expect(mockGetEtaDbIndexes).toHaveBeenCalledTimes(1)
    warm.reject(new Error('index failed'))
    await Promise.resolve()
  })
})

describe('fetchKmbRouteStops', () => {
  beforeEach(() => {
    mockListKmbRouteStops.mockReset()
  })

  it('returns the indexed route-stop rows directly without a second cache layer', async () => {
    mockListKmbRouteStops.mockResolvedValue([
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 3,
        stopId: 'S1',
        gtfsId: '',
        region: '',
      },
    ])

    const stops = await fetchKmbRouteStops()

    expect(stops).toMatchObject([{ route: '1A', seq: 3, stopId: 'S1' }])
    expect(mockListKmbRouteStops).toHaveBeenCalledTimes(1)
  })
})

describe('fetchKmbRoutes', () => {
  beforeEach(async () => {
    mockGetKmbRouteList.mockReset()
    mockGetCachedValue.mockReset()
    await clearMappedKeys()
    mockGetCachedValue.mockImplementation(async ({ fetcher }) => ({
      value: await (fetcher as () => Promise<never>)(),
      cached: false,
      stale: false,
      ageMs: null,
    }))
  })

  it('routes through the mapped-keys cache with the static-list policy', async () => {
    mockGetKmbRouteList.mockResolvedValue([])

    await fetchKmbRoutes()

    expect(mockGetKmbRouteList).toHaveBeenCalledTimes(1)
    expect(mockGetCachedValue).toHaveBeenCalledWith(
      expect.objectContaining({
        key: KMB_ROUTES_MAPPED_CACHE_KEY,
        policyKey: 'kmbStaticList',
      })
    )
  })
})

describe('fetchKmbStopEtas dedupe abort handling', () => {
  beforeEach(() => {
    mockFetchKmbStopEtasDirect.mockReset()
  })

  it('joined caller recovers with its own fetch when the originator aborts', async () => {
    const first = deferred<DirectKmbStopEtasResponse>()
    mockFetchKmbStopEtasDirect.mockReturnValueOnce(first.promise)
    const recovered = emptyStopEtas()
    mockFetchKmbStopEtasDirect.mockResolvedValue(recovered)

    const controllerA = new AbortController()
    const promiseA = fetchKmbStopEtas(['SJOIN1'], { signal: controllerA.signal })
    const controllerB = new AbortController()
    const promiseB = fetchKmbStopEtas(['SJOIN1'], { signal: controllerB.signal })
    const assertA = expect(promiseA).rejects.toMatchObject({ name: 'AbortError' })
    const assertB = expect(promiseB).resolves.toEqual(recovered)

    controllerA.abort()
    first.reject(new DOMException('The operation was aborted.', 'AbortError'))

    await assertA
    await assertB
    expect(mockFetchKmbStopEtasDirect).toHaveBeenCalledTimes(2)
  })

  it('genuine errors propagate to joined callers without refetching', async () => {
    const first = deferred<DirectKmbStopEtasResponse>()
    mockFetchKmbStopEtasDirect.mockReturnValueOnce(first.promise)

    const promiseA = fetchKmbStopEtas(['SJOIN2'], { signal: new AbortController().signal })
    const promiseB = fetchKmbStopEtas(['SJOIN2'], { signal: new AbortController().signal })
    const assertA = expect(promiseA).rejects.toThrow('boom')
    const assertB = expect(promiseB).rejects.toThrow('boom')

    first.reject(new Error('boom'))

    await assertA
    await assertB
    expect(mockFetchKmbStopEtasDirect).toHaveBeenCalledTimes(1)
  })

  it('joined caller abort still rejects locally without disturbing the originator', async () => {
    const done = emptyStopEtas()
    mockFetchKmbStopEtasDirect.mockResolvedValue(done)

    const controllerA = new AbortController()
    const promiseA = fetchKmbStopEtas(['SJOIN3'], { signal: controllerA.signal })
    const controllerB = new AbortController()
    const promiseB = fetchKmbStopEtas(['SJOIN3'], { signal: controllerB.signal })
    const assertB = expect(promiseB).rejects.toMatchObject({ name: 'AbortError' })

    controllerB.abort()

    await assertB
    await expect(promiseA).resolves.toEqual(done)
    expect(mockFetchKmbStopEtasDirect).toHaveBeenCalledTimes(1)
  })
})

describe('fetchKmbRouteInfo abort signal', () => {
  beforeEach(() => {
    mockGetKmbRouteInfo.mockReset()
  })

  it('rejects with AbortError without calling getKmbRouteInfo when already aborted', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      fetchKmbRouteInfo({
        route: '1A',
        direction: 'O',
        serviceType: '1',
        signal: controller.signal,
      })
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(mockGetKmbRouteInfo).not.toHaveBeenCalled()
  })

  it('forwards the signal to getKmbRouteInfo', async () => {
    mockGetKmbRouteInfo.mockResolvedValue({
      co: 'kmb',
      route: '1A',
      bound: 'O',
      service_type: '1',
      gtfsId: '',
      region: '',
      orig_en: 'O',
      orig_tc: 'O',
      orig_sc: 'O',
      dest_en: 'D',
      dest_tc: 'D',
      dest_sc: 'D',
    })
    const controller = new AbortController()

    await fetchKmbRouteInfo({
      route: '1A',
      direction: 'O',
      serviceType: '1',
      signal: controller.signal,
    })

    expect(mockGetKmbRouteInfo).toHaveBeenCalledWith(
      expect.objectContaining({ signal: controller.signal })
    )
  })
})

describe('fetchLrtEtasForStop abort signal', () => {
  beforeEach(() => {
    mockFetchLrtEtasForStopDirect.mockReset()
  })

  it('rejects with AbortError without calling the direct fetcher when already aborted', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      fetchLrtEtasForStop(
        { route: '505', bound: 'O', serviceType: '1', stationId: '1', language: 'tc' },
        { signal: controller.signal }
      )
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(mockFetchLrtEtasForStopDirect).not.toHaveBeenCalled()
  })

  it('forwards the signal to the direct fetcher', async () => {
    mockFetchLrtEtasForStopDirect.mockResolvedValue([])
    const controller = new AbortController()

    await fetchLrtEtasForStop(
      { route: '505', bound: 'O', serviceType: '1', stationId: '1', language: 'tc' },
      { signal: controller.signal }
    )

    expect(mockFetchLrtEtasForStopDirect).toHaveBeenCalledWith(
      expect.objectContaining({ signal: controller.signal })
    )
  })
})
