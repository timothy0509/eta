'use client'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { KeepAlivePanel } from '@/components/eta/keep-alive-panel'
import { KmbRoutesView } from '@/components/eta/views/kmb-routes-view'
import { getEtaDbHolidays, getEtaDbIndexes } from '@/lib/eta/direct/eta-db'
import type { FareIndex } from '@/lib/eta/fares/types'
import { usePaneStore } from '@/lib/eta/pane-store'
import { act, fireEvent, render, screen } from '@/lib/test-utils'
import {
  fetchKmbRouteStops,
  fetchKmbRoutes,
  fetchKmbStopEtas,
  fetchKmbStops,
} from '@/lib/eta/client'
import { fetchRouteNotices } from '@/lib/eta/route-notices'

vi.mock('@/lib/eta/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/client')>()
  return {
    ...actual,
    fetchKmbRoutes: vi.fn(),
    fetchKmbRouteStops: vi.fn(),
    fetchKmbStops: vi.fn(),
    fetchKmbStopEtas: vi.fn(),
  }
})

vi.mock('@/lib/eta/route-notices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/route-notices')>()
  return {
    ...actual,
    fetchRouteNotices: vi.fn(async () => []),
  }
})

vi.mock('@/lib/eta/direct/eta-db', () => ({
  getEtaDbIndexes: vi.fn(async () => ({ routeVariantIndex: new Map() })),
  getEtaDbHolidays: vi.fn(async () => []),
}))

const mockUseFareIndex = vi.hoisted(() => vi.fn<() => FareIndex | null>(() => null))
vi.mock('@/lib/eta/fares/use-fare-index', () => ({
  useFareIndex: () => mockUseFareIndex(),
}))

vi.mock('@/lib/eta/headway/use-headway-schedule', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/headway/use-headway-schedule')>()
  return {
    ...actual,
    useHeadwaySchedule: () => null,
  }
})

vi.mock('@/lib/eta/route-search', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/route-search')>()
  return {
    ...actual,
    loadRouteFuseIndex: vi.fn(async () => null),
  }
})

vi.mock('@/lib/eta/routing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/routing')>()
  return {
    ...actual,
    getRouteDisplayGeometry: vi.fn(async () => null),
  }
})

const transitMapSpy = vi.hoisted(() => ({
  props: null as Record<string, unknown> | null,
}))

vi.mock('@/components/eta/transit-map', () => ({
  TransitMap: (props: Record<string, unknown>) => {
    transitMapSpy.props = props
    return null
  },
}))

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

const ROUTE_ENTRY = {
  co: 'kmb',
  route: '98C',
  bound: 'O',
  service_type: '1',
  gtfsId: '',
  region: '',
  operators: ['kmb'],
  routeGroupKey: '',
  jointVariantKey: '',
  orig_en: 'Hang Hau (North)',
  orig_tc: '坑口(北)',
  orig_sc: '坑口(北)',
  dest_en: 'Mei Foo',
  dest_tc: '美孚',
  dest_sc: '美孚',
}

const OTHER_ROUTE = {
  ...ROUTE_ENTRY,
  route: '1A',
  orig_en: 'Central',
  orig_tc: '中環',
  orig_sc: '中環',
  dest_en: 'Wan Chai',
  dest_tc: '灣仔',
  dest_sc: '湾仔',
}

const ROUTE_STOPS = [
  {
    co: 'kmb',
    route: '98C',
    bound: 'O',
    serviceType: '1',
    seq: 1,
    stopId: 'S1',
    gtfsId: '',
    region: '',
    operators: ['kmb'],
    routeGroupKey: '',
    jointVariantKey: '',
    jointGroupKey: '',
    siblingStopIds: [],
  },
  {
    co: 'kmb',
    route: '98C',
    bound: 'O',
    serviceType: '1',
    seq: 2,
    stopId: 'S2',
    gtfsId: '',
    region: '',
    operators: ['kmb'],
    routeGroupKey: '',
    jointVariantKey: '',
    jointGroupKey: '',
    siblingStopIds: [],
  },
]

const STOPS = [
  {
    stopId: 'S1',
    nameEn: 'Hang Hau (North)',
    nameTc: '坑口(北)',
    nameSc: '坑口(北)',
    lat: 22.3,
    lng: 114.26,
    isKmb: true,
  },
  {
    stopId: 'S2',
    nameEn: 'Chung Wa Road',
    nameTc: '重華路',
    nameSc: '重华路',
    lat: 22.31,
    lng: 114.27,
    isKmb: true,
  },
]

const INITIAL_SELECTION = {
  co: 'kmb',
  route: '98C',
  bound: 'O',
  serviceType: '1',
}

