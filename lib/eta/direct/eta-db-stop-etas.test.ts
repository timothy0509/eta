import { describe, expect, it, vi } from 'vitest'
import type { Company, Eta, RouteListEntry } from 'hk-bus-eta'

import { fetchKmbEtasForStop, fetchLrtEtasForStop, type FetchKmbEtasForStopDeps } from './eta-db'
import type { EtaDbIndexes } from '@/lib/eta/eta-db-index'

function makeRouteEntry(
  overrides: Omit<Partial<RouteListEntry>, 'bound' | 'stops' | 'co'> & {
    route: string
    co: string[]
    bound: Record<string, string>
    stops?: Record<string, string[]>
  }
): RouteListEntry {
  const companies = [
    'kmb',
    'lwb',
    'nlb',
    'ctb',
    'lrtfeeder',
    'gmb',
    'lightRail',
    'mtr',
    'sunferry',
    'hkkf',
    'fortuneferry',
  ]
  const bound: Record<string, string> = Object.fromEntries(companies.map((co) => [co, 'O']))
  Object.assign(bound, overrides.bound)
  const stops: Record<string, string[]> = Object.fromEntries(companies.map((co) => [co, []]))
  Object.assign(stops, overrides.stops ?? {})
  return {
    route: overrides.route,
    co: overrides.co as Company[],
    bound: bound as unknown as RouteListEntry['bound'],
    serviceType: overrides.serviceType ?? '1',
    orig: overrides.orig ?? { en: 'A', zh: 'A' },
    dest: overrides.dest ?? { en: 'B', zh: 'B' },
    stops: stops as unknown as RouteListEntry['stops'],
    fares: overrides.fares ?? null,
    faresHoliday: overrides.faresHoliday ?? null,
    freq: overrides.freq ?? null,
    jt: overrides.jt ?? null,
    seq: overrides.seq ?? 1,
    nlbId: overrides.nlbId ?? '',
    gtfsId: overrides.gtfsId ?? '',
  }
}

function emptyIndexes(): EtaDbIndexes {
  return {
    kmbRouteListEntries: [],
    kmbStops: [],
    kmbRouteStops: [],
    mtrRoutes: [],
    lrtRoutes: [],
    stationToRouteIndex: new Map(),
    routeStopSeqIndex: new Map(),
    stopRoutesIndex: new Map(),
    routeVariantIndex: new Map(),
    regionIndex: new Map(),
    regionByVariantKey: new Map(),
  }
}

