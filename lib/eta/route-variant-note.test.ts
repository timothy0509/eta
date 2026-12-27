import { describe, expect, it } from 'vitest'

import {
  computeRouteVariantStopNotes,
  getRouteVariantStopNotesCached,
  type RouteVariantStopSource,
  type RouteVariantViaSource,
} from '@/lib/eta/route-variant-note'
import type { KmbStopSearchItem } from '@/lib/eta/types'

function variant(overrides: Partial<RouteVariantViaSource>): RouteVariantViaSource {
  return {
    key: 'ctb|A26|O|1|1000459',
    co: 'ctb',
    route: 'A26',
    bound: 'O',
    serviceType: '1',
    gtfsId: '1000459',
    operators: ['ctb'],
    origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
    ...overrides,
  }
}

const GTFS_IDS: Record<string, string> = {
  '1': '1000459',
  '2': '1000462',
  '3': '1000460',
  '4': '1000463',
}

function stop(stopId: string, seq: number, serviceType = '1', bound = 'O'): RouteVariantStopSource {
  return {
    co: 'ctb',
    route: 'A26',
    bound,
    serviceType,
    gtfsId: GTFS_IDS[serviceType] ?? '',
    seq,
    stopId,
  }
}

const NORMAL_STOPS = ['001792', '001725', '003550', '001837']

function stopInfo(
  stopId: string,
  nameEn: string,
  nameTc: string,
  lat = 0,
  lng = 0,
  isKmb = false
): [string, KmbStopSearchItem] {
  return [
    stopId,
    {
      stopId,
      nameEn,
      nameTc,
      nameSc: nameTc,
      lat,
      lng,
      isKmb,
    },
  ]
}

const STOPS_BY_ID = new Map<string, KmbStopSearchItem>([
  stopInfo('001792', 'Yau Tong', '油塘', 22.2972, 114.2371),
  stopInfo('001725', 'Tung Chung', '東涌', 22.289, 113.943),
  stopInfo(
    '003550',
    'HZMB Passenger Clearance Building',
    '港珠澳大橋旅檢大樓',
    22.31702,
    113.95084
  ),
  stopInfo(
    '001837',
    'Airport (Ground Transportation Centre)',
    '機場 (地面運輸中心)',
    22.31416,
    113.93691
  ),
  stopInfo('001844', 'Cathay Pacific City, Scenic Road', '國泰城, 觀景路', 22.29764, 113.93332),
  stopInfo(
    '002672',
    'AsiaWorld-Expo, Airport Expo Boulevard',
    '亞洲國際博覽館, 航展道',
    22.31938,
    113.94047
  ),
  stopInfo(
    '003304',
    'Hong Kong SkyCity Marriott Hotel, Sky City Road East',
    '香港天際萬豪酒店, 航天城東路',
    22.31707,
    113.94312
  ),
  stopInfo('009999', 'Somewhere Else', '其他地方', 22.3, 114.1),
])

function rowsForService(serviceType: string, stops: string[]): RouteVariantStopSource[] {
  return stops.map((stopId, index) => stop(stopId, index + 1, serviceType))
}

