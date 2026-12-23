import { describe, expect, it } from 'vitest'

import { buildAppVariantIndex, resolveAppVariantKey } from './headway-variants.mjs'

const APP_STOPS = new Map([
  ['LOHAS', { lat: 22.307, lng: 114.268 }],
  ['TKL', { lat: 22.304, lng: 114.252 }],
  ['TSW', { lat: 22.37, lng: 114.11 }],
  ['YAU_TONG', { lat: 22.313, lng: 114.238 }],
  ['CHOI_HUNG', { lat: 22.334, lng: 114.208 }],
  ['LAM_TIN', { lat: 22.31, lng: 114.237 }],
  ['CHEVALIER', { lat: 22.339, lng: 114.201 }],
  ['LOK_FU', { lat: 22.338, lng: 114.187 }],
  ['STOP_A', { lat: 22.3, lng: 114.17 }],
  ['STOP_B', { lat: 22.32, lng: 114.19 }],
])

const TD_STOPS = new Map([
  ['TD_LOHAS', [22.307, 114.268]],
  ['TD_TKL', [22.304, 114.252]],
  ['TD_TSW', [22.37, 114.11]],
  ['TD_YAU_TONG', [22.313, 114.238]],
  ['TD_CHOI_HUNG', [22.334, 114.208]],
  ['TD_LAM_TIN', [22.31, 114.237]],
  ['TD_CHEVALIER', [22.339, 114.201]],
  ['TD_LOK_FU', [22.338, 114.187]],
  ['TD_STOP_A', [22.3, 114.17]],
  ['TD_STOP_B', [22.32, 114.19]],
])

function appEntry(route, bound, serviceType, gtfsId, firstStop) {
  return {
    route,
    co: ['kmb'],
    bound: { kmb: bound },
    serviceType,
    gtfsId,
    stops: { kmb: [firstStop] },
  }
}

const APP_ROUTES = [
  appEntry('14D', 'O', '1', '8092', 'YAU_TONG'),
  appEntry('14D', 'I', '1', '8092', 'CHOI_HUNG'),
  appEntry('14D', 'O', '2', '8096', 'LAM_TIN'),
  appEntry('290X', 'O', '1', '8409', 'LOHAS'),
  appEntry('290X', 'I', '1', '8409', 'TSW'),
  appEntry('290X', 'O', '2', '1000512', 'TKL'),
  appEntry('290X', 'I', '2', '8680', 'TSW'),
  appEntry('290X', 'O', '3', '1000651', 'LOHAS'),
  appEntry('84M', 'O', '1', '1349', 'CHEVALIER'),
  appEntry('84M', 'O', '3', '1349', 'LOK_FU'),
  appEntry('NO_GTFS', 'O', '2', '', 'STOP_A'),
  appEntry('NO_GTFS', 'O', '3', '', 'STOP_B'),
]

function resolve(index, routeId, tdBound, firstStopId, short = '290X', co = 'kmb') {
  return resolveAppVariantKey(index.get(`${co}|${short}`), {
    co,
    short,
    routeId,
    tdBound,
    firstStopId,
    stopCoords: TD_STOPS,
  })
}

describe('buildAppVariantIndex', () => {
  it('keeps service types that share a first stop and maps LWB routes', () => {
    const index = buildAppVariantIndex(APP_ROUTES, APP_STOPS, {
      agencyToCo: { KMB: 'kmb' },
      lwbShortNames: new Set(['A31']),
    })
    expect(index.get('kmb|290X')?.filter((c) => c.flat === 22.307)).toHaveLength(2)
    const lwb = buildAppVariantIndex([appEntry('A31', 'O', '1', '999', 'STOP_A')], APP_STOPS, {
      agencyToCo: { KMB: 'kmb' },
      lwbShortNames: new Set(['A31']),
    })
    expect(lwb.get('lwb|A31')).toHaveLength(1)
  })
})

describe('resolveAppVariantKey', () => {
  it('separates 290X special workings by gtfsId even when first stops match', () => {
    const index = buildAppVariantIndex(APP_ROUTES, APP_STOPS, { agencyToCo: { KMB: 'kmb' } })
    expect(resolve(index, '8409', 'O', 'TD_LOHAS').key).toBe('kmb|290X|O|1')
    expect(resolve(index, '8409', 'I', 'TD_TSW').key).toBe('kmb|290X|I|1')
    expect(resolve(index, '1000512', 'O', 'TD_TKL').key).toBe('kmb|290X|O|2')
    expect(resolve(index, '1000651', 'O', 'TD_LOHAS').key).toBe('kmb|290X|O|3')
    // TD files 8680 under direction 1 while the app variant is inbound.
    expect(resolve(index, '8680', 'O', 'TD_TSW').key).toBe('kmb|290X|I|2')
  })

  it('separates 14D outbound variants by gtfsId', () => {
    const index = buildAppVariantIndex(APP_ROUTES, APP_STOPS, { agencyToCo: { KMB: 'kmb' } })
    expect(resolve(index, '8092', 'O', 'TD_YAU_TONG', '14D').key).toBe('kmb|14D|O|1')
    expect(resolve(index, '8092', 'I', 'TD_CHOI_HUNG', '14D').key).toBe('kmb|14D|I|1')
    expect(resolve(index, '8096', 'O', 'TD_LAM_TIN', '14D').key).toBe('kmb|14D|O|2')
  })

  it('uses first-stop proximity when one gtfsId covers two bounds', () => {
    const index = buildAppVariantIndex(APP_ROUTES, APP_STOPS, { agencyToCo: { KMB: 'kmb' } })
    expect(resolve(index, '1349', 'O', 'TD_CHEVALIER', '84M').key).toBe('kmb|84M|O|1')
    expect(resolve(index, '1349', 'O', 'TD_LOK_FU', '84M').key).toBe('kmb|84M|O|3')
  })

  it('falls back to unique first-stop proximity without a matching gtfsId', () => {
    const index = buildAppVariantIndex(APP_ROUTES, APP_STOPS, { agencyToCo: { KMB: 'kmb' } })
    expect(resolve(index, '9999', 'O', 'TD_STOP_A', 'NO_GTFS').key).toBe('kmb|NO_GTFS|O|2')
    expect(resolve(index, '9999', 'O', 'TD_STOP_B', 'NO_GTFS').key).toBe('kmb|NO_GTFS|O|3')
  })

  it('falls back to the merged serviceType 1 key when matching is ambiguous', () => {
    const ambiguousRoutes = [
      appEntry('AMBIG', 'O', '2', '', 'STOP_A'),
      appEntry('AMBIG', 'O', '3', '', 'STOP_A'),
    ]
    const index = buildAppVariantIndex(ambiguousRoutes, APP_STOPS, {
      agencyToCo: { KMB: 'kmb' },
    })
    const result = resolve(index, '9999', 'O', 'TD_STOP_A', 'AMBIG')
    expect(result.key).toBe('kmb|AMBIG|O|1')
    expect(result.reason).toBe('ambiguous')
  })
})