describe('fetchKmbEtasForStop joint routes', () => {
  it('merges the paired stop ETAs from the other operator into one row', async () => {
    const jointEntry = makeRouteEntry({
      route: '102',
      co: ['kmb', 'ctb'],
      bound: { kmb: 'I', ctb: 'O' },
      stops: { kmb: ['K1'], ctb: ['C1'] },
      gtfsId: '1484',
    })
    const indexes = emptyIndexes()
    const jointMeta = {
      operators: ['ctb', 'kmb'],
      jointVariantKey: 'jointv:1',
      jointGroupKey: 'jointv:1:0',
      siblingStopIds: ['C1'],
    }
    const siblingMeta = {
      operators: ['ctb', 'kmb'],
      jointVariantKey: 'jointv:1',
      jointGroupKey: 'jointv:1:0',
      siblingStopIds: ['K1'],
    }
    indexes.stopRoutesIndex.set('K1', [
      {
        stopId: 'K1',
        co: 'kmb',
        route: '102',
        bound: 'I',
        serviceType: '1',
        seq: 0,
        gtfsId: '1484',
        region: 'joint|102|1',
        ...jointMeta,
      },
    ])
    indexes.stopRoutesIndex.set('C1', [
      {
        stopId: 'C1',
        co: 'ctb',
        route: '102',
        bound: 'O',
        serviceType: '1',
        seq: 0,
        gtfsId: '1484',
        region: 'joint|102|1',
        ...siblingMeta,
      },
    ])
    indexes.routeVariantIndex.set('kmb|102|I|1|1484', jointEntry)
    indexes.routeVariantIndex.set('ctb|102|O|1|1484', jointEntry)

    const fetchOfficialStopEta = vi.fn().mockResolvedValue({
      data: [
        {
          co: 'KMB',
          route: '102',
          dir: 'I',
          service_type: 1,
          seq: 1,
          dest_tc: '美孚',
          dest_sc: '美孚',
          dest_en: 'Mei Foo',
          eta_seq: 1,
          eta: '2026-08-02T15:20:00+08:00',
          rmk_tc: '',
          rmk_sc: '',
          rmk_en: '',
          data_timestamp: '2026-08-02T15:10:00+08:00',
        },
      ],
    })
    const fetchVariantEtas = vi.fn().mockResolvedValue([
      {
        co: 'ctb',
        eta: '2026-08-02T15:23:00+08:00',
        dest: { en: 'Mei Foo', zh: '美孚' },
        remark: { en: '', zh: '' },
      },
    ])

    const deps: FetchKmbEtasForStopDeps = {
      getIndexes: async () => indexes,
      fetchOfficialStopEta,
      fetchVariantEtas,
    }

    const result = await fetchKmbEtasForStop({ stopId: 'K1', language: 'tc' }, deps)
    const kmb = result.find((eta) => eta.co === 'kmb')
    const ctb = result.find((eta) => eta.co === 'ctb')
    expect(kmb).toMatchObject({
      route: '102',
      dir: 'I',
      groupCo: 'kmb',
      jointVariantKey: 'jointv:1',
      jointGroupKey: 'jointv:1:0',
    })
    expect(ctb).toMatchObject({
      route: '102',
      dir: 'I',
      groupCo: 'kmb',
      jointVariantKey: 'jointv:1',
      jointGroupKey: 'jointv:1:0',
      sourceStopId: 'C1',
    })
    expect(fetchVariantEtas).toHaveBeenCalledWith(
      expect.objectContaining({ route: '102', co: ['ctb'], seq: 0 })
    )
  })
})