async function settle() {
  await vi.advanceTimersByTimeAsync(2000)
}

describe('KmbRoutesView auto-refresh', () => {
  let visibilityState: 'visible' | 'hidden' = 'visible'

  beforeEach(() => {
    vi.useFakeTimers()
    visibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    })
    usePaneStore.setState({ kmbStops: [], kmbRouteStops: [] })
    mockUseFareIndex.mockReturnValue(null)
    vi.mocked(getEtaDbIndexes).mockResolvedValue({ routeVariantIndex: new Map() } as never)
    vi.mocked(getEtaDbHolidays).mockResolvedValue([])
    vi.mocked(fetchKmbRoutes).mockResolvedValue([ROUTE_ENTRY] as never)
    vi.mocked(fetchKmbRouteStops).mockResolvedValue(ROUTE_STOPS as never)
    vi.mocked(fetchKmbStops).mockResolvedValue(STOPS as never)
    vi.mocked(fetchKmbStopEtas).mockResolvedValue({
      byStopId: { S1: [], S2: [] },
      errors: [],
      cached: 0,
      fetched: 1,
    } as never)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('re-fetches route ETAs on the global refresh interval', async () => {
    render(<KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} autoRefreshSeconds={15} />)
    await settle()
    expect(screen.getAllByText('Chung Wa Road').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Holiday fares' })).toBeNull()

    const baseline = vi.mocked(fetchKmbStopEtas).mock.calls.length
    expect(baseline).toBeGreaterThan(0)

    await vi.advanceTimersByTimeAsync(16_000)
    expect(vi.mocked(fetchKmbStopEtas).mock.calls.length).toBeGreaterThan(baseline)
  })

  it('skips interval ticks while hidden but reloads on tab-visible', async () => {
    render(<KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} autoRefreshSeconds={15} />)
    await settle()
    expect(screen.getAllByText('Chung Wa Road').length).toBeGreaterThan(0)

    const baseline = vi.mocked(fetchKmbStopEtas).mock.calls.length
    expect(baseline).toBeGreaterThan(0)

    visibilityState = 'hidden'
    await vi.advanceTimersByTimeAsync(16_000)
    expect(vi.mocked(fetchKmbStopEtas).mock.calls.length).toBe(baseline)

    visibilityState = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(500)
    expect(vi.mocked(fetchKmbStopEtas).mock.calls.length).toBeGreaterThan(baseline)
  })

  it('pauses polling while its nav tab is hidden and reloads on return', async () => {
    const view = (active: boolean) => (
      <KeepAlivePanel panelKey="routes:kmb" active={active}>
        <KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} autoRefreshSeconds={15} />
      </KeepAlivePanel>
    )
    const { rerender } = render(view(true))
    await settle()
    expect(screen.getAllByText('Chung Wa Road').length).toBeGreaterThan(0)

    const baseline = vi.mocked(fetchKmbStopEtas).mock.calls.length
    expect(baseline).toBeGreaterThan(0)

    rerender(view(false))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(vi.mocked(fetchKmbStopEtas).mock.calls.length).toBe(baseline)

    rerender(view(true))
    await vi.advanceTimersByTimeAsync(500)
    expect(vi.mocked(fetchKmbStopEtas).mock.calls.length).toBeGreaterThan(baseline)
  })

  it('shows company route notices from the info dialog for the selected route', async () => {
    vi.mocked(fetchRouteNotices).mockResolvedValueOnce([
      {
        id: 'notice-1',
        title: {
          en: 'Bus Stop Temporary Relocation',
          tc: '巴士站暫時遷移',
          sc: '巴士站暂时迁移',
        },
        url: 'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf',
      },
    ])
    render(<KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} autoRefreshSeconds={0} />)
    await settle()

    fireEvent.click(screen.getByRole('button', { name: 'Route details' }))
    fireEvent.click(screen.getByRole('tab', { name: /Notices/ }))
    await act(async () => {
      await Promise.resolve()
    })

    expect(fetchRouteNotices).toHaveBeenCalledWith(
      { company: 'kmb', route: '98C' },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    const link = screen.getByRole('link', { name: /Bus Stop Temporary Relocation/ })
    expect(link.getAttribute('href')).toBe(
      'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf'
    )
  })

  it('loads route stops when upstream serviceType is numeric', async () => {
    vi.mocked(fetchKmbRouteStops).mockResolvedValue(
      ROUTE_STOPS.map((stop) => ({ ...stop, serviceType: 1 })) as never
    )
    render(<KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} autoRefreshSeconds={15} />)
    await settle()
    expect(screen.getAllByText('Chung Wa Road').length).toBeGreaterThan(0)
  })

  it('does not re-fetch when auto-refresh is off (0)', async () => {
    render(<KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} autoRefreshSeconds={0} />)
    await settle()
    expect(screen.getAllByText('Chung Wa Road').length).toBeGreaterThan(0)

    const baseline = vi.mocked(fetchKmbStopEtas).mock.calls.length
    expect(baseline).toBeGreaterThan(0)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(vi.mocked(fetchKmbStopEtas).mock.calls.length).toBe(baseline)
  })

  it('keeps departing and arriving buses on their own circular stop cards', async () => {
    const circularRoute = {
      ...ROUTE_ENTRY,
      route: '211',
      orig_en: 'Tsui Chuk Garden',
      orig_tc: '翠竹花園',
      orig_sc: '翠竹花园',
      dest_en: 'Wong Tai Sin Station (Circular)',
      dest_tc: '黃大仙站(循環線)',
      dest_sc: '黄大仙站(循环线)',
    }
    const circularStops = [
      { ...ROUTE_STOPS[0], route: '211', seq: 1, stopId: 'S1' },
      { ...ROUTE_STOPS[1], route: '211', seq: 2, stopId: 'S2' },
      { ...ROUTE_STOPS[0], route: '211', seq: 3, stopId: 'S1' },
    ]
    const now = Date.now()
    const etaBase = {
      co: 'kmb',
      route: '211',
      dir: 'O',
      service_type: '1',
      stop: 'S1',
      dest_en: 'Wong Tai Sin Station (Circular)',
      dest_tc: '黃大仙站(循環線)',
      dest_sc: '黄大仙站(循环线)',
      rmk_tc: '',
      rmk_sc: '',
      data_timestamp: new Date(now).toISOString(),
    }
    vi.mocked(fetchKmbRoutes).mockResolvedValue([circularRoute] as never)
    vi.mocked(fetchKmbRouteStops).mockResolvedValue(circularStops as never)
    vi.mocked(fetchKmbStopEtas).mockResolvedValue({
      byStopId: {
        S1: [
          {
            ...etaBase,
            seq: 1,
            rmk_en: 'Departing bus',
            eta_seq: 1,
            eta: new Date(now + 5 * 60_000).toISOString(),
            leg: 'A',
          },
          {
            ...etaBase,
            seq: 3,
            rmk_en: 'Arriving bus',
            eta_seq: 2,
            eta: new Date(now + 1 * 60_000).toISOString(),
            leg: 'B',
          },
        ],
        S2: [],
      },
      errors: [],
      cached: 0,
      fetched: 1,
    } as never)

    render(
      <KmbRoutesView
        lang="en"
        initialSelection={{ ...INITIAL_SELECTION, route: '211' }}
        autoRefreshSeconds={0}
      />
    )
    await settle()

    const terminals = screen.getAllByRole('button', { name: 'Hang Hau (North)' })
    expect(terminals).toHaveLength(2)
    expect(terminals[0]?.parentElement?.textContent).toContain('Departing bus')
    expect(terminals[0]?.parentElement?.textContent).not.toContain('Arriving bus')
    expect(terminals[1]?.parentElement?.textContent).toContain('Arriving bus')
    expect(terminals[1]?.parentElement?.textContent).not.toContain('Departing bus')
    expect(screen.queryAllByText('2nd')).toHaveLength(0)
  })

  it('uses holiday fares instead of the weekday TD matrix on Sundays', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    const variantKey = 'nlb|1|O|2|1723'
    mockUseFareIndex.mockReturnValue({
      updated: '2026-12-08',
      holidays: [],
      variants: {
        [variantKey]: {
          stops: ['S1', 'S2'],
          fares: [[[1, 12.7]], null],
          holidayFares: [[[1, 21.4]], null],
          hasHolidayFares: true,
        },
      },
    })
    const nlbRouteEntry = {
      ...ROUTE_ENTRY,
      co: 'nlb',
      route: '1',
      service_type: '2',
      operators: ['nlb'],
      orig_en: 'Mui Wo Ferry Pier',
      dest_en: 'Tai O',
      gtfsId: '1723',
    }
    const nlbRouteStops = ROUTE_STOPS.map((stop) => ({
      ...stop,
      co: 'nlb',
      route: '1',
      serviceType: '2',
      gtfsId: '1723',
      operators: ['nlb'],
    }))
    const dbEntry = {
      route: '1',
      co: ['nlb'],
      orig: { en: 'Mui Wo Ferry Pier', zh: '梅窩碼頭' },
      dest: { en: 'Tai O', zh: '大澳' },
      stops: { nlb: ['S1', 'S2'] },
      bound: { nlb: 'O' },
      serviceType: '2',
      fares: ['12.7'],
      faresHoliday: ['21.4'],
      freq: null,
      jt: null,
      seq: 1,
      nlbId: '',
      gtfsId: '1723',
    }
    vi.mocked(fetchKmbRoutes).mockResolvedValue([nlbRouteEntry] as never)
    vi.mocked(fetchKmbRouteStops).mockResolvedValue(nlbRouteStops as never)
    vi.mocked(getEtaDbIndexes).mockResolvedValue({
      routeVariantIndex: new Map([[variantKey, dbEntry]]),
    } as never)

    render(
      <KmbRoutesView
        lang="en"
        initialSelection={{ co: 'nlb', route: '1', bound: 'O', serviceType: '2' }}
        autoRefreshSeconds={0}
      />
    )
    await settle()

    expect(screen.getAllByText('HK$ 21.4').length).toBeGreaterThan(0)
    expect(screen.queryByText('HK$ 12.7')).toBeNull()
    const holidayButton = screen.getAllByRole('button', { name: 'Holiday fares' })[0]
    expect(holidayButton?.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getAllByRole('button', { name: 'By boarding stop' }).length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByRole('button', { name: 'By boarding stop' })[0]!)
    await settle()
    expect(screen.getByLabelText('Boarding stop')).not.toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: 'Holiday fares' })[0]!)
    await settle()
    expect(screen.getAllByText('HK$ 12.7').length).toBeGreaterThan(0)
    expect(screen.queryByText('HK$ 21.4')).toBeNull()
  })
})