describe('computeRouteVariantStopNotes', () => {
  it('summarises A26 specials by their extra places and clusters stops in one complex', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'cathay', serviceType: '2', gtfsId: '1000462' }),
      variant({ key: 'awe', serviceType: '3', gtfsId: '1000460' }),
      variant({ key: 'both', serviceType: '4', gtfsId: '1000463' }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001792', '001725', '001844', '003550', '001837']),
      ...rowsForService('3', ['001792', '001725', '002672', '003304', '003550', '001837']),
      ...rowsForService('4', [
        '001792',
        '001725',
        '001844',
        '002672',
        '003304',
        '003550',
        '001837',
      ]),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('normal')).toBeUndefined()
    expect(result.get('cathay')).toEqual({
      kind: 'via',
      stops: ['Cathay Pacific City'],
      total: 1,
    })
    expect(result.get('awe')).toEqual({ kind: 'via', stops: ['AsiaWorld-Expo'], total: 2 })
    expect(result.get('both')).toEqual({
      kind: 'via',
      stops: ['Cathay Pacific City', 'AsiaWorld-Expo'],
      total: 3,
    })
  })

  it('uses localized place names and skips street suffixes', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'both', serviceType: '4', gtfsId: '1000463' }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('4', [
        '001792',
        '001725',
        '001844',
        '002672',
        '003304',
        '003550',
        '001837',
      ]),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'tc',
    })

    expect(result.get('both')).toEqual({
      kind: 'via',
      stops: ['國泰城', '亞洲國際博覽館'],
      total: 3,
    })
  })

  it('lists skipped stops instead of added ones when a special has fewer stops', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'express', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001792', '001844', '001837']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('express')).toEqual({
      kind: 'skips',
      stops: ['Tung Chung', 'HZMB Passenger Clearance Building'],
      total: 2,
    })
  })

  it('ignores specials whose termini differ from the normal variant', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({
        key: 'short',
        serviceType: '2',
        gtfsId: '1000462',
      }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001792', '001725', '001844']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.size).toBe(0)
  })

  it('returns nothing when no normal baseline exists or the stops are identical', () => {
    const onlySpecials = computeRouteVariantStopNotes({
      variants: [variant({ key: 'special', serviceType: '2', gtfsId: '1000462' })],
      routeStops: rowsForService('2', [...NORMAL_STOPS, '001844']),
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })
    expect(onlySpecials.size).toBe(0)

    const identical = computeRouteVariantStopNotes({
      variants: [
        variant({ key: 'normal' }),
        variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
      ],
      routeStops: [...rowsForService('1', NORMAL_STOPS), ...rowsForService('2', NORMAL_STOPS)],
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })
    expect(identical.size).toBe(0)
  })

  it('only reads stops for the route being summarised', () => {
    const variants = [
      variant({ key: 'normal', route: 'A26' }),
      variant({ key: 'special', route: 'A26', serviceType: '2', gtfsId: '1000462' }),
    ]
    const otherRouteRows = [...NORMAL_STOPS, '009999'].map((stopId, index) => ({
      ...stop(stopId, index + 1, '1'),
      route: 'A29',
    }))
    const stops = [
      ...otherRouteRows,
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001792', '001725', '001844', '003550', '001837']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['Cathay Pacific City'],
      total: 1,
    })
  })

  it('ranks changed stops by how many routes serve them and keeps only the top two', () => {
    const rankStops = new Map<string, KmbStopSearchItem>([
      stopInfo('N1', 'Main Origin', '主起點', 22.3, 114.0),
      stopInfo('N2', 'Stop Two', '站二', 22.31, 114.0),
      stopInfo('N3', 'Stop Three', '站三', 22.32, 114.0),
      stopInfo('N4', 'Stop Four', '站四', 22.33, 114.0),
      stopInfo('N5', 'Stop Five', '站五', 22.34, 114.0),
      stopInfo('N6', 'Main Destination', '主終點', 22.35, 114.0),
      stopInfo('M2', 'Extra Two', '加二', 22.3, 114.02),
      stopInfo('M3', 'Extra Three', '加三', 22.31, 114.02),
      stopInfo('M4', 'Extra Four', '加四', 22.32, 114.02),
      stopInfo('M5', 'Extra Five', '加五', 22.33, 114.02),
    ])
    const otherRouteRows = (stopId: string, prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        co: 'kmb',
        route: `${prefix}${index + 1}`,
        bound: 'O',
        serviceType: '1',
        gtfsId: '',
        seq: 1,
        stopId,
      }))
    const normalVariant = variant({
      key: 'normal',
      co: 'kmb',
      route: 'X1',
      gtfsId: '1',
      operators: ['kmb'],
    })
    const expressVariant = variant({
      key: 'express',
      co: 'kmb',
      route: 'X1',
      serviceType: '2',
      gtfsId: '2',
      operators: ['kmb'],
    })
    const viaVariant = variant({
      key: 'via',
      co: 'kmb',
      route: 'X2',
      serviceType: '2',
      gtfsId: '4',
      operators: ['kmb'],
    })

    const skipped = computeRouteVariantStopNotes({
      variants: [normalVariant, expressVariant],
      routeStops: [
        ...['N1', 'N2', 'N3', 'N4', 'N5', 'N6'].map((stopId, index) => ({
          co: 'kmb',
          route: 'X1',
          bound: 'O',
          serviceType: '1',
          gtfsId: '1',
          seq: index + 1,
          stopId,
        })),
        ...['N1', 'N6'].map((stopId, index) => ({
          co: 'kmb',
          route: 'X1',
          bound: 'O',
          serviceType: '2',
          gtfsId: '2',
          seq: index + 1,
          stopId,
        })),
        ...otherRouteRows('N5', 'R', 4),
        ...otherRouteRows('N3', 'S', 2),
        ...otherRouteRows('N4', 'T', 1),
      ],
      stopsById: rankStops,
      lang: 'en',
    })
    expect(skipped.get('express')).toEqual({
      kind: 'skips',
      stops: ['Stop Three', 'Stop Five'],
      total: 4,
    })

    const added = computeRouteVariantStopNotes({
      variants: [
        variant({
          key: 'normal2',
          co: 'kmb',
          route: 'X2',
          gtfsId: '3',
          operators: ['kmb'],
        }),
        viaVariant,
      ],
      routeStops: [
        ...['N1', 'N6'].map((stopId, index) => ({
          co: 'kmb',
          route: 'X2',
          bound: 'O',
          serviceType: '1',
          gtfsId: '3',
          seq: index + 1,
          stopId,
        })),
        ...['N1', 'M2', 'M3', 'M4', 'M5', 'N6'].map((stopId, index) => ({
          co: 'kmb',
          route: 'X2',
          bound: 'O',
          serviceType: '2',
          gtfsId: '4',
          seq: index + 1,
          stopId,
        })),
        ...otherRouteRows('M5', 'U', 4),
        ...otherRouteRows('M3', 'V', 2),
        ...otherRouteRows('M4', 'W', 1),
      ],
      stopsById: rankStops,
      lang: 'en',
    })
    expect(added.get('via')).toEqual({
      kind: 'via',
      stops: ['Extra Three', 'Extra Five'],
      total: 4,
    })
  })

  it('counts each route once even when multiple service variants serve a stop', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('N1', 'Main Origin', '主起點', 22.3, 114.0),
      stopInfo('N6', 'Main Destination', '主終點', 22.35, 114.0),
      stopInfo('M3', 'Extra Three', '加三', 22.31, 114.02),
      stopInfo('M4', 'Extra Four', '加四', 22.32, 114.02),
      stopInfo('M5', 'Extra Five', '加五', 22.33, 114.02),
    ])
    const normalVariant = variant({
      key: 'normal',
      co: 'kmb',
      route: 'V1',
      gtfsId: '1',
      operators: ['kmb'],
    })
    const specialVariant = variant({
      key: 'special',
      co: 'kmb',
      route: 'V1',
      serviceType: '2',
      gtfsId: '2',
      operators: ['kmb'],
    })
    const routeRow = (stopId: string, route: string, serviceType = '1', gtfsId = '') => ({
      co: 'kmb',
      route,
      bound: 'O',
      serviceType,
      gtfsId,
      seq: 1,
      stopId,
    })
    const routeStops = [
      ...['N1', 'N6'].map((stopId) => routeRow(stopId, 'V1', '1', '1')),
      ...['N1', 'M3', 'M4', 'M5', 'N6'].map((stopId) => routeRow(stopId, 'V1', '2', '2')),
      // Four service variants of A1 count as one route.
      ...[1, 2, 3, 4].map((variantIndex) =>
        routeRow('M3', 'A1', String(variantIndex), `a${variantIndex}`)
      ),
      routeRow('M4', 'B1'),
      routeRow('M4', 'C1'),
      routeRow('M5', 'D1'),
      routeRow('M5', 'E1'),
      routeRow('M5', 'F1'),
    ]

    const result = computeRouteVariantStopNotes({
      variants: [normalVariant, specialVariant],
      routeStops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['Extra Four', 'Extra Five'],
      total: 3,
    })
  })

  it('skips the note when only the opposite bound normal matches the termini', () => {
    const variants = [
      variant({ key: 'normal', bound: 'I' }),
      variant({ key: 'special', bound: 'O', serviceType: '2', gtfsId: '1000462' }),
    ]
    const routeStops = [
      ...NORMAL_STOPS.map((stopId, index) => ({
        co: 'ctb',
        route: 'A26',
        bound: 'I',
        serviceType: '1',
        gtfsId: '1000459',
        seq: index + 1,
        stopId,
      })),
      ...['001792', '001725', '001844', '003550', '001837'].map((stopId, index) => ({
        co: 'ctb',
        route: 'A26',
        bound: 'O',
        serviceType: '2',
        gtfsId: '1000462',
        seq: index + 1,
        stopId,
      })),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('special')).toBeUndefined()
  })

  it('names the top two skipped stops while keeping the full skipped total', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'express', serviceType: '2', gtfsId: '1000462' }),
    ]
    const routeStops = [
      ...rowsForService('1', ['001792', '001725', '002672', '003304', '001837']),
      ...rowsForService('2', ['001792', '001837']),
      ...['002672', '003304'].map((stopId, index) => ({
        co: 'ctb',
        route: 'E11',
        bound: 'O',
        serviceType: '1',
        gtfsId: '',
        seq: index + 1,
        stopId,
      })),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('express')).toEqual({
      kind: 'skips',
      stops: ['Tung Chung', 'AsiaWorld-Expo'],
      total: 3,
    })
  })

  it('names both nearby skipped stops when only two stops are skipped', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'express', serviceType: '2', gtfsId: '1000462' }),
    ]
    const routeStops = [
      ...rowsForService('1', ['001792', '002672', '003304', '001837']),
      ...rowsForService('2', ['001792', '001837']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('express')).toEqual({
      kind: 'skips',
      stops: ['AsiaWorld-Expo', 'Hong Kong SkyCity Marriott Hotel'],
      total: 2,
    })
  })

  it('falls back to a partner operator when primary operator stops are missing', () => {
    const variants = [
      variant({ key: 'normal', co: 'kmb', operators: ['kmb', 'ctb'] }),
      variant({
        key: 'special',
        co: 'kmb',
        operators: ['kmb', 'ctb'],
        serviceType: '2',
        gtfsId: '1000462',
      }),
    ]
    const routeStops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001792', '001725', '001844', '003550', '001837']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['Cathay Pacific City'],
      total: 1,
    })
  })

  it('reports where a special departs from when only its start differs', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({
        key: 'later-start',
        serviceType: '2',
        gtfsId: '1000462',
        origin: { en: 'HZMB Port', tc: '港珠澳端口岸', sc: '港珠澳端口岸' },
      }),
      variant({
        key: 'new-origin',
        serviceType: '3',
        gtfsId: '1000460',
        origin: { en: 'Upper Sau Mau Ping', tc: '上秀茂坪', sc: '上秀茂坪' },
      }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['003550', '001837']),
      ...rowsForService('3', ['001844', '003550', '001837']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('later-start')).toEqual({
      kind: 'origin',
      stops: ['HZMB Port'],
      total: 1,
    })
    expect(result.get('new-origin')).toEqual({
      kind: 'origin',
      stops: ['Upper Sau Mau Ping'],
      total: 1,
    })
  })

  it('detects multi-stop start differences and falls back when the upstream origin is unchanged', () => {
    const variants = [
      variant({
        key: 'normal',
        origin: { en: 'Lam Tin (Kwong Tin Estate)', tc: '藍田(廣田邨)', sc: '蓝田(广田邨)' },
      }),
      variant({
        key: 'kmb16',
        serviceType: '2',
        gtfsId: '1000462',
        origin: { en: 'Ping Tin', tc: '平田', sc: '平田' },
      }),
      variant({
        key: 'ctb18x',
        serviceType: '3',
        gtfsId: '1000460',
        origin: { en: 'Lam Tin (Kwong Tin Estate)', tc: '藍田(廣田邨)', sc: '蓝田(广田邨)' },
      }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001844', '009999', '003550', '001837']),
      ...rowsForService('3', ['001844', '009999', '001792', '001725', '003550', '001837']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('kmb16')).toEqual({
      kind: 'origin',
      stops: ['Ping Tin'],
      total: 1,
    })
    expect(result.get('ctb18x')).toEqual({
      kind: 'origin',
      stops: ['Cathay Pacific City'],
      total: 1,
    })
  })

  it('reports a later start together with a stop skipped after it', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('S1', 'Stop One', '站一'),
      stopInfo('S2', 'Stop Two', '站二'),
      stopInfo('S3', 'Stop Three', '站三'),
      stopInfo('S4', 'Stop Four', '站四'),
      stopInfo('S5', 'Stop Five', '站五'),
      stopInfo('S6', 'Stop Six', '站六'),
      stopInfo('S7', 'Stop Seven', '站七'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({
        key: 'later-skip',
        serviceType: '2',
        gtfsId: '1000462',
        origin: { en: 'Late Origin', tc: '後起點', sc: '后起点' },
      }),
    ]
    const stops = [
      ...rowsForService('1', ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']),
      ...rowsForService('2', ['S3', 'S4', 'S6', 'S7']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('later-skip')).toEqual({
      kind: 'skips',
      origin: 'Late Origin',
      stops: ['Stop Five'],
      total: 1,
    })
  })

  it('keeps an exclusive start but includes the skipped-stop characteristics of the baseline', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('N0', 'Normal Origin', '正常起點'),
      stopInfo('C', 'Stop C', '站 C'),
      stopInfo('D', 'Stop D', '站 D'),
      stopInfo('E', 'Stop E', '站 E'),
      stopInfo('F', 'Stop F', '站 F'),
      stopInfo('K', 'Skipped One', '略過一'),
      stopInfo('L', 'Skipped Two', '略過二'),
      stopInfo('X', 'Special Via', '特別途經'),
      stopInfo('J', 'Join Stop', '匯合站'),
      stopInfo('T1', 'Terminus', '總站'),
      stopInfo('X0', 'Lohas Park Station', '康城站'),
      stopInfo('X1', 'Exclusive Stop', '獨有站'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special-2', serviceType: '2', gtfsId: '1000462' }),
      variant({
        key: 'special-3',
        serviceType: '3',
        gtfsId: '1000460',
        origin: { en: 'Lohas Park Station', tc: '康城站', sc: '康城站' },
      }),
    ]
    const stops = [
      ...rowsForService('1', ['N0', 'C', 'D', 'E', 'F', 'K', 'L', 'J', 'T1']),
      ...rowsForService('2', ['N0', 'C', 'D', 'E', 'F', 'X', 'J', 'T1']),
      ...rowsForService('3', ['X0', 'X1', 'C', 'D', 'E', 'F', 'X', 'J', 'T1']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special-2')).toEqual({
      kind: 'skips',
      stops: ['Skipped One', 'Skipped Two'],
      total: 2,
    })
    expect(result.get('special-3')).toEqual({
      kind: 'skips',
      origin: 'Lohas Park Station',
      stops: ['Skipped One', 'Skipped Two'],
      total: 2,
    })
  })

  it('describes the added path when the origin name matches despite a different stop id', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('A1', 'Tin Tsz Bus Terminus', '天慈總站'),
      stopInfo('A2', 'Tin Tsz Bus Terminus', '天慈總站'),
      stopInfo('N1', 'Normal Only', '正常獨有'),
      stopInfo('X1', 'Wetland Park', '香港濕地公園'),
      stopInfo('X2', 'Tin Shui Wai Station', '天水圍站'),
      stopInfo('S1', 'Shared One', '共用一'),
      stopInfo('S2', 'Shared Two', '共用二'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special-6', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', ['A1', 'N1', 'S1', 'S2']),
      ...rowsForService('2', ['A2', 'X1', 'X2', 'S1', 'S2']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special-6')).toEqual({
      kind: 'via',
      stops: ['Wetland Park', 'Tin Shui Wai Station'],
      total: 2,
      skipped: {
        stops: ['Normal Only'],
        total: 1,
      },
    })
  })

  it('uses the name fallback for B1 style repeated stops with different ids', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('T1', 'Tin Tsz Bus Terminus', '天慈總站'),
      stopInfo('T2', 'Tin Tsz Bus Terminus', '天慈總站'),
      stopInfo('Y1', 'Yiu Shing House', '耀盛樓'),
      stopInfo('Y2', 'Yiu Shing House', '耀盛樓'),
      stopInfo('N1', 'Normal Only', '正常獨有'),
      stopInfo('X1', 'Kenswood Court', '景湖居'),
      stopInfo('X2', 'Lynwood Court', '麗湖居'),
      stopInfo('S1', 'Shared One', '共用一'),
      stopInfo('S2', 'Shared Two', '共用二'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', ['T1', 'Y1', 'N1', 'S1', 'S2']),
      ...rowsForService('2', ['T2', 'X1', 'X2', 'Y2', 'S1', 'S2']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['Kenswood Court', 'Lynwood Court'],
      total: 2,
      skipped: {
        stops: ['Normal Only'],
        total: 1,
      },
    })
  })

  it('combines an origin change with the added stop after a mid-route diversion', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({
        key: 'detour',
        serviceType: '4',
        gtfsId: '1000463',
        origin: { en: 'Cathay Pacific City', tc: '國泰城', sc: '国泰城' },
      }),
    ]
    const stops = [
      ...rowsForService('1', ['001792', '001725', '003550', '001837', '001844', '009999']),
      ...rowsForService('4', ['002672', '001725', '003550', '003304', '001844', '009999']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('detour')).toEqual({
      kind: 'via',
      origin: 'Cathay Pacific City',
      stops: ['Hong Kong SkyCity Marriott Hotel'],
      total: 1,
      skipped: {
        stops: ['Airport (Ground Transportation Centre)'],
        total: 1,
      },
    })
  })

  it('falls back to the origin when both origin and destination differ', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('A1', 'Normal Origin', '正常起點'),
      stopInfo('A2', 'Normal Middle', '正常中途'),
      stopInfo('A3', 'Normal Destination', '正常總站'),
      stopInfo('B1', 'Special Origin', '特別起點'),
      stopInfo('B2', 'Special Destination', '特別總站'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({
        key: 'both-different',
        serviceType: '2',
        gtfsId: '1000462',
        origin: { en: 'Special Origin', tc: '特別起點', sc: '特别起点' },
      }),
    ]
    const stops = [...rowsForService('1', ['A1', 'A2', 'A3']), ...rowsForService('2', ['B1', 'B2'])]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('both-different')).toEqual({
      kind: 'origin',
      stops: ['Special Origin'],
      total: 1,
    })
  })

  it('keeps skipped stops when a circular return leg serves the same place name', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('A', 'Origin', '起點'),
      stopInfo('B', 'Shared Place B', '相同地點乙'),
      stopInfo('C', 'Shared Place C', '相同地點丙'),
      stopInfo('D', 'Skipped Place D', '略過地點丁'),
      stopInfo('B2', 'Shared Place B', '相同地點乙'),
      stopInfo('C2', 'Shared Place C', '相同地點丙'),
      stopInfo('Z', 'Added Place Z', '新增地點丙'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', ['A', 'B', 'C', 'D', 'B2', 'C2', 'A']),
      ...rowsForService('2', ['A', 'Z', 'B2', 'C2', 'A']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'skips',
      stops: ['Shared Place B', 'Shared Place C'],
      total: 3,
    })
  })

  it('does not add an origin when the first stop matches despite a different endpoint label', () => {
    const variants = [
      variant({
        key: 'normal',
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
      }),
      variant({
        key: 'special',
        serviceType: '2',
        gtfsId: '1000462',
        origin: { en: 'Yau Tong (via Something)', tc: '油塘 (經某處)', sc: '油塘 (经某处)' },
      }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001792', '001725', '001844', '003550', '001837']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['Cathay Pacific City'],
      total: 1,
    })
  })

  it('does not reuse a sibling special to invent an origin when the normal starts at the same stop', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('A1', 'Normal Origin', '正常起點'),
      stopInfo('S1', 'Normal Middle', '正常中途'),
      stopInfo('S2', 'Normal Destination', '正常終點'),
      stopInfo('X1', 'Extra One', '新增一'),
      stopInfo('X2', 'Extra Two', '新增二'),
      stopInfo('T1', 'Special Destination', '特別終點'),
      stopInfo('B1', 'Other Special Origin', '其他特別起點'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
      variant({
        key: 'sibling',
        serviceType: '3',
        gtfsId: '1000460',
        origin: { en: 'Other Special Origin', tc: '其他特別起點', sc: '其他特别起点' },
      }),
    ]
    const stops = [
      ...rowsForService('1', ['A1', 'S1', 'S2']),
      ...rowsForService('2', ['A1', 'X1', 'X2', 'T1']),
      ...rowsForService('3', ['B1', 'X1', 'X2', 'T1']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toBeUndefined()
  })

  it('keeps a CTB origin change when only the street matches the endpoint name', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('O1', 'Yau Tong, Lei Yue Mun Road', '油塘, 鯉魚門道'),
      stopInfo('O2', 'Yau Tong, Kwun Tong Road', '油塘, 觀塘道'),
      stopInfo('S1', 'Shared One', '共用一'),
      stopInfo('S2', 'Shared Two', '共用二'),
    ])
    const variants = [
      variant({
        key: 'normal',
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
      }),
      variant({
        key: 'special',
        serviceType: '2',
        gtfsId: '1000462',
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
      }),
    ]
    const stops = [
      ...rowsForService('1', ['O1', 'S1', 'S2']),
      ...rowsForService('2', ['O2', 'S1', 'S2']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'origin',
      stops: ['Yau Tong'],
      total: 1,
    })
  })

  it('still cancels CTB stops with the same full name and street', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('O1', 'Yau Tong, Lei Yue Mun Road', '油塘, 鯉魚門道'),
      stopInfo('O2', 'Yau Tong, Lei Yue Mun Road', '油塘, 鯉魚門道'),
      stopInfo('N1', 'Normal Only', '正常獨有'),
      stopInfo('X1', 'Extra Stop', '新增站'),
      stopInfo('S1', 'Shared One', '共用一'),
      stopInfo('S2', 'Shared Two', '共用二'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', ['O1', 'N1', 'S1', 'S2']),
      ...rowsForService('2', ['O2', 'X1', 'S1', 'S2']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['Extra Stop'],
      total: 1,
      skipped: {
        stops: ['Normal Only'],
        total: 1,
      },
    })
  })

  it('matches a re-keyed destination by full name when choosing the normal baseline', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('A', 'Origin', '起點'),
      stopInfo('M', 'Normal Only', '正常獨有'),
      stopInfo('X', 'Extra Stop', '新增站'),
      stopInfo('Z1', 'Tin Shui Wai Station', '天水圍站'),
      stopInfo('Z2', 'Tin Shui Wai Station', '天水圍站'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', ['A', 'M', 'Z1']),
      ...rowsForService('2', ['A', 'X', 'Z2']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['Extra Stop'],
      total: 1,
      skipped: {
        stops: ['Normal Only'],
        total: 1,
      },
    })
  })

  it('uses KMB stop-code-stripped names as the fallback in non-English locales', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('K1', 'Tin Tsz Bus Terminus (WT916)', '天慈總站 (WT916)', 0, 0, true),
      stopInfo('K2', 'Tin Tsz Bus Terminus (WT917)', '天慈總站 (WT917)', 0, 0, true),
      stopInfo('N1', 'Normal Only (AA101)', '正常獨有 (AA101)', 0, 0, true),
      stopInfo('X1', 'Wetland Park (BB202)', '香港濕地公園 (BB202)', 0, 0, true),
      stopInfo('S1', 'Shared One', '共用一', 0, 0, false),
      stopInfo('S2', 'Shared Two', '共用二', 0, 0, false),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', ['K1', 'N1', 'S1', 'S2']),
      ...rowsForService('2', ['K2', 'X1', 'S1', 'S2']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'tc',
    })

    expect(result.get('special')).toEqual({
      kind: 'via',
      stops: ['香港濕地公園'],
      total: 1,
      skipped: {
        stops: ['正常獨有'],
        total: 1,
      },
    })
  })

  it('cancels only the matched count when duplicate skipped names outnumber added names', () => {
    const stopsById = new Map<string, KmbStopSearchItem>([
      stopInfo('A', 'Origin', '起點'),
      stopInfo('P1', 'Duplicate Place', '重複地點'),
      stopInfo('P2', 'Duplicate Place', '重複地點'),
      stopInfo('P3', 'Duplicate Place', '重複地點'),
      stopInfo('S1', 'Shared One', '共用一'),
      stopInfo('S2', 'Shared Two', '共用二'),
    ])
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'special', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', ['A', 'P1', 'P2', 'S1', 'S2']),
      ...rowsForService('2', ['A', 'P3', 'S1', 'S2']),
    ]

    const result = computeRouteVariantStopNotes({
      variants,
      routeStops: stops,
      stopsById,
      lang: 'en',
    })

    expect(result.get('special')).toEqual({
      kind: 'skips',
      stops: ['Duplicate Place'],
      total: 1,
    })
  })

  it('caches derived notes by route data, variants, stop map and language', () => {
    const variants = [
      variant({ key: 'normal' }),
      variant({ key: 'cathay', serviceType: '2', gtfsId: '1000462' }),
    ]
    const stops = [
      ...rowsForService('1', NORMAL_STOPS),
      ...rowsForService('2', ['001792', '001725', '001844', '003550', '001837']),
    ]

    const first = getRouteVariantStopNotesCached({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })
    const second = getRouteVariantStopNotesCached({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'en',
    })
    expect(second).toBe(first)
    expect(second.get('cathay')).toEqual({
      kind: 'via',
      stops: ['Cathay Pacific City'],
      total: 1,
    })

    const tc = getRouteVariantStopNotesCached({
      variants,
      routeStops: stops,
      stopsById: STOPS_BY_ID,
      lang: 'tc',
    })
    expect(tc).not.toBe(first)
    expect(tc.get('cathay')).toEqual({ kind: 'via', stops: ['國泰城'], total: 1 })
  })
})
