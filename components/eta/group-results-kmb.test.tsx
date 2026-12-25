import { beforeEach, describe, expect, it, vi } from 'vitest'

import { act, render, screen, waitFor, within } from '@/lib/test-utils'
import { GroupResultsKmb } from '@/components/eta/group-results-kmb'
import { KeepAlivePanel } from '@/components/eta/keep-alive-panel'
import { fetchKmbStopEtas } from '@/lib/eta/client'
import type { KmbGroupMember } from '@/lib/eta/group-view'
import { useAppStore } from '@/lib/store'

vi.mock('@/lib/eta/client', () => ({
  fetchKmbStopEtas: vi.fn(),
  fetchKmbRouteInfo: vi.fn(),
}))

const mockFetchKmbStopEtas = vi.mocked(fetchKmbStopEtas)

const member: KmbGroupMember = { id: 'm1', mode: 'kmb', title: 'Test Stop', stopId: 'S1' }

function renderView() {
  return render(
    <GroupResultsKmb lang="en" groupName="Group A" members={[member]} onBack={() => {}} />
  )
}

describe('GroupResultsKmb', () => {
  beforeEach(() => {
    mockFetchKmbStopEtas.mockReset()
  })

  it('never surfaces AbortError in member sections', async () => {
    mockFetchKmbStopEtas.mockRejectedValue(
      new DOMException('The operation was aborted.', 'AbortError')
    )

    const { container } = renderView()

    // Wait for the section to settle out of loading, then assert no abort
    // text leaked into the UI (previously every section showed it as error).
    await waitFor(() => expect(container.querySelector('.ui-spin')).toBeNull())
    expect(document.body.textContent).not.toMatch(/abort/i)
  })

  it('pauses auto-refresh while the Saved tab is hidden', async () => {
    vi.useFakeTimers()
    const previousSeconds = useAppStore.getState().autoRefreshSeconds
    useAppStore.setState({ autoRefreshSeconds: 1 })
    try {
      mockFetchKmbStopEtas.mockResolvedValue({ byStopId: {} } as never)
      const view = (active: boolean) => (
        <KeepAlivePanel panelKey="saved" active={active}>
          <GroupResultsKmb lang="en" groupName="Group A" members={[member]} onBack={() => {}} />
        </KeepAlivePanel>
      )
      const { rerender } = render(view(true))
      await act(async () => {
        await Promise.resolve()
      })
      const initial = mockFetchKmbStopEtas.mock.calls.length
      expect(initial).toBeGreaterThan(0)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1300)
      })
      const afterTick = mockFetchKmbStopEtas.mock.calls.length
      expect(afterTick).toBeGreaterThan(initial)

      rerender(view(false))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000)
      })
      expect(mockFetchKmbStopEtas.mock.calls.length).toBe(afterTick)

      rerender(view(true))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1300)
        await Promise.resolve()
      })
      expect(mockFetchKmbStopEtas.mock.calls.length).toBeGreaterThan(afterTick)
    } finally {
      useAppStore.setState({ autoRefreshSeconds: previousSeconds })
      vi.useRealTimers()
    }
  })

  it('still shows genuine errors with a retry action', async () => {
    mockFetchKmbStopEtas.mockRejectedValue(new Error('Network down'))

    renderView()

    await screen.findByText('Network down')
    const statuses = screen.getAllByRole('status')
    const errorStatus = statuses.find((el) => el.textContent?.includes('Network down'))
    expect(errorStatus).toBeTruthy()
    expect(within(errorStatus as HTMLElement).getByRole('button')).toBeTruthy()
  })
})