describe('fetchKmbEtasForStop hybrid', () => {
  it('KMB-only stop uses official stop-eta and skips fetchEtas', async () => {
    const kmbEntry = makeRouteEntry({
      route: '1A',
      co: ['kmb'],
      bound: { kmb: 'O' },
      stops: { kmb: ['STOP1'] },
    })
    const indexes = emptyIndexes()
    indexes.stopRoutesIndex.set('STOP1', [
      {
        stopId: 'STOP1',
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 0,
        gtfsId: '',
        region: '',
      },
    ])
    indexes.routeVariantIndex.set('kmb|1A|O|1|', kmbEntry)

    const fetchOfficialStopEta = vi.fn().mockResolvedValue({
      data: [
        {
          co: 'KMB',
          route: '1A',
          dir: 'O',
          service_type: 1,
          seq: 1,
          dest_tc: '尖沙咀',
          dest_sc: '尖沙咀',
          dest_en: 'Tsim Sha Tsui',
          eta_seq: 1,
          eta: '2026-08-02T15:20:00+08:00',
          rmk_tc: '',
          rmk_sc: '',
          rmk_en: '',
          data_timestamp: '2026-08-02T15:10:00+08:00',
        },
      ],
    })
    const fetchVariantEtas = vi.fn()

    const deps: FetchKmbEtasForStopDeps = {
      getIndexes: async () => indexes,
      fetchOfficialStopEta,
      fetchVariantEtas,
    }

    const result = await fetchKmbEtasForStop({ stopId: 'STOP1', language: 'tc' }, deps)

    expect(fetchOfficialStopEta).toHaveBeenCalledTimes(1)
    expect(fetchOfficialStopEta).toHaveBeenCalledWith('STOP1', undefined)
    expect(fetchVariantEtas).not.toHaveBeenCalled()
    expect(result).toHaveLength(1)
    expect(result[0]?.co).toBe('kmb')
    expect(result[0]?.route).toBe('1A')
    expect(result[0]?.dest_en).toBe('Tsim Sha Tsui')
  })

  it('LWB-only stop uses official stop-eta and maps rows to lwb', async () => {
    const lwbEntry = makeRouteEntry({
      route: 'A31',
      co: ['lwb'],
      bound: { lwb: 'O' },
      stops: { lwb: ['LWB1'] },
    })
    const indexes = emptyIndexes()
    indexes.stopRoutesIndex.set('LWB1', [
      {
        stopId: 'LWB1',
        co: 'lwb',
        route: 'A31',
        bound: 'O',
        serviceType: '1',
        seq: 0,
        gtfsId: '',
        region: '',
      },
    ])
    indexes.routeVariantIndex.set('lwb|A31|O|1|', lwbEntry)

    const fetchOfficialStopEta = vi.fn().mockResolvedValue({
      data: [
        {
          // The KMB endpoint reports LWB rows as KMB.
          co: 'KMB',
          route: 'A31',
          dir: 'O',
          service_type: 1,
          seq: 1,
          dest_tc: '機場',
          dest_sc: '机场',
          dest_en: 'Airport',
          eta_seq: 1,
          eta: '2026-08-02T15:20:00+08:00',
          rmk_tc: '',
          rmk_sc: '',
          rmk_en: '',
          data_timestamp: '2026-08-02T15:10:00+08:00',
        },
      ],
    })
    const fetchVariantEtas = vi.fn()

    const result = await fetchKmbEtasForStop(
      { stopId: 'LWB1', language: 'tc' },
      {
        getIndexes: async () => indexes,
        fetchOfficialStopEta,
        fetchVariantEtas,
      }
    )

    expect(fetchOfficialStopEta).toHaveBeenCalledTimes(1)
    expect(fetchVariantEtas).not.toHaveBeenCalled()
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ co: 'lwb', route: 'A31', dir: 'O' })
  })

  it('mixed stop uses stop-eta for KMB and fetchEtas for other operators', async () => {
    const kmbEntry = makeRouteEntry({
      route: '101',
      co: ['kmb'],
      bound: { kmb: 'I' },
      stops: { kmb: ['JOINT1'] },
    })
    const ctbEntry = makeRouteEntry({
      route: '5B',
      co: ['ctb'],
      bound: { ctb: 'O' },
      stops: { ctb: ['JOINT1'] },
    })
    const indexes = emptyIndexes()
    indexes.stopRoutesIndex.set('JOINT1', [
      {
        stopId: 'JOINT1',
        co: 'kmb',
        route: '101',
        bound: 'I',
        serviceType: '1',
        seq: 2,
        gtfsId: '',
        region: '',
      },
      {
        stopId: 'JOINT1',
        co: 'ctb',
        route: '5B',
        bound: 'O',
        serviceType: '1',
        seq: 4,
        gtfsId: '',
        region: '',
      },
    ])
    indexes.routeVariantIndex.set('kmb|101|I|1|', kmbEntry)
    indexes.routeVariantIndex.set('ctb|5B|O|1|', ctbEntry)

    const fetchOfficialStopEta = vi.fn().mockResolvedValue({
      data: [
        {
          co: 'KMB',
          route: '101',
          dir: 'I',
          service_type: '1',
          seq: 3,
          dest_tc: '觀塘',
          dest_sc: '观塘',
          dest_en: 'Kwun Tong',
          eta_seq: 1,
          eta: '2026-08-02T15:25:00+08:00',
          rmk_tc: '',
          rmk_sc: '',
          rmk_en: '',
          data_timestamp: '2026-08-02T15:15:00+08:00',
        },
      ],
    })
    const fetchVariantEtas = vi.fn().mockResolvedValue([
      {
        eta: '2026-08-02T15:26:00+08:00',
        dest: { en: 'Kennedy Town', zh: '堅尼地城' },
        remark: { en: '', zh: '' },
        co: 'ctb',
      },
    ])

    const result = await fetchKmbEtasForStop(
      { stopId: 'JOINT1', language: 'en' },
      {
        getIndexes: async () => indexes,
        fetchOfficialStopEta,
        fetchVariantEtas,
      }
    )

    expect(fetchOfficialStopEta).toHaveBeenCalledTimes(1)
    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
    expect(fetchVariantEtas).toHaveBeenCalledWith(
      expect.objectContaining({
        co: ['ctb'],
        seq: 4,
        language: 'en',
      })
    )

    const companies = result.map((e) => e.co).sort()
    expect(companies).toEqual(['ctb', 'kmb'])
  })

  it('CTB-only stop skips official stop-eta and uses fetchEtas', async () => {
    const ctbEntry = makeRouteEntry({
      route: '1',
      co: ['ctb'],
      bound: { ctb: 'I' },
      stops: { ctb: ['CTB1'] },
    })
    const indexes = emptyIndexes()
    indexes.stopRoutesIndex.set('CTB1', [
      {
        stopId: 'CTB1',
        co: 'ctb',
        route: '1',
        bound: 'I',
        serviceType: '1',
        seq: 1,
        gtfsId: '',
        region: '',
      },
    ])
    indexes.routeVariantIndex.set('ctb|1|I|1|', ctbEntry)

    const fetchOfficialStopEta = vi.fn()
    const fetchVariantEtas = vi.fn().mockResolvedValue([
      {
        eta: '2026-08-02T15:30:00+08:00',
        dest: { en: 'Happy Valley', zh: '跑馬地' },
        remark: { en: '', zh: '' },
        co: 'ctb',
      },
    ])

    const result = await fetchKmbEtasForStop(
      { stopId: 'CTB1', language: 'tc' },
      {
        getIndexes: async () => indexes,
        fetchOfficialStopEta,
        fetchVariantEtas,
      }
    )

    expect(fetchOfficialStopEta).not.toHaveBeenCalled()
    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
    expect(result).toHaveLength(1)
    expect(result[0]?.co).toBe('ctb')
    expect(result[0]?.route).toBe('1')
    expect(result[0]?.seq).toBe(2)
    expect(result[0]?.etaSeq).toBe(1)
  })

  it('returns empty when stop has no indexed routes', async () => {
    const fetchOfficialStopEta = vi.fn()
    const fetchVariantEtas = vi.fn()

    const result = await fetchKmbEtasForStop(
      { stopId: 'UNKNOWN', language: 'tc' },
      {
        getIndexes: async () => emptyIndexes(),
        fetchOfficialStopEta,
        fetchVariantEtas,
      }
    )

    expect(result).toEqual([])
    expect(fetchOfficialStopEta).not.toHaveBeenCalled()
    expect(fetchVariantEtas).not.toHaveBeenCalled()
  })

  it('rejects without fetching when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchOfficialStopEta = vi.fn()
    const fetchVariantEtas = vi.fn()

    await expect(
      fetchKmbEtasForStop(
        { stopId: 'STOP1', language: 'tc', signal: controller.signal },
        {
          getIndexes: async () => emptyIndexes(),
          fetchOfficialStopEta,
          fetchVariantEtas,
        }
      )
    ).rejects.toThrow(expect.objectContaining({ name: 'AbortError' }))
    expect(fetchOfficialStopEta).not.toHaveBeenCalled()
    expect(fetchVariantEtas).not.toHaveBeenCalled()
  })

  it('forwards the signal to the official stop-eta fetch', async () => {
    const kmbEntry = makeRouteEntry({
      route: '1A',
      co: ['kmb'],
      bound: { kmb: 'O' },
      stops: { kmb: ['STOP1'] },
    })
    const indexes = emptyIndexes()
    indexes.stopRoutesIndex.set('STOP1', [
      {
        stopId: 'STOP1',
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 0,
        gtfsId: '',
        region: '',
      },
    ])
    indexes.routeVariantIndex.set('kmb|1A|O|1|', kmbEntry)
    const fetchOfficialStopEta = vi.fn().mockResolvedValue({ data: [] })
    const controller = new AbortController()

    await fetchKmbEtasForStop(
      { stopId: 'STOP1', language: 'tc', signal: controller.signal },
      {
        getIndexes: async () => indexes,
        fetchOfficialStopEta,
        fetchVariantEtas: vi.fn(),
      }
    )

    expect(fetchOfficialStopEta).toHaveBeenCalledWith('STOP1', controller.signal)
  })
})

