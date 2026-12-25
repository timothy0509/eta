'use client'

import type { RouteListEntry } from 'hk-bus-eta'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { KeepAlivePanel } from '@/components/eta/keep-alive-panel'
import { MtrRoutesView } from '@/components/eta/views/mtr-routes-view'
import { fetchMtrRouteSchedules, listMtrRoutes } from '@/lib/eta/client'
import { act, fireEvent, render, screen } from '@/lib/test-utils'

vi.mock('@/lib/eta/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/client')>()
  return {
    ...actual,
    listMtrRoutes: vi.fn(),
    fetchMtrRouteSchedules: vi.fn(),
  }
})

const MTR_ROUTE = {
  route: 'TWL',
  co: ['mtr'],
  serviceType: '1',
  bound: { mtr: 'UP' },
  orig: { en: 'Tsuen Wan', zh: '荃灣' },
  dest: { en: 'Central', zh: '中環' },
  stops: { mtr: ['CEN', 'ADM'] },
} as unknown as RouteListEntry

describe('MtrRoutesView hidden tab polling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(listMtrRoutes).mockReset()
    vi.mocked(fetchMtrRouteSchedules).mockReset()
    vi.mocked(listMtrRoutes).mockResolvedValue([MTR_ROUTE])
    vi.mocked(fetchMtrRouteSchedules).mockResolvedValue({ byKey: {}, errors: [] } as never)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('pauses polling while its nav tab is hidden and reloads on return', async () => {
    const view = (active: boolean) => (
      <KeepAlivePanel panelKey="routes:mtr" active={active}>
        <MtrRoutesView lang="en" autoRefreshSeconds={15} />
      </KeepAlivePanel>
    )
    const { rerender } = render(view(true))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    fireEvent.click(screen.getByRole('button', { name: /Tsuen Wan Line/ }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    const baseline = vi.mocked(fetchMtrRouteSchedules).mock.calls.length
    expect(baseline).toBeGreaterThan(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000)
    })
    const afterTick = vi.mocked(fetchMtrRouteSchedules).mock.calls.length
    expect(afterTick).toBeGreaterThan(baseline)

    rerender(view(false))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(vi.mocked(fetchMtrRouteSchedules).mock.calls.length).toBe(afterTick)

    rerender(view(true))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(vi.mocked(fetchMtrRouteSchedules).mock.calls.length).toBeGreaterThan(afterTick)
  })
})
