import { afterEach, describe, expect, it, vi } from 'vitest'

import { render, screen } from '@/lib/test-utils'
import { StopFareTable } from '@/components/eta/stop-fare-table'
import { getEtaDbHolidays, getEtaDbIndexes } from '@/lib/eta/direct/eta-db'
import { __resetFareIndexCacheForTests } from '@/lib/eta/fares/loader'

const VARIANT_KEY = 'gmb|36A|O|2|2010863'

vi.mock('@/lib/eta/direct/eta-db', () => ({
  getEtaDbIndexes: vi.fn(),
  getEtaDbHolidays: vi.fn(),
}))

vi.mock('@/lib/eta/client', () => ({
  fetchKmbRouteStops: async () =>
    ['A', 'B', 'C', 'D'].map((stopId, index) => ({
      co: 'gmb',
      route: '36A',
      bound: 'O',
      serviceType: '2',
      seq: index + 1,
      stopId,
      gtfsId: '2010863',
      region: '',
    })),
  fetchKmbStops: async () =>
    ['A', 'B', 'C', 'D'].map((stopId) => ({
      stopId,
      nameEn: `Stop ${stopId}`,
      nameTc: `站 ${stopId}`,
      nameSc: `站 ${stopId}`,
      lat: 22,
      lng: 114,
      isKmb: false,
    })),
}))

const fareJson = {
  updated: '2026-11-02',
  variants: {
    [VARIANT_KEY]: {
      stops: ['A', 'B', 'C', 'D'],
      fares: [
        [
          [1, 4.9],
          [3, 9.0],
        ],
        [[3, 4.9]],
        null,
        null,
      ],
    },
  },
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  __resetFareIndexCacheForTests()
})

describe('StopFareTable', () => {
  it('lists each fare stage from the boarding stop', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => fareJson,
    } as Response)

    render(<StopFareTable variantKey={VARIANT_KEY} stopId="A" lang="en" />)

    expect(await screen.findByText('Up to Stop B')).not.toBeNull()
    expect(screen.getByText('Up to Stop D')).not.toBeNull()
    expect(screen.getByText('HK$ 4.9')).not.toBeNull()
    expect(screen.getByText('HK$ 9.0')).not.toBeNull()
  })

  it('still shows a flat fare as one row', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        updated: '2026-11-02',
        variants: {
          [VARIANT_KEY]: {
            stops: ['A', 'B', 'C', 'D'],
            fares: [[[3, 6.7]], [[3, 6.7]], null, null],
          },
        },
      }),
    } as Response)

    render(<StopFareTable variantKey={VARIANT_KEY} stopId="A" lang="en" />)

    expect(await screen.findByText('Up to Stop D')).not.toBeNull()
    expect(screen.getByText('HK$ 6.7')).not.toBeNull()
  })

  it('resolves KMB-style keys without a gtfsId by the boarding stop', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        updated: '2026-11-02',
        variants: {
          [VARIANT_KEY]: fareJson.variants[VARIANT_KEY],
        },
      }),
    } as Response)

    render(<StopFareTable variantKey="gmb|36A|O|2" stopId="A" lang="en" />)

    expect(await screen.findByText('Up to Stop B')).not.toBeNull()
  })

  it('shows the holiday matrix stages on Sundays when available', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        ...fareJson,
        variants: {
          [VARIANT_KEY]: {
            ...fareJson.variants[VARIANT_KEY],
            holidayFares: [
              [
                [1, 9.8],
                [3, 18.0],
              ],
              [[3, 9.8]],
              null,
              null,
            ],
            hasHolidayFares: true,
          },
        },
      }),
    } as Response)

    render(<StopFareTable variantKey={VARIANT_KEY} stopId="A" lang="en" />)

    expect(await screen.findByText('Up to Stop B')).not.toBeNull()
    expect(screen.getByText('Up to Stop D')).not.toBeNull()
    expect(screen.getByText('HK$ 9.8')).not.toBeNull()
    expect(screen.getByText('HK$ 18.0')).not.toBeNull()
    expect(screen.queryByText('HK$ 9.0')).toBeNull()
  })

  it('falls back to the holiday stop-to-terminus fare on Sundays', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        ...fareJson,
        variants: {
          [VARIANT_KEY]: {
            ...fareJson.variants[VARIANT_KEY],
            hasHolidayFares: true,
          },
        },
      }),
    } as Response)
    const entry = {
      route: '36A',
      co: ['gmb'],
      orig: { en: 'O', zh: 'O' },
      dest: { en: 'D', zh: 'D' },
      stops: { gmb: ['A', 'B', 'C', 'D'] },
      bound: { gmb: 'O' },
      serviceType: '2',
      fares: ['12.7', '11.9', '9.0'],
      faresHoliday: ['21.4', '20.0', '16.3'],
      freq: null,
      jt: null,
      seq: 1,
      nlbId: '',
      gtfsId: '2010863',
    }
    vi.mocked(getEtaDbIndexes).mockResolvedValue({
      routeVariantIndex: new Map([[VARIANT_KEY, entry]]),
    } as never)
    vi.mocked(getEtaDbHolidays).mockResolvedValue([])

    render(<StopFareTable variantKey={VARIANT_KEY} stopId="A" lang="en" />)

    expect(await screen.findByText('Up to Stop D')).not.toBeNull()
    expect(screen.getByText('HK$ 21.4')).not.toBeNull()
    expect(screen.queryByText('HK$ 9.0')).toBeNull()
  })
})