describe('KmbRoutesView desktop map padding', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(fetchKmbRoutes).mockResolvedValue([ROUTE_ENTRY] as never)
    vi.mocked(fetchKmbRouteStops).mockResolvedValue(ROUTE_STOPS as never)
    vi.mocked(fetchKmbStops).mockResolvedValue(STOPS as never)
    vi.mocked(fetchKmbStopEtas).mockResolvedValue({
      byStopId: { S1: [], S2: [] },
      errors: [],
      cached: 0,
      fetched: 1,
    } as never)
    transitMapSpy.props = null
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('re-applies the favourite route when its selection revision changes', async () => {
    vi.mocked(fetchKmbRoutes).mockResolvedValue([OTHER_ROUTE, ROUTE_ENTRY] as never)
    const { rerender } = render(
      <KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} selectionRevision={0} />
    )
    await settle()
    expect(screen.getAllByText(/Mei Foo/).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await act(async () => {
      await Promise.resolve()
    })
    const otherCard = screen
      .getAllByRole('button')
      .find(
        (button) => button.textContent?.includes('1A') && button.textContent?.includes('Wan Chai')
      )
    expect(otherCard).toBeTruthy()
    fireEvent.click(otherCard!)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getAllByText(/Wan Chai/).length).toBeGreaterThan(0)

    rerender(
      <KmbRoutesView lang="en" initialSelection={{ ...INITIAL_SELECTION }} selectionRevision={1} />
    )
    await settle()
    expect(screen.getAllByText(/Mei Foo/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Wan Chai/)).toBeNull()
  })

  it('keeps a manual route selection when a non-route favourite replaces the initial one', async () => {
    vi.mocked(fetchKmbRoutes).mockResolvedValue([OTHER_ROUTE, ROUTE_ENTRY] as never)
    const { rerender } = render(
      <KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} selectionRevision={0} />
    )
    await settle()
    expect(screen.getAllByText(/Mei Foo/).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await act(async () => {
      await Promise.resolve()
    })
    const otherCard = screen
      .getAllByRole('button')
      .find(
        (button) => button.textContent?.includes('1A') && button.textContent?.includes('Wan Chai')
      )
    expect(otherCard).toBeTruthy()
    fireEvent.click(otherCard!)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getAllByText(/Wan Chai/).length).toBeGreaterThan(0)

    rerender(<KmbRoutesView lang="en" initialSelection={undefined} selectionRevision={1} />)
    await settle()
    expect(screen.getAllByText(/Wan Chai/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Mei Foo/)).toBeNull()
  })

  it('reserves the floating panel width when centering the map', async () => {
    render(<KmbRoutesView lang="en" initialSelection={INITIAL_SELECTION} autoRefreshSeconds={0} />)
    await settle()

    const panel = screen.getByTestId('kmb-desktop-panel')
    const panelRightEdge = parseFloat(panel.style.left) + parseFloat(panel.style.width)

    expect(transitMapSpy.props).not.toBeNull()
    const padding = transitMapSpy.props?.fitPadding as {
      top: number
      right: number
      bottom: number
      left: number
    }
    expect(padding.left - padding.right).toBe(panelRightEdge)
    expect(padding.top).toBe(padding.bottom)
  })
})
