import { describe, expect, it } from 'vitest'

import type { KmbRouteInfoLite, KmbRouteStopLite } from '@/lib/eta/client'
import type { KmbStopSearchItem } from '@/lib/eta/types'
import {
  boundRank,
  buildRouteSearchIndex,
  compareRouteVariants,
  countRoutesByStopName,
  directionPairKey,
  getKeyStops,
  normalizeRouteQuery,
  operatorCounts,
  pickCanonicalVariant,
  resolveKeyStopCount,
  routeDirectionArrowFor,
  searchRouteIndex,
} from '@/lib/eta/route-search'

function makeRoute(
  co: string,
  route: string,
  origin: string,
  dest: string,
  bound = 'O',
  serviceType = '1'
): KmbRouteInfoLite {
  return {
    co: co as KmbRouteInfoLite['co'],
    route,
    bound,
    serviceType,
    gtfsId: '',
    region: '',
    origin: { en: origin, tc: `${origin}繁`, sc: `${origin}简` },
    destination: { en: dest, tc: `${dest}繁`, sc: `${dest}简` },
  }
}

function makeStop(stopId: string, en: string, tc = '', sc = ''): KmbStopSearchItem {
  return { stopId, nameEn: en, nameTc: tc || en, nameSc: sc || en, lat: 22, lng: 114, isKmb: true }
}

const routes = [
  makeRoute('kmb', '1A', 'Tsim Sha Tsui', 'Kwun Tong', 'O'),
  makeRoute('kmb', '1A', 'Kwun Tong', 'Tsim Sha Tsui', 'I'),
  makeRoute('kmb', '1', 'Chuk Yuen Estate', 'Tsim Sha Tsui', 'O'),
  makeRoute('ctb', '1', 'Happy Valley', 'Central', 'O'),
  makeRoute('kmb', '13M', 'Kwun Tong', 'Po Tat', 'O'),
]

const stopsById = new Map<string, KmbStopSearchItem>([
  ['s1', makeStop('s1', 'Mong Kok', '旺角')],
  ['s2', makeStop('s2', 'Wong Tai Sin', '黃大仙')],
  ['s3', makeStop('s3', 'Ngau Tau Kok', '牛頭角')],
])

const routeStops: KmbRouteStopLite[] = [
  {
    co: 'kmb',
    route: '1A',
    bound: 'O',
    serviceType: '1',
    seq: 1,
    stopId: 's1',
    gtfsId: '',
    region: '',
  },
  {
    co: 'kmb',
    route: '1A',
    bound: 'O',
    serviceType: '1',
    seq: 2,
    stopId: 's2',
    gtfsId: '',
    region: '',
  },
  {
    co: 'kmb',
    route: '13M',
    bound: 'O',
    serviceType: '1',
    seq: 1,
    stopId: 's3',
    gtfsId: '',
    region: '',
  },
]

describe('normalizeRouteQuery', () => {
  it('strips inner spaces for number compare', () => {
    expect(normalizeRouteQuery('1 A').number).toBe('1A')
    expect(normalizeRouteQuery('  13m ').upper).toBe('13M')
  })
})

