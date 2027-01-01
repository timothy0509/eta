'use client'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/lib/test-utils'
import { ViewsView } from '@/components/eta/views/views-view'
import { fetchKmbStopEtas } from '@/lib/eta/client'
import { usePaneStore } from '@/lib/eta/pane-store'
import type { KmbEtaEntryWithLeg } from '@/lib/eta/client'
import type { KmbStopSearchItem } from '@/lib/eta/types'
import { useAppStore, type BoardView } from '@/lib/store'

vi.mock('@/lib/eta/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/client')>()
  return {
    ...actual,
    fetchKmbStopEtas: vi.fn(),
    fetchKmbRouteInfo: vi.fn(async ({ route }: { route: string }) => ({
      co: 'kmb',
      route,
      bound: 'O',
      serviceType: '1',
      gtfsId: '',
      region: '',
      operators: ['kmb'],
      routeGroupKey: '',
      jointVariantKey: '',
      origin: { en: 'Origin', tc: '起點', sc: '起点' },
      destination: { en: `To ${route}`, tc: `往${route}`, sc: `往${route}` },
    })),
    fetchKmbStops: vi.fn(async () => STOPS),
  }
})

const mockFetchKmbStopEtas = vi.mocked(fetchKmbStopEtas)

const STOPS: KmbStopSearchItem[] = [
  {
    stopId: 'S1',
    nameEn: 'Kai Yip Estate',
    nameTc: '啟業邨',
    nameSc: '启业邨',
    lat: 0,
    lng: 0,
    isKmb: true,
  },
  {
    stopId: 'S2',
    nameEn: 'Mong Kok',
    nameTc: '旺角',
    nameSc: '旺角',
    lat: 0,
    lng: 0,
    isKmb: true,
  },
]

const baseEta = (overrides: Partial<KmbEtaEntryWithLeg>): KmbEtaEntryWithLeg => ({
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
})

function seedViews(views: BoardView[]) {
  useAppStore.setState({ views, activeViewId: views[0]?.id ?? null })
}

function renderViews() {
  return render(<ViewsView lang="en" />)
}

