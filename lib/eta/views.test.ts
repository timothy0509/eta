import { describe, expect, it } from 'vitest'

import type { KmbEtaEntryWithLeg } from '@/lib/eta/client'
import {
  collectViewStopIds,
  createViewEntry,
  filterViewStopEtas,
  getViewEntryRouteBadges,
  makeViewEntryId,
  orderViewStopSections,
  resolveViewStopOrder,
  sortGroupsBySoonest,
} from './views'

function eta(overrides: Partial<KmbEtaEntryWithLeg>): KmbEtaEntryWithLeg {
  return {
    co: 'kmb',
    route: '1A',
    dir: 'O',
    service_type: '1',
    seq: 1,
    stop: 'S1',
    dest_en: 'Destination',
    dest_tc: '目的地',
    dest_sc: '目的地',
    eta_seq: 1,
    eta: new Date(Date.now() + 60_000).toISOString(),
    rmk_en: '',
    rmk_tc: '',
    rmk_sc: '',
    data_timestamp: new Date().toISOString(),
    leg: null,
    ...overrides,
  }
}

describe('createViewEntry', () => {
  it('builds a stable id from stops and route filter', () => {
    const entry = createViewEntry({
      stopIds: [' S1 ', 'S1', 'S2'],
      route: ' 1A ',
      entries: [{ variantKey: 'kmb|1A|O|1' }],
    })
    expect(entry).toMatchObject({
      id: makeViewEntryId(['S1', 'S2'], '1A', [{ variantKey: 'kmb|1A|O|1' }]),
      stopIds: ['S1', 'S2'],
      route: '1A',
    })
    expect(entry?.entries).toEqual([{ variantKey: 'kmb|1A|O|1' }])
  })

  it('drops empty route fields and returns null without stop ids', () => {
    expect(createViewEntry({ stopIds: [] })).toBeNull()
    const entry = createViewEntry({ stopIds: ['S1'], route: '  ', entries: [] })
    expect(entry).not.toBeNull()
    expect(entry).not.toHaveProperty('route')
    expect(entry).not.toHaveProperty('entries')
  })
})

describe('collectViewStopIds', () => {
  it('unions stop ids across entries in order without duplicates', () => {
    const entries = [
      createViewEntry({ stopIds: ['S2', 'S1'] })!,
      createViewEntry({ stopIds: ['S1', 'S3'] })!,
    ]
    expect(collectViewStopIds(entries)).toEqual(['S2', 'S1', 'S3'])
  })
})

describe('getViewEntryRouteBadges', () => {
  it('uses direction variants over route text and dedupes routes', () => {
    const entry = createViewEntry({
      stopIds: ['S1'],
      route: '9',
      entries: [
        { variantKey: 'kmb|102|O|1' },
        { variantKey: 'kmb|1A|I|1' },
        { variantKey: 'kmb|1A|O|1' },
      ],
    })!
    expect(getViewEntryRouteBadges(entry)).toEqual([
      { route: '1A', co: 'kmb' },
      { route: '102', co: 'kmb' },
    ])
  })

  it('splits route text and resolves the company', () => {
    const entry = createViewEntry({ stopIds: ['S1'], route: ' 68x, 40, 68X ' })!
    expect(getViewEntryRouteBadges(entry)).toEqual([
      { route: '40', co: 'kmb' },
      { route: '68X', co: 'kmb' },
    ])
  })

  it('returns no badges for an unfiltered entry', () => {
    const entry = createViewEntry({ stopIds: ['S1'] })!
    expect(getViewEntryRouteBadges(entry)).toEqual([])
  })
})

describe('filterViewStopEtas', () => {
  const etas = [
    eta({ route: '1A', dir: 'O' }),
    eta({ route: '1A', dir: 'I' }),
    eta({ route: '2B', dir: 'O' }),
  ]

  it('keeps every route when the stop entry is unfiltered', () => {
    const entry = createViewEntry({ stopIds: ['S1'] })!
    expect(filterViewStopEtas([entry], 'S1', etas)).toHaveLength(3)
  })

  it('filters by route text', () => {
    const entry = createViewEntry({ stopIds: ['S1'], route: '2b' })!
    expect(filterViewStopEtas([entry], 'S1', etas).map((item) => item.route)).toEqual(['2B'])
  })

  it('filters by exact variant direction', () => {
    const entry = createViewEntry({
      stopIds: ['S1'],
      entries: [{ variantKey: 'kmb|1A|I|1' }],
    })!
    expect(filterViewStopEtas([entry], 'S1', etas).map((item) => item.dir)).toEqual(['I'])
  })

  it('unions filters when several entries reference the same stop', () => {
    const first = createViewEntry({ stopIds: ['S1'], route: '1A' })!
    const second = createViewEntry({ stopIds: ['S1'], route: '2B' })!
    expect(filterViewStopEtas([first, second], 'S1', etas).map((item) => item.route)).toEqual([
      '1A',
      '1A',
      '2B',
    ])
  })

  it('ignores entries for other stops', () => {
    const entry = createViewEntry({ stopIds: ['S2'] })!
    expect(filterViewStopEtas([entry], 'S1', etas)).toEqual([])
  })
})

describe('soonest ordering', () => {
  const base = Date.now()
  const at = (seconds: number) => new Date(base + seconds * 1000).toISOString()

  it('orders route groups by their next departure and leaves no-ETA groups last', () => {
    const groups = [
      { key: 'kmb|9|O|1', hasEta: true, items: [eta({ eta: at(120) })] },
      { key: 'kmb|1A|O|1', hasEta: true, items: [eta({ eta: at(30) })] },
      { key: 'kmb|2B|O|1', hasEta: false, items: [eta({ eta: '' })] },
    ]
    expect(sortGroupsBySoonest(groups).map((group) => group.key)).toEqual([
      'kmb|1A|O|1',
      'kmb|9|O|1',
      'kmb|2B|O|1',
    ])
  })

  it('resolves custom stop order and appends newly added stops', () => {
    expect(
      resolveViewStopOrder({ stopOrder: ['S3', 'missing', 'S1', 'S3'] }, ['S1', 'S2', 'S3'])
    ).toEqual(['S3', 'S1', 'S2'])
    expect(resolveViewStopOrder({}, ['S1', 'S2'])).toEqual(['S1', 'S2'])
  })

  it('orders grouped sections by the saved user order and appends new stops', () => {
    const sections = [
      { stopId: 'S1', groups: [{ key: 'a', hasEta: true, items: [eta({ eta: at(90) })] }] },
      { stopId: 'S2', groups: [{ key: 'b', hasEta: true, items: [eta({ eta: at(10) })] }] },
      { stopId: 'S3', groups: [{ key: 'c', hasEta: true, items: [eta({ eta: at(40) })] }] },
    ]
    const stopIds = ['S1', 'S2', 'S3']
    expect(orderViewStopSections(sections, {}, stopIds).map((s) => s.stopId)).toEqual([
      'S1',
      'S2',
      'S3',
    ])
    expect(
      orderViewStopSections(sections, { stopOrder: ['S3', 'S1'] }, stopIds).map((s) => s.stopId)
    ).toEqual(['S3', 'S1', 'S2'])
  })
})
