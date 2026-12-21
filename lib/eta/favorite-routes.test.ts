import { describe, expect, it } from 'vitest'

import {
  getFavoriteFilterRoutes,
  getFavoriteStopIds,
  getFavoriteSubtitleRoutes,
  stripLegacyFavoriteTitleSuffix,
} from '@/lib/eta/favorite-routes'
import type { FavoritesItem } from '@/lib/store'

const stopFavorite = (extra: Record<string, unknown> = {}): FavoritesItem => {
  const base: Record<string, unknown> = {
    id: 'kmb:S1:all:1',
    mode: 'kmb',
    title: 'Kai Yip Estate',
    stopId: 'S1',
    ...extra,
  }
  if ('stopIds' in extra || 'query' in extra) delete base.stopId
  return base as FavoritesItem
}

const routeFavorite: FavoritesItem = {
  id: 'kmb:route:kmb:1A:O:1',
  mode: 'kmb',
  type: 'route',
  title: '1A',
  route: '1A',
  bound: 'O',
  serviceType: '1',
}

describe('getFavoriteFilterRoutes', () => {
  it('extracts distinct route badges from variant entries in natural order', () => {
    const item = stopFavorite({
      entries: [
        { variantKey: 'kmb|102|O|1' },
        { variantKey: 'kmb|1A|I|1' },
        { variantKey: 'kmb|1A|O|1' },
      ],
    })
    expect(getFavoriteFilterRoutes(item)).toEqual([
      { route: '1A', co: 'kmb' },
      { route: '102', co: 'kmb' },
    ])
  })

  it('splits and normalizes the route text filter', () => {
    const item = stopFavorite({ route: ' 68x, 40 , 68X ' })
    expect(getFavoriteFilterRoutes(item)).toEqual([
      { route: '40', co: 'kmb' },
      { route: '68X', co: 'kmb' },
    ])
  })

  it('returns null without a filter and for saved routes or non-bus items', () => {
    expect(getFavoriteFilterRoutes(stopFavorite())).toBeNull()
    expect(getFavoriteFilterRoutes(routeFavorite)).toBeNull()
    expect(
      getFavoriteFilterRoutes({
        id: 'mtr:CEN',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      })
    ).toBeNull()
  })
})

describe('getFavoriteStopIds', () => {
  it('returns single and grouped stop ids, trimmed and non-empty', () => {
    expect(getFavoriteStopIds(stopFavorite({ stopId: ' S1 ' }))).toEqual(['S1'])
    expect(getFavoriteStopIds(stopFavorite({ stopIds: ['S1', ' ', 'S2'] }))).toEqual(['S1', 'S2'])
  })

  it('returns no stop ids for routes, contains queries and non-bus items', () => {
    expect(getFavoriteStopIds(routeFavorite)).toEqual([])
    expect(getFavoriteStopIds(stopFavorite({ query: 'Kai Yip' }))).toEqual([])
    expect(
      getFavoriteStopIds({
        id: 'mtr:CEN',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      })
    ).toEqual([])
  })
})

describe('getFavoriteSubtitleRoutes', () => {
  const stopRoutesIndex = new Map([
    [
      'S1',
      [
        { route: '1A', co: 'kmb' },
        { route: '2B', co: 'kmb' },
      ],
    ],
    [
      'S2',
      [
        { route: '2B', co: 'ctb' },
        { route: '9C', co: 'kmb' },
      ],
    ],
  ])

  it('prefers the filter routes when a filter is set', () => {
    const item = stopFavorite({
      entries: [{ variantKey: 'kmb|5D|O|1' }],
    })
    expect(getFavoriteSubtitleRoutes(item, stopRoutesIndex)).toEqual([{ route: '5D', co: 'kmb' }])
  })

  it('falls back to routes serving the stop when unfiltered', () => {
    expect(getFavoriteSubtitleRoutes(stopFavorite(), stopRoutesIndex)).toEqual([
      { route: '1A', co: 'kmb' },
      { route: '2B', co: 'kmb' },
    ])
  })

  it('unions routes serving grouped stops', () => {
    const item = stopFavorite({ stopIds: ['S1', 'S2'] })
    expect(getFavoriteSubtitleRoutes(item, stopRoutesIndex)).toEqual([
      { route: '1A', co: 'kmb' },
      { route: '2B', co: 'kmb' },
      { route: '9C', co: 'kmb' },
    ])
  })

  it('keeps filter routes for contains queries but has no serving-stop fallback', () => {
    const filtered = stopFavorite({
      query: 'Kai Yip',
      entries: [{ variantKey: 'kmb|5D|O|1' }],
    })
    expect(getFavoriteSubtitleRoutes(filtered, stopRoutesIndex)).toEqual([
      { route: '5D', co: 'kmb' },
    ])
    expect(getFavoriteSubtitleRoutes(stopFavorite({ query: 'Kai Yip' }), stopRoutesIndex)).toEqual(
      []
    )
  })

  it('returns no routes for saved routes and non-bus items', () => {
    expect(getFavoriteSubtitleRoutes(routeFavorite, stopRoutesIndex)).toEqual([])
    expect(
      getFavoriteSubtitleRoutes(
        {
          id: 'lrt:1',
          mode: 'lrt',
          title: '1',
          stationId: '1',
        },
        stopRoutesIndex
      )
    ).toEqual([])
  })
})

describe('stripLegacyFavoriteTitleSuffix', () => {
  it('removes legacy count suffixes from stop and grouped-stop titles', () => {
    expect(
      stripLegacyFavoriteTitleSuffix(
        stopFavorite({
          title: 'Kai Yip Estate · 7 條路線',
          entries: [{ variantKey: 'kmb|1A|O|1' }],
        })
      )
    ).toBe('Kai Yip Estate')
    expect(
      stripLegacyFavoriteTitleSuffix(
        stopFavorite({
          title: 'Kai Yip Estate · 2 routes',
          stopIds: ['S1', 'S2'],
          entries: [{ variantKey: 'kmb|1A|O|1' }],
        })
      )
    ).toBe('Kai Yip Estate')
  })

  it('removes a legacy route-text suffix when it matches the saved route', () => {
    expect(
      stripLegacyFavoriteTitleSuffix(stopFavorite({ title: 'Kai Yip Estate · 1A', route: '1A' }))
    ).toBe('Kai Yip Estate')
    expect(
      stripLegacyFavoriteTitleSuffix(stopFavorite({ title: 'Kai Yip Estate', route: '1A' }))
    ).toBe('Kai Yip Estate')
  })

  it('leaves saved routes, contains queries and non-bus titles untouched', () => {
    expect(stripLegacyFavoriteTitleSuffix(routeFavorite)).toBe('1A')
    expect(
      stripLegacyFavoriteTitleSuffix(stopFavorite({ query: 'Kai Yip', title: 'Contains: Kai Yip' }))
    ).toBe('Contains: Kai Yip')
    expect(
      stripLegacyFavoriteTitleSuffix({
        id: 'mtr:CEN',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      })
    ).toBe('Central')
  })
})