describe('fetchKmbEtasForStop route narrowing', () => {
  it('narrows official stop-eta rows by route and serviceType', async () => {
    const entry213M1 = makeRouteEntry({
      route: '213M',
      co: ['kmb'],
      bound: { kmb: 'O' },
      stops: { kmb: ['SHARED'] },
      serviceType: '1',
    })
    const entry213M2 = makeRouteEntry({
      route: '213M',
      co: ['kmb'],
      bound: { kmb: 'O' },
      stops: { kmb: ['SHARED'] },
      serviceType: '2',
    })
    const ctbEntry = makeRouteEntry({
      route: '99',
      co: ['ctb'],
      bound: { ctb: 'O' },
      stops: { ctb: ['SHARED'] },
    })
    const indexes = emptyIndexes()
    indexes.stopRoutesIndex.set('SHARED', [
      {
        stopId: 'SHARED',
        co: 'kmb',
        route: '213M',
        bound: 'O',
        serviceType: '1',
        seq: 0,
        gtfsId: '',
        region: '',
      },
      {
        stopId: 'SHARED',
        co: 'kmb',
        route: '213M',
        bound: 'O',
        serviceType: '2',
        seq: 1,
        gtfsId: '',
        region: '',
      },
      {
        stopId: 'SHARED',
        co: 'ctb',
        route: '99',
        bound: 'O',
        serviceType: '1',
        seq: 2,
        gtfsId: '',
        region: '',
      },
    ])
    indexes.routeVariantIndex.set('kmb|213M|O|1|', entry213M1)
    indexes.routeVariantIndex.set('kmb|213M|O|2|', entry213M2)
    indexes.routeVariantIndex.set('ctb|99|O|1|', ctbEntry)

    const row = (serviceType: number) => ({
      co: 'KMB',
      route: '213M',
      dir: 'O',
      service_type: serviceType,
      seq: 1,
      dest_tc: '安達',
      dest_sc: '安达',
      dest_en: 'On Tat',
      eta_seq: 1,
      eta: '2026-08-02T15:20:00+08:00',
      rmk_tc: '',
      rmk_sc: '',
      rmk_en: '',
      data_timestamp: '2026-08-02T15:10:00+08:00',
    })
    const fetchOfficialStopEta = vi.fn().mockResolvedValue({ data: [row(1), row(2)] })
    const fetchVariantEtas = vi.fn()

    const result = await fetchKmbEtasForStop(
      { stopId: 'SHARED', route: '213M', serviceType: '1', language: 'tc' },
      {
        getIndexes: async () => indexes,
        fetchOfficialStopEta,
        fetchVariantEtas,
      }
    )

    expect(fetchOfficialStopEta).toHaveBeenCalledTimes(1)
    // The CTB candidate is narrowed out, so no per-variant fetch runs.
    expect(fetchVariantEtas).not.toHaveBeenCalled()
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ route: '213M', serviceType: '1' })
  })

  it('fetches only the requested route variants for non-KMB stops', async () => {
    const entry5B = makeRouteEntry({
      route: '5B',
      co: ['ctb'],
      bound: { ctb: 'O' },
      stops: { ctb: ['SHARED'] },
    })
    const entry6 = makeRouteEntry({
      route: '6',
      co: ['ctb'],
      bound: { ctb: 'O' },
      stops: { ctb: ['SHARED'] },
    })
    const indexes = emptyIndexes()
    indexes.stopRoutesIndex.set('SHARED', [
      {
        stopId: 'SHARED',
        co: 'ctb',
        route: '5B',
        bound: 'O',
        serviceType: '1',
        seq: 0,
        gtfsId: '',
        region: '',
      },
      {
        stopId: 'SHARED',
        co: 'ctb',
        route: '6',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        gtfsId: '',
        region: '',
      },
    ])
    indexes.routeVariantIndex.set('ctb|5B|O|1|', entry5B)
    indexes.routeVariantIndex.set('ctb|6|O|1|', entry6)

    const fetchOfficialStopEta = vi.fn()
    const fetchVariantEtas = vi.fn().mockResolvedValue([
      {
        eta: '2026-08-02T15:26:00+08:00',
        dest: { en: 'Kennedy Town', zh: '堅尼地城' },
        remark: { en: '', zh: '' },
        co: 'ctb',
      },
    ])

    const result = await fetchKmbEtasForStop(
      { stopId: 'SHARED', route: '5B', serviceType: '1', language: 'tc' },
      {
        getIndexes: async () => indexes,
        fetchOfficialStopEta,
        fetchVariantEtas,
      }
    )

    expect(fetchOfficialStopEta).not.toHaveBeenCalled()
    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
    expect(fetchVariantEtas).toHaveBeenCalledWith(expect.objectContaining({ route: '5B' }))
    expect(result.length).toBeGreaterThan(0)
    for (const eta of result) expect(eta.route).toBe('5B')
  })
})

