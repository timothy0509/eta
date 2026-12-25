'use client'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FavoritesAndRecents } from '@/components/eta/favorites'
import { KeepAlivePanel } from '@/components/eta/keep-alive-panel'
import { getEtaDbIndexes } from '@/lib/eta/direct/eta-db'
import type { EtaDbIndexes, StopRouteEntry } from '@/lib/eta/eta-db-index'
import { usePaneStore } from '@/lib/eta/pane-store'
import type { KmbStopSearchItem } from '@/lib/eta/types'
import { act, fireEvent, render, screen } from '@/lib/test-utils'
import { useAppStore, type FavoritesItem } from '@/lib/store'

vi.mock('@/lib/eta/direct/eta-db', () => ({
  getEtaDbIndexes: vi.fn(),
}))

const mockGetEtaDbIndexes = vi.mocked(getEtaDbIndexes)

const FIRST: FavoritesItem = {
  id: 'mtr:CEN',
  mode: 'mtr',
  title: 'Central',
  line: 'TWL',
  sta: 'CEN',
}
const SECOND: FavoritesItem = {
  id: 'mtr:ADM',
  mode: 'mtr',
  title: 'Admiralty',
  line: 'TWL',
  sta: 'ADM',
}

const KAI_YIP_STOP: KmbStopSearchItem = {
  stopId: 'S1',
  nameEn: 'Kai Yip Estate',
  nameTc: '啟業邨',
  nameSc: '启业邨',
  lat: 0,
  lng: 0,
  isKmb: true,
}

function setIndexData(
  stopRoutesIndex: Map<string, StopRouteEntry[]>,
  kmbStops: KmbStopSearchItem[] = [KAI_YIP_STOP]
) {
  mockGetEtaDbIndexes.mockResolvedValue({
    kmbStops,
    stopRoutesIndex,
  } as unknown as EtaDbIndexes)
}

function stopRouteEntry(route: string, co: StopRouteEntry['co'] = 'kmb'): StopRouteEntry {
  return {
    stopId: 'S1',
    co,
    route,
    bound: 'O',
    serviceType: '1',
    seq: 0,
    gtfsId: '',
    region: '',
  }
}

function seedFavorites(favorites: FavoritesItem[]) {
  useAppStore.setState({ favorites, favoritesGroups: [], recents: [] })
}

function renderFavorites() {
  return render(<FavoritesAndRecents lang="en" onSelect={vi.fn()} />)
}

describe('FavoritesAndRecents reorder handle', () => {
  beforeEach(() => {
    seedFavorites([])
  })

  it('keeps a 44px handle with a screen-reader reorder hint', () => {
    seedFavorites([FIRST, SECOND])
    renderFavorites()
    const handles = screen.getAllByRole('button', { name: 'Drag to reorder' })
    expect(handles).toHaveLength(2)
    for (const handle of handles) {
      expect(handle.className).toMatch('min-h-[44px]')
      expect(handle.className).toMatch('min-w-[44px]')
      const hint = document.getElementById(handle.getAttribute('aria-describedby') ?? '')
      expect(hint?.textContent).toMatch('arrow key')
    }
  })

  it('moves entries with ArrowUp and ArrowDown', () => {
    seedFavorites([FIRST, SECOND])
    renderFavorites()
    const [first] = screen.getAllByRole('button', { name: 'Drag to reorder' })
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(useAppStore.getState().favorites.map((f) => f.id)).toEqual(['mtr:ADM', 'mtr:CEN'])
    const [top] = screen.getAllByRole('button', { name: 'Drag to reorder' })
    fireEvent.keyDown(top, { key: 'ArrowUp' })
    expect(useAppStore.getState().favorites.map((f) => f.id)).toEqual(['mtr:ADM', 'mtr:CEN'])
  })

  it('marks a lone handle as disabled', () => {
    seedFavorites([FIRST])
    renderFavorites()
    expect(
      screen.getByRole('button', { name: 'Drag to reorder' }).getAttribute('aria-disabled')
    ).toBe('true')
  })
})