describe('ViewsView', () => {
  beforeEach(() => {
    mockFetchKmbStopEtas.mockReset()
    usePaneStore.setState({ kmbStops: STOPS })
    seedViews([])
  })

  it('shows the empty view hint and creates a named view', () => {
    renderViews()
    expect(screen.getAllByText('No views yet.').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByPlaceholderText('New view name'), { target: { value: 'Work' } })
    fireEvent.click(screen.getByRole('button', { name: /Create view/ }))
    expect(useAppStore.getState().views.map((view) => view.name)).toEqual(['Work'])
    expect(screen.getByText('No route-stop combos yet.')).toBeTruthy()
  })

  it('switches between multiple views and lists their combos', () => {
    seedViews([
      {
        id: 'home',
        name: 'Home',
        entries: [{ id: 'S1:__all__', stopIds: ['S1'], title: 'Kai Yip Estate' }],
      },
      {
        id: 'work',
        name: 'Work',
        entries: [
          {
            id: 'S2:1A',
            stopIds: ['S2'],
            title: 'Mong Kok',
            route: '1A',
          },
        ],
      },
    ])
    renderViews()
    expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Work' })).toBeTruthy()
    expect(screen.getByText('Kai Yip Estate')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Work' }))
    expect(useAppStore.getState().activeViewId).toBe('work')
    expect(screen.getByText('Mong Kok')).toBeTruthy()
    expect(screen.getByText('1A')).toBeTruthy()
    expect(screen.queryByText('Kai Yip Estate')).toBeNull()
  })

  it('removes a route-stop combo from the active view', () => {
    seedViews([
      {
        id: 'home',
        name: 'Home',
        entries: [{ id: 'S1:__all__', stopIds: ['S1'], title: 'Kai Yip Estate' }],
      },
    ])
    renderViews()
    fireEvent.click(screen.getByRole('button', { name: 'Remove combo: Kai Yip Estate' }))
    expect(useAppStore.getState().views[0].entries).toEqual([])
  })

  it('groups ETAs by stop and orders routes by soonest arrival', async () => {
    seedViews([
      {
        id: 'home',
        name: 'Home',
        entries: [
          { id: 'S1:2B', stopIds: ['S1'], route: '2B' },
          { id: 'S2:1A', stopIds: ['S2'], route: '1A' },
          { id: 'S2:9', stopIds: ['S2'], route: '9' },
        ],
      },
    ])
    mockFetchKmbStopEtas.mockResolvedValue({
      byStopId: {
        S1: [
          baseEta({
            stop: 'S1',
            route: '2B',
            eta: new Date(Date.now() + 180_000).toISOString(),
          }),
        ],
        S2: [
          baseEta({
            stop: 'S2',
            route: '9',
            eta: new Date(Date.now() + 120_000).toISOString(),
          }),
          baseEta({
            stop: 'S2',
            route: '1A',
            eta: new Date(Date.now() + 20_000).toISOString(),
          }),
        ],
      },
      faresByVariantKey: {},
      errors: [],
      cached: 0,
      fetched: 2,
    } as never)

    renderViews()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Kai Yip Estate', 'Mong Kok'])
    const rows = screen
      .getAllByRole('button', { name: /KMB$/ })
      .map((button) => button.getAttribute('aria-label'))
    expect(rows).toEqual(['2B To 2B KMB', '1A To 1A KMB', '9 To 9 KMB'])
  })

  it('switches to one soonest-first list across all stops', async () => {
    seedViews([
      {
        id: 'home',
        name: 'Home',
        entries: [
          { id: 'S1:2B', stopIds: ['S1'], route: '2B' },
          { id: 'S2:1A', stopIds: ['S2'], route: '1A' },
          { id: 'S2:9', stopIds: ['S2'], route: '9' },
        ],
      },
    ])
    mockFetchKmbStopEtas.mockResolvedValue({
      byStopId: {
        S1: [
          baseEta({ stop: 'S1', route: '2B', eta: new Date(Date.now() + 60_000).toISOString() }),
        ],
        S2: [
          baseEta({ stop: 'S2', route: '9', eta: new Date(Date.now() + 120_000).toISOString() }),
          baseEta({ stop: 'S2', route: '1A', eta: new Date(Date.now() + 20_000).toISOString() }),
        ],
      },
      faresByVariantKey: {},
      errors: [],
      cached: 0,
      fetched: 2,
    } as never)

    renderViews()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Kai Yip Estate',
      'Mong Kok',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Rename view: Home' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'All ETAs' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    expect(useAppStore.getState().views[0].displayMode).toBe('flat')
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
    expect(
      screen
        .getAllByRole('button', { name: /KMB$/ })
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['1A To 1A KMB', '2B To 2B KMB', '9 To 9 KMB'])
  })

  it('edits display options inline and applies a reordered stop list', async () => {
    seedViews([
      {
        id: 'home',
        name: 'Home',
        entries: [
          { id: 'S1:2B', stopIds: ['S1'], route: '2B' },
          { id: 'S2:1A', stopIds: ['S2'], route: '1A' },
        ],
      },
    ])
    mockFetchKmbStopEtas.mockResolvedValue({
      byStopId: {
        S1: [
          baseEta({ stop: 'S1', route: '2B', eta: new Date(Date.now() + 20_000).toISOString() }),
        ],
        S2: [
          baseEta({ stop: 'S2', route: '1A', eta: new Date(Date.now() + 120_000).toISOString() }),
        ],
      },
      faresByVariantKey: {},
      errors: [],
      cached: 0,
      fetched: 2,
    } as never)

    renderViews()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Kai Yip Estate',
      'Mong Kok',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Rename view: Home' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Stop order')).toBeTruthy()
    expect(screen.getAllByRole('list')).toHaveLength(1)
    expect(screen.getAllByLabelText('Drag to reorder')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Move stop/ })).toBeNull()

    act(() => {
      useAppStore.getState().reorderViewEntries('home', ['S2:1A', 'S1:2B'])
    })
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Mong Kok',
      'Kai Yip Estate',
    ])
  })
})