describe('buildRouteSearchIndex', () => {
  it('dedupes variants into one entry per co|route', () => {
    const index = buildRouteSearchIndex(routes, routeStops, stopsById)
    const keys = index.map((e) => e.key)
    expect(keys).toContain('kmb|1A')
    expect(keys).toContain('kmb|1')
    expect(keys).toContain('ctb|1')
    expect(keys.filter((k) => k === 'kmb|1A')).toHaveLength(1)
    const entry = index.find((e) => e.key === 'kmb|1A')
    expect(entry?.variantCount).toBe(2)
    // Ordered OD pairs: the two travel directions stay distinct.
    expect(entry?.directions).toHaveLength(2)
  })

  it('counts one direction for opposite-bound joint rows on the same OD', () => {
    const jointRoutes: KmbRouteInfoLite[] = [
      {
        ...makeRoute('kmb', '102', 'Kennedy Town', 'Kwun Tong', 'I'),
        region: 'joint|102|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:1',
      },
      {
        ...makeRoute('ctb', '102', 'Kennedy Town', 'Kwun Tong', 'O'),
        region: 'joint|102|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:1',
      },
    ]
    const index = buildRouteSearchIndex(jointRoutes, [], stopsById)
    expect(index).toHaveLength(1)
    expect(index[0]?.directions).toHaveLength(1)
  })

  it('sorts empty results numerically', () => {
    const index = buildRouteSearchIndex(routes, routeStops, stopsById)
    expect(index.map((e) => `${e.co}:${e.route}`).slice(0, 2)).toEqual(['ctb:1', 'kmb:1'])
  })

  it('keeps the via line on the same physical direction as the canonical variant', () => {
    const jointRoutes: KmbRouteInfoLite[] = [
      {
        ...makeRoute('kmb', '101', 'Kennedy Town', 'Kwun Tong', 'I'),
        region: 'joint|101|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:1',
      },
      {
        ...makeRoute('ctb', '101', 'Kennedy Town', 'Kwun Tong', 'O'),
        region: 'joint|101|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:1',
      },
      {
        ...makeRoute('kmb', '101', 'Kwun Tong', 'Kennedy Town', 'O'),
        region: 'joint|101|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:2',
      },
      {
        ...makeRoute('ctb', '101', 'Kwun Tong', 'Kennedy Town', 'I'),
        region: 'joint|101|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:2',
      },
    ]
    const jointStops: KmbRouteStopLite[] = [
      ['kmb', 'I', 'k1', 'jointv:1', 'jointv:1:0', 'c1'],
      ['ctb', 'O', 'c1', 'jointv:1', 'jointv:1:0', 'k1'],
      ['kmb', 'O', 'k2', 'jointv:2', 'jointv:2:0', 'c2'],
      ['ctb', 'I', 'c2', 'jointv:2', 'jointv:2:0', 'k2'],
    ].map(([co, bound, stopId, jointVariantKey, jointGroupKey, sibling]) => ({
      co: co as 'kmb',
      route: '101',
      bound,
      serviceType: '1',
      seq: 1,
      stopId,
      gtfsId: '',
      region: 'joint|101|1',
      operators: ['kmb', 'ctb'],
      jointVariantKey,
      jointGroupKey,
      siblingStopIds: [sibling],
    }))
    const index = buildRouteSearchIndex(jointRoutes, jointStops, stopsById)
    const entry = index.find((item) => item.route === '101')
    expect(entry?.origin.en).toBe('Kennedy Town')
    expect(entry?.viaStopIds).toEqual(['k1'])
  })

  it('merges stale joint rows that lost their operators field', () => {
    const jointRoutes: KmbRouteInfoLite[] = [
      {
        ...makeRoute('kmb', '117', 'Happy Valley', 'Sham Shui Po', 'I'),
        region: 'joint|117|1',
        jointVariantKey: 'jointv:1',
      },
      {
        ...makeRoute('ctb', '117', 'Happy Valley', 'Sham Shui Po', 'O'),
        region: 'joint|117|1',
        jointVariantKey: 'jointv:1',
      },
    ]
    const index = buildRouteSearchIndex(jointRoutes, [], stopsById)
    expect(index).toHaveLength(1)
    expect(index[0]?.operators).toEqual(['kmb', 'ctb'])
  })

  it('gives a stale lwb joint row the ctb partner, not kmb', () => {
    const jointRoutes: KmbRouteInfoLite[] = [
      {
        ...makeRoute('lwb', 'S1', 'Tung Chung', 'Airport', 'O'),
        region: 'joint|S1|1',
        jointVariantKey: 'jointv:1',
      },
    ]
    const index = buildRouteSearchIndex(jointRoutes, [], stopsById)
    expect(index).toHaveLength(1)
    expect(index[0]?.operators).toEqual(['lwb', 'ctb'])
  })

  it('merges one-operator variants that belong to a joint route number', () => {
    const jointRoutes: KmbRouteInfoLite[] = [
      {
        ...makeRoute('kmb', '101R', 'HAPPY VALLEY RACECOURSE', 'KWUN TONG', 'O'),
        region: 'kmb|101R|1',
        operators: ['kmb'],
        routeGroupKey: 'joint|101R',
      },
      {
        ...makeRoute('ctb', '101R', 'Happy Valley Racecourse', 'Kwun Tong', 'O'),
        region: 'ctb|101R|1',
        operators: ['ctb'],
        routeGroupKey: 'joint|101R',
      },
    ]
    const index = buildRouteSearchIndex(jointRoutes, [], stopsById)
    expect(index).toHaveLength(1)
    expect(index[0]?.operators).toEqual(['kmb', 'ctb'])
    expect(index[0]?.routeGroupKey).toBe('joint|101R')
  })

  it('uses the preferred operator for joint route information', () => {
    const jointRoutes: KmbRouteInfoLite[] = [
      {
        ...makeRoute('kmb', '102', 'MEI FOO', 'SHAU KEI WAN', 'I'),
        region: 'joint|102|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:1',
      },
      {
        ...makeRoute('ctb', '102', 'Mei Foo', 'Shau Kei Wan', 'O'),
        region: 'joint|102|1',
        operators: ['kmb', 'ctb'],
        jointVariantKey: 'jointv:1',
      },
    ]
    const index = buildRouteSearchIndex(jointRoutes, [], stopsById, {
      preferredJointOperator: 'ctb',
    })
    expect(index).toHaveLength(1)
    expect(index[0]?.co).toBe('ctb')
    expect(index[0]?.operators).toEqual(['ctb', 'kmb'])
    expect(index[0]?.origin.en).toBe('Mei Foo')
  })

  it('merges jointly operated rows into one entry with both operators', () => {
    const jointRoutes: KmbRouteInfoLite[] = [
      {
        ...makeRoute('kmb', '102', 'Mei Foo', 'Shau Kei Wan', 'I'),
        region: 'joint|102|1',
        operators: ['ctb', 'kmb'],
        jointVariantKey: 'jointv:1',
      },
      {
        ...makeRoute('ctb', '102', 'Mei Foo', 'Shau Kei Wan', 'O'),
        region: 'joint|102|1',
        operators: ['ctb', 'kmb'],
        jointVariantKey: 'jointv:1',
      },
      {
        ...makeRoute('gmb', '102', 'Hang Hau', 'San Po Kong', 'O'),
        region: 'gmb|102|1',
      },
    ]
    const jointStops: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: '102',
        bound: 'I',
        serviceType: '1',
        seq: 1,
        stopId: 'k1',
        gtfsId: '',
        region: 'joint|102|1',
        operators: ['ctb', 'kmb'],
        jointVariantKey: 'jointv:1',
        jointGroupKey: 'jointv:1:0',
        siblingStopIds: ['c1'],
      },
      {
        co: 'ctb',
        route: '102',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 'c1',
        gtfsId: '',
        region: 'joint|102|1',
        operators: ['ctb', 'kmb'],
        jointVariantKey: 'jointv:1',
        jointGroupKey: 'jointv:1:0',
        siblingStopIds: ['k1'],
      },
    ]
    const index = buildRouteSearchIndex(jointRoutes, jointStops, stopsById)
    const kmb = index.find((entry) => entry.route === '102' && entry.co === 'kmb')
    const gmb = index.find((entry) => entry.route === '102' && entry.co === 'gmb')
    expect(kmb?.operators).toEqual(['kmb', 'ctb'])
    expect(kmb?.stopCount).toBe(1)
    expect(kmb?.stopIds).toEqual(['k1'])
    expect(gmb?.operators).toEqual(['gmb'])
    expect(
      searchRouteIndex(index, '102', { operator: 'ctb' }).some((hit) => hit.entry.key === kmb?.key)
    ).toBe(true)
  })
})