describe('fetchLrtEtasForStop cache', () => {
  function makeLrtEntry(overrides?: { route?: string; stops?: string[] }): RouteListEntry {
    return makeRouteEntry({
      route: overrides?.route ?? '505',
      co: ['lightRail'],
      bound: { lightRail: 'O' },
      stops: { lightRail: overrides?.stops ?? ['LR1', 'LR2'] },
    })
  }

  function lrtIndexes(entry: RouteListEntry): ReturnType<typeof emptyIndexes> {
    const indexes = emptyIndexes()
    indexes.lrtRoutes = [entry]
    return indexes
  }

  it('fetches once for repeated calls within the TTL', async () => {
    const entry = makeLrtEntry()
    const fetchVariantEtas = vi.fn().mockResolvedValue([
      {
        eta: '2026-08-02T15:30:00+08:00',
        dest: { en: 'Sam Shing', zh: '三聖' },
        remark: { en: '', zh: '' },
        co: 'lightRail',
      } as Eta,
    ])
    const deps = {
      getIndexes: async () => lrtIndexes(entry),
      fetchVariantEtas,
    }

    const params = {
      route: '505',
      bound: 'O',
      serviceType: '1',
      stationId: '1',
      language: 'tc' as const,
    }
    const first = await fetchLrtEtasForStop(params, deps)
    const second = await fetchLrtEtasForStop(params, deps)

    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
    expect(second).toEqual(first)
  })

  it('normalizes LR-prefixed station ids to the same cache key', async () => {
    const entry = makeLrtEntry({ route: '506' })
    const fetchVariantEtas = vi.fn().mockResolvedValue([])
    const deps = {
      getIndexes: async () => lrtIndexes(entry),
      fetchVariantEtas,
    }

    await fetchLrtEtasForStop(
      { route: '506', bound: 'O', serviceType: '1', stationId: 'LR1', language: 'tc' },
      deps
    )
    await fetchLrtEtasForStop(
      { route: '506', bound: 'O', serviceType: '1', stationId: '1', language: 'tc' },
      deps
    )

    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
  })

  it('skips index loading on cache hits', async () => {
    const entry = makeLrtEntry({ route: '507' })
    const getIndexes = vi.fn(async () => lrtIndexes(entry))
    const fetchVariantEtas = vi.fn().mockResolvedValue([])
    const deps = { getIndexes, fetchVariantEtas }

    const params = {
      route: '507',
      bound: 'O',
      serviceType: '1',
      stationId: '1',
      language: 'tc' as const,
    }
    await fetchLrtEtasForStop(params, deps)
    await fetchLrtEtasForStop(params, deps)

    expect(getIndexes).toHaveBeenCalledTimes(1)
    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
  })

  it('normalizes route and station case for the cache key', async () => {
    const entry = makeLrtEntry({ route: '508' })
    const fetchVariantEtas = vi.fn().mockResolvedValue([])
    const deps = {
      getIndexes: async () => lrtIndexes(entry),
      fetchVariantEtas,
    }

    await fetchLrtEtasForStop(
      { route: '508', bound: 'O', serviceType: '1', stationId: '1', language: 'tc' },
      deps
    )
    await fetchLrtEtasForStop(
      { route: '508', bound: 'O', serviceType: '1', stationId: 'LR1', language: 'tc' },
      deps
    )

    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
  })

  it('keeps bound variants on separate cache keys', async () => {
    const mkEntry = (bound: string) =>
      makeRouteEntry({
        route: '509',
        co: ['lightRail'],
        bound: { lightRail: bound },
        stops: { lightRail: ['LR1', 'LR2'] },
      })
    const both = emptyIndexes()
    both.lrtRoutes = [mkEntry('O'), mkEntry('I')]
    const fetchVariantEtas = vi.fn().mockResolvedValue([])
    const deps = {
      getIndexes: async () => both,
      fetchVariantEtas,
    }

    await fetchLrtEtasForStop(
      { route: '509', bound: 'O', serviceType: '1', stationId: '1', language: 'tc' },
      deps
    )
    await fetchLrtEtasForStop(
      { route: '509', bound: 'I', serviceType: '1', stationId: '1', language: 'tc' },
      deps
    )

    expect(fetchVariantEtas).toHaveBeenCalledTimes(2)
  })

  it('rejects with UpstreamTimeoutError when the variant fetch stalls', async () => {
    vi.useFakeTimers()
    try {
      const entry = makeLrtEntry({ route: '501', stops: ['LR1', 'LR2'] })
      // hk-bus-eta fetchEtas accepts no signal: without the timeout race a
      // stalled upstream would hang the pool slot forever (issue #152).
      const fetchVariantEtas = vi.fn().mockReturnValue(new Promise(() => {}))
      const deps = {
        getIndexes: async () => lrtIndexes(entry),
        fetchVariantEtas,
      }

      const assertion = expect(
        fetchLrtEtasForStop(
          { route: '501', bound: 'O', serviceType: '1', stationId: '1', language: 'tc' },
          deps
        )
      ).rejects.toMatchObject({ name: 'UpstreamTimeoutError' })

      // Live timeout is 8s on fast networks.
      await vi.advanceTimersByTimeAsync(9_000)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not poison the shared fetch when one caller aborts', async () => {
    const entry = makeLrtEntry({ route: '502', stops: ['LR1', 'LR2'] })
    const eta = {
      eta: '2026-08-02T15:30:00+08:00',
      dest: { en: 'X', zh: 'X' },
      remark: { en: '', zh: '' },
      co: 'lightRail',
    } as Eta
    let release: (() => void) | null = null
    const fetchVariantEtas = vi.fn(
      () =>
        new Promise<Eta[]>((resolve) => {
          release = () => resolve([eta])
        })
    )
    const deps = {
      getIndexes: async () => lrtIndexes(entry),
      fetchVariantEtas,
    }
    const controller = new AbortController()

    // Caller A starts the fetch, then unmounts (route switch).
    const pendingA = fetchLrtEtasForStop(
      {
        route: '502',
        bound: 'O',
        serviceType: '1',
        stationId: '1',
        language: 'tc',
        signal: controller.signal,
      },
      deps
    )
    // Caller B joins the same in-flight fetch with a live signal.
    const pendingB = fetchLrtEtasForStop(
      { route: '502', bound: 'O', serviceType: '1', stationId: '1', language: 'tc' },
      deps
    )

    controller.abort()
    await expect(pendingA).rejects.toMatchObject({ name: 'AbortError' })

    // B must not inherit A's abort: the shared fetch settles normally.
    release!()
    const valueB = await pendingB
    expect(valueB.length).toBeGreaterThan(0)
    expect(fetchVariantEtas).toHaveBeenCalledTimes(1)
  })
})
