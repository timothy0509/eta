'use client'

import type { RouteListEntry } from 'hk-bus-eta'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { KeepAlivePanel } from '@/components/eta/keep-alive-panel'
import { LrtRoutesView } from '@/components/eta/views/lrt-routes-view'
import { fetchLrtEtasForStop } from '@/lib/eta/client'
import { listLrtRoutes } from '@/lib/eta/direct/eta-db'
import { act, fireEvent, render, screen } from '@/lib/test-utils'

vi.mock('@/lib/eta/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/client')>()
  return {
    ...actual,
    fetchLrtEtasForStop: vi.fn(),
  }
})

vi.mock('@/lib/eta/direct/eta-db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/direct/eta-db')>()
  return {
    ...actual,
    listLrtRoutes: vi.fn(),
  }
})

const LRT_ROUTE = {
  route: '505',
  co: ['lightRail'],
  serviceType: '1',
  bound: { lightRail: 'O' },
  orig: { en: 'Tuen Mun', zh: '屯門' },
  dest: { en: 'Central', zh: '中環' },
  stops: { lightRail: ['LR1'] },
} as unknown as RouteListEntry

describe('LrtRoutesView hidden tab polling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(listLrtRoutes).mockReset()
    vi.mocked(fetchLrtEtasForStop).mockReset()
    vi.mocked(listLrtRoutes).mockResolvedValue({ routes: [LRT_ROUTE], refreshed: null })
    vi.mocked(fetchLrtEtasForStop).mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('pauses polling while its nav tab is hidden and reloads on return', async () => {
    const view = (active: boolean) => (
      <KeepAlivePanel panelKey="routes:lrt" active={active}>
        <LrtRoutesView lang="en" autoRefreshSeconds={15} />
      </KeepAlivePanel>
    )
    const { rerender } = render(view(true))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    fireEvent.click(screen.getByRole('button', { name: /505/ }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    const baseline = vi.mocked(fetchLrtEtasForStop).mock.calls.length
    expect(baseline).toBeGreaterThan(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000)
      await Promise.resolve()
    })
    const afterTick = vi.mocked(fetchLrtEtasForStop).mock.calls.length
    expect(afterTick).toBeGreaterThan(baseline)

    rerender(view(false))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(vi.mocked(fetchLrtEtasForStop).mock.calls.length).toBe(afterTick)

    rerender(view(true))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(vi.mocked(fetchLrtEtasForStop).mock.calls.length).toBeGreaterThan(afterTick)
  })
})