describe('searchRouteIndex', () => {
  const index = buildRouteSearchIndex(routes, routeStops, stopsById)

  it('ranks exact number first (1A over 13M for "1A")', () => {
    const hits = searchRouteIndex(index, '1A')
    expect(hits[0]?.entry.route).toBe('1A')
    expect(hits[0]?.entry.key).toBe('kmb|1A')
  })

  it('treats "1 A" like "1A"', () => {
    const hits = searchRouteIndex(index, '1 A')
    expect(hits[0]?.entry.route).toBe('1A')
  })

  it('ranks number prefix before terminus includes', () => {
    const hits = searchRouteIndex(index, '1')
    const routesFound = hits.map((h) => h.entry.key)
    expect(routesFound.slice(0, 3)).toContain('kmb|1')
    expect(routesFound.slice(0, 3)).toContain('ctb|1')
  })

  it('matches terminus in English', () => {
    const hits = searchRouteIndex(index, 'Kwun Tong')
    expect(hits.map((h) => h.entry.key)).toContain('kmb|1A')
    expect(hits[0]?.matchReason?.kind).toBe('terminus')
  })

  it('matches terminus in Traditional Chinese', () => {
    const hits = searchRouteIndex(index, 'Kwun Tong繁')
    expect(hits.map((h) => h.entry.key)).toContain('kmb|1A')
  })

  it('matches mid-route stop names', () => {
    const hits = searchRouteIndex(index, 'Mong Kok')
    expect(hits.map((h) => h.entry.key)).toContain('kmb|1A')
    const hit = hits.find((h) => h.entry.key === 'kmb|1A')
    expect(hit?.matchReason?.kind).toBe('stop')
  })

  it('matches stop names in Chinese', () => {
    const hits = searchRouteIndex(index, '旺角')
    expect(hits.map((h) => h.entry.key)).toContain('kmb|1A')
  })

  it('filters by operator', () => {
    const hits = searchRouteIndex(index, '1', { operator: 'ctb' })
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((h) => h.entry.operators.includes('ctb'))).toBe(true)
  })

  it('filters by multiple operators', () => {
    const hits = searchRouteIndex(index, '', { operator: ['kmb', 'ctb'] })
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((h) => h.entry.operators.some((o) => ['kmb', 'ctb'].includes(o)))).toBe(true)
    const kmbOnly = searchRouteIndex(index, '', { operator: ['kmb'] })
    expect(kmbOnly.every((h) => h.entry.operators.includes('kmb'))).toBe(true)
    expect(kmbOnly.length).toBeLessThanOrEqual(hits.length)
  })

  it('returns empty for nonsense', () => {
    expect(searchRouteIndex(index, 'zzz-no-such-place')).toHaveLength(0)
  })
})

