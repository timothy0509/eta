import { afterEach, describe, expect, it, vi } from 'vitest'

import { loadHeadwayIndex, __resetHeadwayIndexCacheForTests } from '@/lib/eta/headway/loader'

function mockIndex(json: unknown): void {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => json,
  } as Response)
}

afterEach(() => {
  vi.restoreAllMocks()
  __resetHeadwayIndexCacheForTests()
})

const validVariant = {
  src: ['1001'],
  span: { weekday: ['0535', '2340'] },
  headway: { weekday: [[335, 425, 15]] },
  departures: { weekday: [405, 430] },
}

function indexWith(variant: unknown) {
  return { updated: '2026-10-16', holidays: [], variants: { 'kmb|1|O|1': variant } }
}

describe('loadHeadwayIndex validation', () => {
  it('loads a well-formed index', async () => {
    mockIndex(indexWith(validVariant))
    const index = await loadHeadwayIndex()
    expect(index?.updated).toBe('2026-10-16')
    expect(index?.variants['kmb|1|O|1']).toBeDefined()
  })

  it('fetches the versioned snapshot URL so old key shapes cannot stick', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => indexWith(validVariant),
    } as Response)
    await loadHeadwayIndex()
    expect(fetchSpy).toHaveBeenCalledWith('/headway/headway.json?v=5', { cache: 'force-cache' })
  })

  it('accepts per-day keys as well as the legacy folded weekday key', async () => {
    mockIndex(
      indexWith({
        src: ['1001'],
        span: { monday: ['0535', '2340'], saturday: ['0600', '2300'] },
        headway: { monday: [[335, 425, 15]], saturday: [[360, 1380, 20]] },
        departures: { tuesday: [405] },
      })
    )
    const index = await loadHeadwayIndex()
    expect(index?.variants['kmb|1|O|1']?.span.monday).toEqual(['0535', '2340'])
  })

  it('rejects an unknown day-type key in departures', async () => {
    mockIndex(indexWith({ ...validVariant, departures: { someday: [405] } }))
    expect(await loadHeadwayIndex()).toBeNull()
  })

  it('rejects non-number departures entries', async () => {
    mockIndex(indexWith({ ...validVariant, departures: { weekday: [405, 'late'] } }))
    expect(await loadHeadwayIndex()).toBeNull()
  })

  it('rejects fractional departures minutes', async () => {
    mockIndex(indexWith({ ...validVariant, departures: { weekday: [405.5] } }))
    expect(await loadHeadwayIndex()).toBeNull()
  })

  it('rejects negative departures minutes', async () => {
    mockIndex(indexWith({ ...validVariant, departures: { weekday: [-5] } }))
    expect(await loadHeadwayIndex()).toBeNull()
  })

  it('rejects absurd departures minutes', async () => {
    mockIndex(indexWith({ ...validVariant, departures: { weekday: [999999] } }))
    expect(await loadHeadwayIndex()).toBeNull()
  })

  it('rejects malformed special entries', async () => {
    mockIndex(
      indexWith({
        ...validVariant,
        special: [{ src: '8496', origin: 'PO TAT', departures: { weekday: [405.5] } }],
      })
    )
    expect(await loadHeadwayIndex()).toBeNull()
  })

  it('returns null on fetch failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    expect(await loadHeadwayIndex()).toBeNull()
  })
})

describe('loadHeadwayIndex production shallow check', () => {
  // isHeadwayIndex branches on process.env.NODE_ENV at call time, but the
  // test runner pins NODE_ENV=test. Stub it per-test with vi.stubEnv.
  it('accepts corrupt internals the shallow probe cannot see', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      // Deep validation would reject the bad day-type key; the prod probe
      // only checks the envelope plus span presence, so this loads.
      mockIndex(indexWith({ ...validVariant, departures: { someday: [405] } }))
      const index = await loadHeadwayIndex()
      expect(index?.updated).toBe('2026-10-16')
    } finally {
      vi.unstubAllEnvs()
      __resetHeadwayIndexCacheForTests()
    }
  })

  it('still rejects variants with a missing or malformed span', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      mockIndex(indexWith({ src: ['1001'], headway: { weekday: [[335, 425, 15]] } }))
      expect(await loadHeadwayIndex()).toBeNull()
      __resetHeadwayIndexCacheForTests()
      mockIndex(indexWith({ ...validVariant, span: 'soon' }))
      expect(await loadHeadwayIndex()).toBeNull()
    } finally {
      vi.unstubAllEnvs()
      __resetHeadwayIndexCacheForTests()
    }
  })
})