describe('FavoritesAndRecents saved stop display', () => {
  beforeEach(() => {
    usePaneStore.setState({ kmbStops: [] })
    mockGetEtaDbIndexes.mockReset()
    setIndexData(new Map())
    seedFavorites([])
  })

  it('drops the route count suffix and shows filtered route badges as the subtitle', async () => {
    seedFavorites([
      {
        id: 'kmb:S1:adv:kmb|1A|O|1~kmb|2B|O|1:1',
        mode: 'kmb',
        title: 'Kai Yip Estate · 2 routes',
        stopId: 'S1',
        entries: [{ variantKey: 'kmb|1A|O|1' }, { variantKey: 'kmb|2B|O|1' }],
      },
    ])
    renderFavorites()

    expect(await screen.findByText('Kai Yip Estate')).toBeTruthy()
    expect(screen.queryByText(/2 routes/)).toBeNull()
    expect(await screen.findByText('1A')).toBeTruthy()
    expect(await screen.findByText('2B')).toBeTruthy()
  })

  it('caps the subtitle at four badges plus an overflow count', async () => {
    const entries = ['1A', '2B', '3C', '4D', '5E', '6F', '7G'].map((route) => ({
      variantKey: `kmb|${route}|O|1`,
    }))
    seedFavorites([
      {
        id: 'kmb:S1:adv:seven:1',
        mode: 'kmb',
        title: 'Kai Yip Estate',
        stopId: 'S1',
        entries,
      },
    ])
    renderFavorites()

    expect(await screen.findByText('Kai Yip Estate')).toBeTruthy()
    expect(await screen.findByText('1A')).toBeTruthy()
    expect(await screen.findByText('2B')).toBeTruthy()
    expect(await screen.findByText('3C')).toBeTruthy()
    expect(await screen.findByText('4D')).toBeTruthy()
    expect(await screen.findByText('+3')).toBeTruthy()
    expect(screen.queryByText('5E')).toBeNull()
  })

  it('falls back to route badges serving the stop when no filter is set', async () => {
    mockGetEtaDbIndexes.mockClear()
    setIndexData(
      new Map([['S1', [stopRouteEntry('2B', 'ctb'), stopRouteEntry('1A'), stopRouteEntry('1A')]]])
    )
    seedFavorites([
      {
        id: 'kmb:S1:__all__:1',
        mode: 'kmb',
        title: 'Kai Yip Estate',
        stopId: 'S1',
      },
    ])
    renderFavorites()

    expect(await screen.findByText('Kai Yip Estate')).toBeTruthy()
    expect(await screen.findByText('1A')).toBeTruthy()
    expect(await screen.findByText('2B')).toBeTruthy()
  })

  it('falls back to the stored stop title without the legacy route suffix', async () => {
    setIndexData(new Map(), [])
    seedFavorites([
      {
        id: 'kmb:S1:adv:legacy:1',
        mode: 'kmb',
        title: 'Removed Stop · 2 routes',
        stopId: 'S1',
        entries: [{ variantKey: 'kmb|1A|O|1' }, { variantKey: 'kmb|2B|O|1' }],
      },
    ])
    renderFavorites()

    expect(await screen.findByText('Removed Stop')).toBeTruthy()
    expect(screen.queryByText(/2 routes/)).toBeNull()
  })

  it('shows grouped-stop route badges as the subtitle', async () => {
    setIndexData(
      new Map([
        ['S1', [stopRouteEntry('1A')]],
        ['S2', [stopRouteEntry('2B', 'ctb')]],
      ])
    )
    seedFavorites([
      {
        id: 'kmb:stops:S1,S2:all',
        mode: 'kmb',
        title: 'Kai Yip Estate',
        stopIds: ['S1', 'S2'],
      },
    ])
    renderFavorites()

    expect(await screen.findByText('Kai Yip Estate')).toBeTruthy()
    expect(await screen.findByText('1A')).toBeTruthy()
    expect(await screen.findByText('2B')).toBeTruthy()
  })

  it('regenerates contains-query titles without the route suffix', async () => {
    seedFavorites([
      {
        id: 'kmb:contains:Kai Yip:adv:legacy:1',
        mode: 'kmb',
        title: 'Contains: Kai Yip · 2 routes',
        query: 'Kai Yip',
        entries: [{ variantKey: 'kmb|1A|O|1' }],
      },
    ])
    renderFavorites()

    expect(await screen.findByText('Contains: Kai Yip')).toBeTruthy()
    expect(await screen.findByText('1A')).toBeTruthy()
    expect(screen.queryByText(/2 routes/)).toBeNull()
  })

  it('finds text-filtered stops by their route numbers', async () => {
    seedFavorites([
      {
        id: 'kmb:S1:adv:1A:1',
        mode: 'kmb',
        title: 'Kai Yip Estate',
        stopId: 'S1',
        route: '1A',
      },
      FIRST,
    ])
    renderFavorites()
    expect(await screen.findByText('Central')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('Search favorites'), { target: { value: '1a' } })

    expect(await screen.findByText('Kai Yip Estate')).toBeTruthy()
    expect(screen.queryByText('Central')).toBeNull()
  })

  it('retries loading the KMB index after a transient failure', async () => {
    vi.useFakeTimers()
    try {
      mockGetEtaDbIndexes.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
        kmbStops: [KAI_YIP_STOP],
        stopRoutesIndex: new Map([['S1', [stopRouteEntry('1A')]]]),
      } as unknown as EtaDbIndexes)
      seedFavorites([
        {
          id: 'kmb:S1:__all__:1',
          mode: 'kmb',
          title: 'Kai Yip Estate',
          stopId: 'S1',
        },
      ])
      renderFavorites()

      await act(async () => {
        await Promise.resolve()
      })
      expect(mockGetEtaDbIndexes).toHaveBeenCalledTimes(1)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000)
      })
      expect(mockGetEtaDbIndexes).toHaveBeenCalledTimes(2)
      expect(screen.getByText('1A')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('pauses KMB index retries while the Saved tab is hidden', async () => {
    vi.useFakeTimers()
    try {
      mockGetEtaDbIndexes.mockReset()
      mockGetEtaDbIndexes.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
        kmbStops: [KAI_YIP_STOP],
        stopRoutesIndex: new Map([['S1', [stopRouteEntry('1A')]]]),
      } as unknown as EtaDbIndexes)
      seedFavorites([
        {
          id: 'kmb:S1:__all__:1',
          mode: 'kmb',
          title: 'Kai Yip Estate',
          stopId: 'S1',
        },
      ])
      const view = (active: boolean) => (
        <KeepAlivePanel panelKey="saved" active={active}>
          <FavoritesAndRecents lang="en" onSelect={vi.fn()} />
        </KeepAlivePanel>
      )
      const { rerender } = render(view(true))

      await act(async () => {
        await Promise.resolve()
      })
      expect(mockGetEtaDbIndexes).toHaveBeenCalledTimes(1)

      rerender(view(false))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000)
      })
      expect(mockGetEtaDbIndexes).toHaveBeenCalledTimes(1)

      rerender(view(true))
      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(mockGetEtaDbIndexes).toHaveBeenCalledTimes(2)
      expect(screen.getByText('1A')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows no subtitle for saved routes and non-bus favorites', async () => {
    seedFavorites([
      {
        id: 'kmb:route:kmb:1A:O:1',
        mode: 'kmb',
        type: 'route',
        title: '1A',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        destination: { en: 'Wan Chai', tc: '灣仔', sc: '湾仔' },
      },
      {
        id: 'mtr:CEN',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      },
    ])
    renderFavorites()

    expect(await screen.findByText('Wan Chai')).toBeTruthy()
    expect(await screen.findByText('Central')).toBeTruthy()
    expect(screen.queryByText('Unassigned')).toBeNull()
    expect(screen.queryByText('未分組')).toBeNull()
    expect(mockGetEtaDbIndexes).not.toHaveBeenCalled()
  })
})