describe('operatorCounts', () => {
  it('counts entries per primary operator', () => {
    const index = buildRouteSearchIndex(routes, routeStops, stopsById)
    const counts = operatorCounts(index)
    expect(counts.find((c) => c.code === 'kmb')?.count).toBe(3)
    expect(counts.find((c) => c.code === 'ctb')?.count).toBe(1)
  })

  it('counts joint-operator routes under every operator', () => {
    const index = buildRouteSearchIndex(routes, routeStops, stopsById)
    const entry = index.find((e) => e.key === 'kmb|1A')
    expect(entry).toBeDefined()
    if (!entry) return
    const joint = [{ ...entry, operators: ['kmb', 'ctb'] }]
    const counts = operatorCounts(joint)
    expect(counts.find((c) => c.code === 'kmb')?.count).toBe(1)
    expect(counts.find((c) => c.code === 'ctb')?.count).toBe(1)
    expect(searchRouteIndex(joint, '', { operator: 'ctb' })).toHaveLength(1)
  })
})

describe('variant termini', () => {
  it('matches termini from non-first variants', () => {
    const variants = [
      makeRoute('kmb', '1A', 'Tsim Sha Tsui', 'Kwun Tong', 'O'),
      makeRoute('kmb', '1A', 'Mong Kok', 'Po Tat', 'O', '2'),
    ]
    const index = buildRouteSearchIndex(variants, [], new Map())
    const hits = searchRouteIndex(index, 'Po Tat')
    expect(hits.map((h) => h.entry.key)).toContain('kmb|1A')
    expect(hits[0]?.matchReason?.kind).toBe('terminus')
  })

  it('prefers the outbound variant for canonical termini', () => {
    const variants = [
      makeRoute('kmb', '2B', 'Cheung Sha Wan', 'Chuk Yuen Estate', 'I'),
      makeRoute('kmb', '2B', 'Chuk Yuen Estate', 'Cheung Sha Wan', 'O'),
    ]
    const index = buildRouteSearchIndex(variants, [], new Map())
    const entry = index.find((e) => e.key === 'kmb|2B')
    expect(entry?.origin.en).toBe('Chuk Yuen Estate')
    expect(entry?.destination.en).toBe('Cheung Sha Wan')
  })

  it('prefers outbound regardless of input order', () => {
    const flipped = [
      makeRoute('kmb', '14', 'Lei Yue Mun Estate', 'China Ferry Terminal', 'O'),
      makeRoute('kmb', '14', 'China Ferry Terminal', 'Lei Yue Mun Estate', 'I'),
    ]
    const index = buildRouteSearchIndex(flipped, [], new Map())
    const entry = index.find((e) => e.key === 'kmb|14')
    expect(entry?.origin.en).toBe('Lei Yue Mun Estate')
    expect(entry?.destination.en).toBe('China Ferry Terminal')
  })
})

