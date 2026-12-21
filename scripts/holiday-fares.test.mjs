import { describe, expect, it } from 'vitest'

import { buildRouteHolidayMappings, mapFareTableToHoliday } from './holiday-fares.mjs'

describe('buildRouteHolidayMappings', () => {
  it('maps weekday tiers to holiday tiers by majority vote', () => {
    const entries = [
      {
        route: '1',
        co: ['nlb'],
        serviceType: '1',
        stops: { nlb: ['A', 'B', 'C'] },
        bound: { nlb: 'O' },
        fares: ['12.7', '11.9'],
        faresHoliday: ['21.4', '20.0'],
      },
      {
        route: '1',
        co: ['nlb'],
        serviceType: '2',
        stops: { nlb: ['B', 'C'] },
        bound: { nlb: 'O' },
        fares: ['11.9'],
        faresHoliday: ['21.4', '20.0'],
      },
    ]
    const mappings = buildRouteHolidayMappings(entries)
    expect(mappings.get('nlb|1|O')?.differs).toBe(true)
    expect(mappings.get('nlb|1|O')?.map.get(12.7)).toBe(21.4)
    expect(mappings.get('nlb|1|O')?.map.get(11.9)).toBe(20)
  })

  it('keeps outbound and inbound fare mappings separate', () => {
    const entries = [
      {
        route: '2',
        co: ['nlb'],
        stops: { nlb: ['A', 'B', 'C'] },
        bound: { nlb: 'O' },
        fares: ['12.7', '11.9'],
        faresHoliday: ['21.4', '20.0'],
      },
      {
        route: '2',
        co: ['nlb'],
        stops: { nlb: ['X', 'Y', 'Z'] },
        bound: { nlb: 'I' },
        fares: ['12.7', '11.9'],
        faresHoliday: ['20.0', '18.0'],
      },
    ]
    const mappings = buildRouteHolidayMappings(entries)
    expect(mappings.get('nlb|2|O')?.map.get(12.7)).toBe(21.4)
    expect(mappings.get('nlb|2|I')?.map.get(12.7)).toBe(20)
  })

  it('uses a route-only key when the entry has no bound', () => {
    const entries = [
      {
        route: '3',
        co: ['nlb'],
        stops: { nlb: ['A', 'B'] },
        fares: ['3.9'],
        faresHoliday: ['5.1'],
      },
    ]
    const mappings = buildRouteHolidayMappings(entries)
    expect(mappings.get('nlb|3')?.map.get(3.9)).toBe(5.1)
  })

  it('ignores routes with identical or zero holiday fares', () => {
    const entries = [
      {
        route: '37',
        co: ['nlb'],
        stops: { nlb: ['A', 'B'] },
        fares: ['3.9'],
        faresHoliday: ['0.0'],
      },
      {
        route: 'B2',
        co: ['nlb'],
        stops: { nlb: ['A', 'B'] },
        fares: ['15.8'],
        faresHoliday: ['15.8'],
      },
    ]
    const mappings = buildRouteHolidayMappings(entries)
    expect(mappings.get('nlb|37')?.differs ?? false).toBe(false)
    expect(mappings.get('nlb|B2')?.differs ?? false).toBe(false)
  })

  it('reads per-company holiday tables', () => {
    const entries = [
      {
        route: 'J1',
        co: ['kmb', 'ctb'],
        stops: { kmb: ['A', 'B'], ctb: ['A', 'B'] },
        fares: { kmb: ['10'], ctb: ['9'] },
        faresHoliday: { kmb: ['12'], ctb: [] },
      },
    ]
    const mappings = buildRouteHolidayMappings(entries)
    expect(mappings.get('kmb|J1')?.map.get(10)).toBe(12)
    expect(mappings.get('ctb|J1')).toBeUndefined()
  })
})

describe('mapFareTableToHoliday', () => {
  it('maps every matrix price and returns null when unchanged', () => {
    const fares = [
      [
        [1, 2.8],
        [3, 12.7],
      ],
      null,
    ]
    const mapping = {
      differs: true,
      map: new Map([
        [2.8, 5.6],
        [12.7, 21.4],
      ]),
    }
    expect(mapFareTableToHoliday(fares, mapping)).toEqual([
      [
        [1, 5.6],
        [3, 21.4],
      ],
      null,
    ])
    expect(mapFareTableToHoliday(fares, { differs: false, map: mapping.map })).toBeNull()
  })

  it('bails out instead of inventing a holiday price for an unmapped tier', () => {
    const fares = [
      [
        [1, 2.8],
        [3, 15.4],
      ],
      null,
    ]
    const mapping = {
      differs: true,
      map: new Map([
        [2.8, 5.6],
        [12.7, 21.4],
      ]),
    }
    expect(mapFareTableToHoliday(fares, mapping)).toBeNull()
  })
})
