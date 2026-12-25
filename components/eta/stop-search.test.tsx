import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { StopSearch } from '@/components/eta/stop-search'
import type { StopOrderCompany } from '@/lib/eta/companies'
import type { KmbStopSearchItem } from '@/lib/eta/types'
import { render } from '@/lib/test-utils'

// cmdk measures its list with ResizeObserver and scrolls the active item
// into view; jsdom ships neither.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {}
  }
})

function stop(stopId: string, nameEn: string, nameTc: string): KmbStopSearchItem {
  return { stopId, nameEn, nameTc, nameSc: nameTc, lat: 22.3, lng: 114.2, isKmb: true }
}

const STOPS: KmbStopSearchItem[] = [
  stop('A1', 'Abc Central Station (AB001)', 'ABC中環站'),
  stop('A2', 'Abc East Station (AB002)', 'ABC東站'),
  stop('B1', 'Xyz Terminal', 'XYZ總站'),
]

function Harness() {
  return (
    <StopSearch
      lang="en"
      stops={STOPS}
      onSelectStop={vi.fn()}
      onSelectStops={vi.fn()}
      onSelectContains={vi.fn()}
    />
  )
}

describe('StopSearch', () => {
  it('shows the default grouped list on open', async () => {
    const { unmount } = render(<Harness />)
    fireEvent.click(screen.getByRole('combobox'))
    expect(await screen.findByText('Abc Central Station')).not.toBeNull()
    expect(await screen.findByText('Xyz Terminal')).not.toBeNull()
    unmount()
  })

  it('swaps interim prefix rows for resolved fuzzy rows', async () => {
    const { unmount } = render(<Harness />)
    fireEvent.click(screen.getByRole('combobox'))
    const input = document.querySelector('input')
    expect(input).not.toBeNull()
    // 'abx' matches nothing by prefix, so only the resolved Fuse pass
    // brings the Abc rows back.
    fireEvent.change(input!, { target: { value: 'abx' } })
    expect(await screen.findByText('Abc Central Station')).not.toBeNull()
    unmount()
  })

  it('shows stops of the preferred company first', async () => {
    const stopCompaniesById = new Map<string, StopOrderCompany[]>([
      ['A1', ['kmb']],
      ['A2', ['kmb']],
      ['B1', ['nlb']],
    ])
    const { unmount } = render(
      <StopSearch
        lang="en"
        stops={STOPS}
        onSelectStop={vi.fn()}
        onSelectStops={vi.fn()}
        onSelectContains={vi.fn()}
        stopCompaniesById={stopCompaniesById}
        preferredStopCompany="nlb"
      />
    )
    fireEvent.click(screen.getByRole('combobox'))
    const xyz = await screen.findByText('Xyz Terminal')
    const abc = await screen.findByText('Abc Central Station')
    expect(
      (document.body.textContent ?? '').indexOf(xyz.textContent ?? '') <
        (document.body.textContent ?? '').indexOf(abc.textContent ?? '')
    ).toBe(true)
    unmount()
  })

  it('keeps fuzzy worker results after the watchdog window', async () => {
    vi.useFakeTimers()
    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      terminate = vi.fn()
      postMessage = vi.fn(
        (msg: { type: string; session?: number; id?: number; query?: string }) => {
          if (msg.type !== 'search') return
          Promise.resolve().then(() => {
            this.onmessage?.({
              data: {
                type: 'results',
                session: msg.session,
                id: msg.id,
                query: msg.query,
                preferredCompany: null,
                groups: [
                  {
                    id: 'stop:A2',
                    baseName: 'Abc East Station',
                    codes: ['AB002'],
                    stops: [STOPS[1]!],
                    displayName: 'Abc East Station',
                    displayCodes: '(AB002)',
                    displaySecondary: '',
                  },
                ],
              },
            } as MessageEvent)
          })
        }
      )
    }
    vi.stubGlobal('Worker', FakeWorker)
    try {
      const { unmount } = render(<Harness />)
      fireEvent.click(screen.getByRole('combobox'))
      const input = document.querySelector('input')
      // 'abx' has no prefix matches, so this row can only come from the
      // fuzzy worker answer, not the prefix-only watchdog fallback.
      fireEvent.change(input!, { target: { value: 'abx' } })
      await act(async () => {
        vi.advanceTimersByTime(150)
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(screen.getByText('Abc East Station')).not.toBeNull()
      act(() => {
        vi.advanceTimersByTime(2000)
      })
      expect(screen.getByText('Abc East Station')).not.toBeNull()
      unmount()
    } finally {
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  })

  it('uses a recreated worker after a transient worker error', async () => {
    class FakeWorker {
      static instances: FakeWorker[] = []
      onmessage: ((event: MessageEvent) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      postMessage = vi.fn()
      terminate = vi.fn()
      constructor() {
        FakeWorker.instances.push(this)
      }
    }
    vi.stubGlobal('Worker', FakeWorker)
    const props = {
      lang: 'en' as const,
      stops: STOPS,
      onSelectStop: vi.fn(),
      onSelectStops: vi.fn(),
      onSelectContains: vi.fn(),
    }
    try {
      const { rerender, unmount } = render(<StopSearch {...props} />)
      fireEvent.click(screen.getByRole('combobox'))
      const input = document.querySelector('input')
      fireEvent.change(input!, { target: { value: 'abx' } })

      expect(FakeWorker.instances).toHaveLength(1)
      const first = FakeWorker.instances[0]!
      await waitFor(() =>
        expect(first.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'search' }))
      )

      act(() => {
        first.onerror?.(new Event('error'))
      })
      rerender(<StopSearch {...props} stops={[...STOPS]} />)

      await waitFor(() => expect(FakeWorker.instances).toHaveLength(2))
      const second = FakeWorker.instances[1]!
      await waitFor(() =>
        expect(second.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'search' }))
      )
      expect(first.terminate).toHaveBeenCalled()
      unmount()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