describe('compareRouteVariants', () => {
  it('sorts outbound before inbound', () => {
    const variants = [
      { bound: 'I', serviceType: '1' },
      { bound: 'O', serviceType: '1' },
    ]
    expect([...variants].sort(compareRouteVariants)[0]?.bound).toBe('O')
  })

  it('sorts normal service type before specials', () => {
    const variants = [
      { bound: 'O', serviceType: '2' },
      { bound: 'O', serviceType: '1' },
      { bound: 'I', serviceType: '1' },
    ]
    const sorted = [...variants].sort(compareRouteVariants)
    expect(sorted.map((v) => `${v.bound}:${v.serviceType}`)).toEqual(['O:1', 'I:1', 'O:2'])
  })

  it('picks the normal outbound variant as canonical', () => {
    const variants = [
      { bound: 'I', serviceType: '1' },
      { bound: 'O', serviceType: '2' },
      { bound: 'O', serviceType: '1' },
    ]
    expect(pickCanonicalVariant(variants)).toEqual({ bound: 'O', serviceType: '1' })
  })

  it('sorts long-form bounds with their short forms', () => {
    const variants = [
      { bound: 'I', serviceType: '1' },
      { bound: 'outbound', serviceType: '1' },
      { bound: 'inbound', serviceType: '1' },
      { bound: 'O', serviceType: '1' },
    ]
    const sorted = [...variants].sort(compareRouteVariants)
    expect(
      sorted
        .slice(0, 2)
        .map((v) => v.bound)
        .sort()
    ).toEqual(['O', 'outbound'])
    expect(
      sorted
        .slice(2)
        .map((v) => v.bound)
        .sort()
    ).toEqual(['I', 'inbound'])
  })
})

describe('routeDirectionArrowFor', () => {
  it('uses the bidirectional arrow only when the reverse journey exists', () => {
    const directions = [
      directionPairKey('Tsing Yi (Cheung Hang Estate)', 'Yau Tong'),
      directionPairKey('Yau Tong', 'Tsing Yi (Cheung Hang Estate)'),
      directionPairKey('Hong Cheung House, Cheung Hong Estate', 'Yau Tong'),
    ]
    expect(routeDirectionArrowFor('Tsing Yi (Cheung Hang Estate)', 'Yau Tong', directions)).toBe(
      '↔'
    )
    expect(
      routeDirectionArrowFor('Hong Cheung House, Cheung Hong Estate', 'Yau Tong', directions)
    ).toBe('→')
    expect(
      routeDirectionArrowFor('Yau Tong', 'Hong Cheung House, Cheung Hong Estate', directions)
    ).toBe('→')
  })

  it('matches joint-operator punctuation and spacing variants in reverse pairs', () => {
    const directions = [
      directionPairKey('HAPPY VALLEY RACE COURSE', 'CENTRAL'),
      directionPairKey('Central', 'Happy Valley Racecourse'),
    ]
    expect(routeDirectionArrowFor('Happy Valley Racecourse', 'CENTRAL', directions)).toBe('↔')
  })

  it('uses the one-way arrow for missing endpoints, one-way routes, or circular pairs', () => {
    expect(routeDirectionArrowFor('A', 'B', [])).toBe('→')
    expect(routeDirectionArrowFor('', 'B', [directionPairKey('', 'B')])).toBe('→')
    expect(
      routeDirectionArrowFor('Central', 'Central', [directionPairKey('Central', 'Central')])
    ).toBe('→')
  })
})

describe('boundRank', () => {
  it('ranks outbound first, pseudo-circular next, inbound after', () => {
    expect(boundRank('O')).toBe(0)
    expect(boundRank('outbound')).toBe(0)
    expect(boundRank(' o ')).toBe(0)
    expect(boundRank('OI')).toBe(1)
    expect(boundRank('IO')).toBe(1)
    expect(boundRank('I')).toBe(2)
    expect(boundRank('inbound')).toBe(2)
    expect(boundRank('')).toBe(3)
    expect(boundRank('X')).toBe(3)
    expect(boundRank(null)).toBe(3)
    expect(boundRank('O')).toBeLessThan(boundRank('OI'))
    expect(boundRank('OI')).toBeLessThan(boundRank('I'))
  })
})

