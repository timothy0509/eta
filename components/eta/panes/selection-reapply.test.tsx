'use client'

import * as React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { KmbPane } from '@/components/eta/panes/kmb-pane'
import { LrtPane } from '@/components/eta/panes/lrt-pane'
import { MtrPane } from '@/components/eta/panes/mtr-pane'
import type { FavoritesItem } from '@/lib/store'
import { act, fireEvent, render, screen } from '@/lib/test-utils'

vi.mock('@/components/eta/stop-search', () => ({
  StopSearch: ({
    value,
    onSelectStop,
  }: {
    value?: { type: string; stopId?: string; stopIds?: string[]; query?: string }
    onSelectStop: (stop: { stopId: string }) => void
  }) => {
    const shown =
      value?.type === 'stop'
        ? value.stopId
        : value?.type === 'stops'
          ? value.stopIds?.join(',')
          : value?.type === 'contains'
            ? value.query
            : 'none'
    return (
      <div>
        <span data-testid="kmb-selection">{shown}</span>
        <button type="button" onClick={() => onSelectStop({ stopId: 'S2' })}>
          pick-s2
        </button>
      </div>
    )
  },
}))

vi.mock('@/components/eta/route-filter', () => ({
  RouteFilter: () => null,
}))

vi.mock('@/components/eta/favorite-save-button', () => ({
  FavoriteSaveButton: () => null,
}))

vi.mock('@/components/eta/station-search', () => ({
  MtrStationSearch: ({
    selectedSta,
    onSelect,
    stations,
  }: {
    selectedSta?: string
    onSelect: (station: { sta: string }) => void
    stations: Array<{ sta: string }>
  }) => (
    <div>
      <span data-testid="mtr-selection">{selectedSta ?? 'none'}</span>
      <button type="button" onClick={() => onSelect(stations[1]!)}>
        pick-mtr-second
      </button>
    </div>
  ),
}))

vi.mock('@/components/eta/lrt-stop-search', () => ({
  LrtStationSearch: ({
    selectedStationId,
    onSelect,
    stations,
  }: {
    selectedStationId?: string
    onSelect: (station: { stationId: string }) => void
    stations: Array<{ stationId: string }>
  }) => (
    <div>
      <span data-testid="lrt-selection">{selectedStationId ?? 'none'}</span>
      <button type="button" onClick={() => onSelect(stations[1]!)}>
        pick-lrt-second
      </button>
    </div>
  ),
}))

vi.mock('@/lib/eta/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/client')>()
  return {
    ...actual,
    fetchKmbStops: vi.fn(async () => [
      {
        stopId: 'S1',
        nameEn: 'Stop One',
        nameTc: '一站',
        nameSc: '一站',
        lat: 22.3,
        lng: 114.1,
        isKmb: true,
      },
      {
        stopId: 'S2',
        nameEn: 'Stop Two',
        nameTc: '二站',
        nameSc: '二站',
        lat: 22.31,
        lng: 114.11,
        isKmb: true,
      },
    ]),
    fetchKmbRouteStops: vi.fn(async () => []),
    fetchKmbStopEtas: vi.fn(async () => ({ byStopId: {} })),
    fetchKmbFares: vi.fn(async () => ({ faresByVariantKey: {} })),
    fetchMtrSchedules: vi.fn(async () => ({ byKey: {}, errors: [], fetched: 0 })),
    fetchLrtSchedule: vi.fn(async () => ({ system_time: '', platform_list: [] })),
  }
})

if (!('IntersectionObserver' in globalThis)) {
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
    },
  })
}

const KMB_ITEM: FavoritesItem = {
  id: 'kmb:S1:__all__:1',
  mode: 'kmb',
  title: 'Stop One',
  stopId: 'S1',
}

const MTR_ITEM: FavoritesItem = {
  id: 'mtr:CEN',
  mode: 'mtr',
  title: 'Central',
  line: 'TWL',
  sta: 'CEN',
}

const LRT_ITEM: FavoritesItem = {
  id: 'lrt:1',
  mode: 'lrt',
  title: 'Tuen Mun Ferry Pier',
  stationId: '1',
}

const MTR_STATIONS = [
  {
    labelId: 'CEN',
    sta: 'CEN',
    lines: ['TWL'],
    nameEn: 'Central',
    nameTc: '中環',
  },
  {
    labelId: 'ADM',
    sta: 'ADM',
    lines: ['TWL'],
    nameEn: 'Admiralty',
    nameTc: '金鐘',
  },
]

const LRT_STATIONS = [
  { stationId: '1', nameEn: 'Tuen Mun Ferry Pier', nameZh: '屯門碼頭' },
  { stationId: '2', nameEn: 'Siu Hong', nameZh: '兆康' },
]

describe('selection re-apply with a cloned favourite item', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('restores a KMB favourite stop after a manual selection', async () => {
    const { rerender } = render(
      <KmbPane
        lang="en"
        onAddRecent={vi.fn()}
        onAddFavorite={vi.fn()}
        canFavoriteRef={{ current: false }}
        selectedItem={KMB_ITEM}
      />
    )
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByTestId('kmb-selection').textContent).toBe('S1')

    fireEvent.click(screen.getByRole('button', { name: 'pick-s2' }))
    expect(screen.getByTestId('kmb-selection').textContent).toBe('S2')

    rerender(
      <KmbPane
        lang="en"
        onAddRecent={vi.fn()}
        onAddFavorite={vi.fn()}
        canFavoriteRef={{ current: false }}
        selectedItem={{ ...KMB_ITEM }}
      />
    )
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByTestId('kmb-selection').textContent).toBe('S1')
  })

  it('restores an MTR favourite station after a manual selection', () => {
    const props = {
      lang: 'en' as const,
      stations: MTR_STATIONS,
      onAddRecent: vi.fn(),
      onAddFavorite: vi.fn(),
      canFavoriteRef: { current: false },
      onRegisterRefresh: vi.fn(),
    }
    const { rerender } = render(<MtrPane {...props} selectedItem={MTR_ITEM} />)
    expect(screen.getByTestId('mtr-selection').textContent).toBe('CEN')

    fireEvent.click(screen.getByRole('button', { name: 'pick-mtr-second' }))
    expect(screen.getByTestId('mtr-selection').textContent).toBe('ADM')

    rerender(<MtrPane {...props} selectedItem={{ ...MTR_ITEM }} />)
    expect(screen.getByTestId('mtr-selection').textContent).toBe('CEN')
  })

  it('restores an LRT favourite station after a manual selection', () => {
    const props = {
      lang: 'en' as const,
      stations: LRT_STATIONS,
      onAddRecent: vi.fn(),
      onAddFavorite: vi.fn(),
      canFavoriteRef: { current: false },
      onRegisterRefresh: vi.fn(),
    }
    const { rerender } = render(<LrtPane {...props} selectedItem={LRT_ITEM} />)
    expect(screen.getByTestId('lrt-selection').textContent).toBe('1')

    fireEvent.click(screen.getByRole('button', { name: 'pick-lrt-second' }))
    expect(screen.getByTestId('lrt-selection').textContent).toBe('2')

    rerender(<LrtPane {...props} selectedItem={{ ...LRT_ITEM }} />)
    expect(screen.getByTestId('lrt-selection').textContent).toBe('1')
  })
})
