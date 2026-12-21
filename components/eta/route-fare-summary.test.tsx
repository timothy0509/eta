import { afterEach, describe, expect, it, vi } from 'vitest'

import { RouteFareSummary } from '@/components/eta/route-details-dialog'
import type { FareIndex } from '@/lib/eta/fares/types'
import { render, screen } from '@/lib/test-utils'

const mockUseFareIndex = vi.hoisted(() => vi.fn<() => FareIndex | null>(() => null))
vi.mock('@/lib/eta/fares/use-fare-index', () => ({
  useFareIndex: () => mockUseFareIndex(),
}))

const KEY = 'nlb|1|O|2|1723'

afterEach(() => {
  mockUseFareIndex.mockReturnValue(null)
})

describe('RouteFareSummary', () => {
  it('shows both weekday and holiday fares on applicable routes', () => {
    mockUseFareIndex.mockReturnValue({
      updated: '2026-12-08',
      variants: {
        [KEY]: {
          stops: ['A', 'B', 'C'],
          fares: [[[2, 12.7]], [[2, 11.9]], null],
          holidayFares: [[[2, 21.4]], [[2, 20.0]], null],
          hasHolidayFares: true,
        },
      },
    })
    render(<RouteFareSummary baseKey={KEY} stopId="A" fareLabel="HK$ 12.7" lang="en" />)
    expect(screen.getByText('Weekday')).not.toBeNull()
    expect(screen.getByText('Holiday')).not.toBeNull()
    expect(screen.getByText('HK$ 12.7')).not.toBeNull()
    expect(screen.getByText('HK$ 21.4')).not.toBeNull()
  })

  it('keeps the single fare value on routes without holiday fares', () => {
    mockUseFareIndex.mockReturnValue({
      updated: '2026-12-08',
      variants: {
        [KEY]: {
          stops: ['A', 'B', 'C'],
          fares: [[[2, 12.7]], [[2, 11.9]], null],
        },
      },
    })
    render(<RouteFareSummary baseKey={KEY} stopId="A" fareLabel="HK$ 12.7" lang="en" />)
    expect(screen.getByText('HK$ 12.7')).not.toBeNull()
    expect(screen.queryByText('Weekday')).toBeNull()
    expect(screen.queryByText('Holiday')).toBeNull()
  })
})