describe('via line direction', () => {
  it('follows the canonical outbound variant even when inbound is longer', () => {
    const variants = [
      makeRoute('kmb', 'X9', 'Outbound Origin', 'Outbound Dest', 'O'),
      makeRoute('kmb', 'X9', 'Outbound Dest', 'Outbound Origin', 'I'),
    ]
    const rows: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: 'X9',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 'o1',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X9',
        bound: 'O',
        serviceType: '1',
        seq: 2,
        stopId: 'o2',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X9',
        bound: 'I',
        serviceType: '1',
        seq: 1,
        stopId: 'i1',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X9',
        bound: 'I',
        serviceType: '1',
        seq: 2,
        stopId: 'i2',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X9',
        bound: 'I',
        serviceType: '1',
        seq: 3,
        stopId: 'i3',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X9',
        bound: 'I',
        serviceType: '1',
        seq: 4,
        stopId: 'i4',
        gtfsId: '',
        region: '',
      },
    ]
    const index = buildRouteSearchIndex(variants, rows, new Map())
    const entry = index.find((e) => e.key === 'kmb|X9')
    expect(entry?.viaStopIds).toEqual(['o1', 'o2'])
    expect(entry?.viaStopCount).toBe(2)
  })

  it('falls back to the longest group when the canonical group has no rows', () => {
    const variants = [
      makeRoute('kmb', 'X8', 'Outbound Origin', 'Outbound Dest', 'O'),
      makeRoute('kmb', 'X8', 'Outbound Dest', 'Outbound Origin', 'I'),
    ]
    const rows: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: 'X8',
        bound: 'I',
        serviceType: '1',
        seq: 1,
        stopId: 'i1',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X8',
        bound: 'I',
        serviceType: '1',
        seq: 2,
        stopId: 'i2',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X8',
        bound: 'I',
        serviceType: '1',
        seq: 3,
        stopId: 'i3',
        gtfsId: '',
        region: '',
      },
    ]
    const index = buildRouteSearchIndex(variants, rows, new Map())
    const entry = index.find((e) => e.key === 'kmb|X8')
    expect(entry?.viaStopIds).toEqual(['i1', 'i2', 'i3'])
    expect(entry?.origin.en).toBe('Outbound Origin')
  })
})

describe('getKeyStops', () => {
  it('keeps an interior stop sharing a short-working terminus name', () => {
    const names = [
      'Origin A',
      'Stop Two',
      'Short Terminus',
      'Stop Four',
      'Mid Stop',
      'Stop Six',
      'Stop Seven',
      'Dest B',
    ]
    const localStops = new Map<string, KmbStopSearchItem>(
      names.map((n, i) => [`s${i + 1}`, makeStop(`s${i + 1}`, n)])
    )
    const variants = [
      makeRoute('kmb', 'X7', 'Origin A', 'Dest B', 'O', '1'),
      // Short working ending at an interior stop of the full journey.
      makeRoute('kmb', 'X7', 'Origin A', 'Short Terminus', 'O', '2'),
    ]
    const localRouteStops: KmbRouteStopLite[] = names.map((_, i) => ({
      co: 'kmb',
      route: 'X7',
      bound: 'O',
      serviceType: '1',
      seq: i + 1,
      stopId: `s${i + 1}`,
      gtfsId: '',
      region: '',
    }))
    const index = buildRouteSearchIndex(variants, localRouteStops, localStops)
    const entry = index.find((e) => e.key === 'kmb|X7')
    expect(entry).toBeDefined()
    if (!entry) return
    expect(entry.altNames).toContain('short terminus')
    expect(getKeyStops(entry, localStops, 'en')).toContain('Short Terminus')
  })

  it('skips termini names', () => {
    const localStops = new Map<string, KmbStopSearchItem>([
      ['s1', makeStop('s1', 'Mong Kok', '旺角')],
      ['s2', makeStop('s2', 'Wong Tai Sin', '黃大仙')],
      ['s3', makeStop('s3', 'Mid Stop', '中站')],
      ['s4', makeStop('s4', 'Other Stop', '他站')],
    ])
    const localRouteStops: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 's1',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 2,
        stopId: 's3',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 3,
        stopId: 's4',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 4,
        stopId: 's2',
        gtfsId: '',
        region: '',
      },
    ]
    const localRoutes = [
      makeRoute('kmb', '1A', 'Tsim Sha Tsui', 'Kwun Tong', 'O'),
      makeRoute('kmb', '1A', 'Kwun Tong', 'Tsim Sha Tsui', 'I'),
    ]
    const index = buildRouteSearchIndex(localRoutes, localRouteStops, localStops)
    const entry = index.find((e) => e.key === 'kmb|1A')
    expect(entry).toBeDefined()
    if (!entry) return
    const keys = getKeyStops(entry, localStops, 'tc')
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.join(' ')).not.toContain('Kwun Tong繁')
    expect(keys.join(' ')).not.toContain('Mong Kok')
  })

  it('caps at max=1 without NaN', () => {
    const localStops = new Map<string, KmbStopSearchItem>([
      ['s1', makeStop('s1', 'Mong Kok', '旺角')],
      ['s2', makeStop('s2', 'Wong Tai Sin', '黃大仙')],
      ['s3', makeStop('s3', 'Mid Stop', '中站')],
      ['s4', makeStop('s4', 'Other Stop', '他站')],
    ])
    const localRouteStops: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 's1',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 2,
        stopId: 's3',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 3,
        stopId: 's4',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        seq: 4,
        stopId: 's2',
        gtfsId: '',
        region: '',
      },
    ]
    const localRoutes = [
      makeRoute('kmb', '1A', 'Tsim Sha Tsui', 'Kwun Tong', 'O'),
      makeRoute('kmb', '1A', 'Kwun Tong', 'Tsim Sha Tsui', 'I'),
    ]
    const index = buildRouteSearchIndex(localRoutes, localRouteStops, localStops)
    const entry = index.find((e) => e.key === 'kmb|1A')
    expect(entry).toBeDefined()
    if (!entry) return
    expect(getKeyStops(entry, localStops, 'tc', 1)).toHaveLength(1)
  })

  it('never shows the first or last stop', () => {
    const stops = new Map<string, KmbStopSearchItem>([
      ['a', makeStop('a', 'Stop A')],
      ['b', makeStop('b', 'Stop B')],
      ['c', makeStop('c', 'Stop C')],
    ])
    const variants = [makeRoute('kmb', 'X1', 'Stop A', 'Stop C', 'O')]
    const localRouteStops: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: 'X1',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 'a',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X1',
        bound: 'O',
        serviceType: '1',
        seq: 2,
        stopId: 'b',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X1',
        bound: 'O',
        serviceType: '1',
        seq: 3,
        stopId: 'c',
        gtfsId: '',
        region: '',
      },
    ]
    const index = buildRouteSearchIndex(variants, localRouteStops, stops)
    const entry = index.find((e) => e.key === 'kmb|X1')
    expect(entry).toBeDefined()
    if (!entry) return
    expect(getKeyStops(entry, stops, 'tc')).toEqual(['Stop B'])
  })

  it('prefers the busy stop in a 5-stop route', () => {
    const names = ['Stop A', 'Stop B', 'Stop C', 'Stop D', 'Stop E']
    const stops = new Map<string, KmbStopSearchItem>(
      names.map((n, i) => [`s${i}`, makeStop(`s${i}`, n)])
    )
    const variants = [makeRoute('kmb', 'X2', 'Stop A', 'Stop E', 'O')]
    const localRouteStops: KmbRouteStopLite[] = names.map((_, i) => ({
      co: 'kmb',
      route: 'X2',
      bound: 'O',
      serviceType: '1',
      seq: i + 1,
      stopId: `s${i}`,
      gtfsId: '',
      region: '',
    }))
    // Extra routes through s3 (Stop D) so it counts as the busy group.
    const extraRoutes: KmbRouteStopLite[] = [1, 2, 3].map((n) => ({
      co: 'kmb',
      route: `B${n}`,
      bound: 'O',
      serviceType: '1',
      seq: 1,
      stopId: 's3',
      gtfsId: '',
      region: '',
    }))
    const index = buildRouteSearchIndex(variants, localRouteStops, stops)
    const entry = index.find((e) => e.key === 'kmb|X2')
    expect(entry).toBeDefined()
    if (!entry) return
    const usage = countRoutesByStopName([...localRouteStops, ...extraRoutes], stops, 'tc')
    expect(getKeyStops(entry, stops, 'tc', 7, usage)).toEqual(['Stop D'])
  })

  it('scales the via count with route length', () => {
    expect(resolveKeyStopCount(2)).toBe(0)
    expect(resolveKeyStopCount(4)).toBe(1)
    expect(resolveKeyStopCount(10)).toBe(2)
    expect(resolveKeyStopCount(18)).toBe(3)
    expect(resolveKeyStopCount(28)).toBe(4)
    expect(resolveKeyStopCount(40)).toBe(5)
    expect(resolveKeyStopCount(60)).toBe(6)
    expect(resolveKeyStopCount(80)).toBe(7)
  })

  it('clamps max to the absolute cap', () => {
    expect(resolveKeyStopCount(80, 10)).toBe(7)
    expect(resolveKeyStopCount(80, 0)).toBe(0)
  })

  it('groups stop names case-insensitively for usage counts', () => {
    const stops = new Map<string, KmbStopSearchItem>([
      ['s1', makeStop('s1', 'MONG KOK')],
      ['s2', makeStop('s2', 'mong kok')],
    ])
    const rows: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: 'A1',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 's1',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'B2',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 's2',
        gtfsId: '',
        region: '',
      },
    ]
    const usage = countRoutesByStopName(rows, stops, 'en')
    expect(usage.get('mong kok')).toBe(2)
  })

  it('uses one direction in seq order for interleaved O+I input', () => {
    const stops = new Map<string, KmbStopSearchItem>([
      ['a', makeStop('a', 'Stop A')],
      ['b', makeStop('b', 'Stop B')],
      ['c', makeStop('c', 'Stop C')],
      ['d', makeStop('d', 'Stop D')],
      ['e', makeStop('e', 'Stop E')],
      ['f', makeStop('f', 'Stop F')],
      ['g', makeStop('g', 'Stop G')],
      ['h', makeStop('h', 'Stop H')],
    ])
    const variants = [
      makeRoute('kmb', 'X4', 'Stop A', 'Stop H', 'O'),
      makeRoute('kmb', 'X4', 'Stop H', 'Stop A', 'I'),
    ]
    // Interleaved and out of seq order on purpose. O is the longer
    // direction: a..h is 8 stops, I is e,d,c only.
    const rows: KmbRouteStopLite[] = [
      {
        co: 'kmb',
        route: 'X4',
        bound: 'I',
        serviceType: '1',
        seq: 3,
        stopId: 'c',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 5,
        stopId: 'e',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 1,
        stopId: 'a',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'I',
        serviceType: '1',
        seq: 1,
        stopId: 'e',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 8,
        stopId: 'h',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 2,
        stopId: 'b',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'I',
        serviceType: '1',
        seq: 2,
        stopId: 'd',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 4,
        stopId: 'd',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 7,
        stopId: 'g',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 3,
        stopId: 'c',
        gtfsId: '',
        region: '',
      },
      {
        co: 'kmb',
        route: 'X4',
        bound: 'O',
        serviceType: '1',
        seq: 6,
        stopId: 'f',
        gtfsId: '',
        region: '',
      },
    ]
    const index = buildRouteSearchIndex(variants, rows, stops)
    const entry = index.find((e) => e.key === 'kmb|X4')
    expect(entry).toBeDefined()
    if (!entry) return
    expect(entry.viaStopCount).toBe(8)
    for (const name of getKeyStops(entry, stops, 'tc')) {
      expect(name).not.toBe('Stop A')
      expect(name).not.toBe('Stop H')
    }
    expect(getKeyStops(entry, stops, 'tc', 2)).toHaveLength(2)
  })

  it('spreads picks across a long route', () => {
    const total = 30
    const stops = new Map<string, KmbStopSearchItem>()
    for (let i = 0; i < total; i += 1) stops.set(`s${i}`, makeStop(`s${i}`, `Stop ${i}`))
    const variants = [makeRoute('kmb', 'X3', 'Stop 0', `Stop ${total - 1}`, 'O')]
    const localRouteStops: KmbRouteStopLite[] = Array.from({ length: total }, (_, i) => ({
      co: 'kmb',
      route: 'X3',
      bound: 'O',
      serviceType: '1',
      seq: i + 1,
      stopId: `s${i}`,
      gtfsId: '',
      region: '',
    }))
    const index = buildRouteSearchIndex(variants, localRouteStops, stops)
    const entry = index.find((e) => e.key === 'kmb|X3')
    expect(entry).toBeDefined()
    if (!entry) return
    const keys = getKeyStops(entry, stops, 'tc')
    expect(keys.length).toBeGreaterThan(1)
    const positions = keys.map((name) => Number(name.replace('Stop ', '')))
    expect(Math.min(...positions)).toBeGreaterThan(0)
    expect(Math.max(...positions)).toBeLessThan(total - 1)
    for (let i = 1; i < positions.length; i += 1) {
      expect((positions[i] ?? 0) - (positions[i - 1] ?? 0)).toBeGreaterThan(1)
    }
  })
})

describe('haystack early-exit regression lock', () => {
  const stopIndex = buildRouteSearchIndex(routes, routeStops, stopsById)

  it('still matches stop-name queries the haystack prefilter must not drop', () => {
    for (const query of ['Mong Kok', '旺角']) {
      const hits = searchRouteIndex(stopIndex, query)
      expect(hits.map((h) => h.entry.key)).toContain('kmb|1A')
    }
  })

  it('returns no stop hits for a query absent from every haystack', () => {
    const hits = searchRouteIndex(stopIndex, 'zzz-no-such-place-zzz')
    expect(hits.filter((h) => h.matchReason?.kind === 'stop')).toEqual([])
  })
})
