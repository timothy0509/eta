import { describe, expect, it } from 'vitest'

import { entryHasHolidayFares } from './fare-holiday.mjs'

describe('entryHasHolidayFares', () => {
  it('reads array holiday fares for any company', () => {
    expect(entryHasHolidayFares({ faresHoliday: ['21.4'] }, 'nlb')).toBe(true)
    expect(entryHasHolidayFares({ faresHoliday: [] }, 'nlb')).toBe(false)
    expect(entryHasHolidayFares({ faresHoliday: null }, 'nlb')).toBe(false)
  })

  it('checks the company table in per-company holiday fares', () => {
    const entry = { faresHoliday: { kmb: ['12.0'], ctb: [] } }
    expect(entryHasHolidayFares(entry, 'kmb')).toBe(true)
    expect(entryHasHolidayFares(entry, 'ctb')).toBe(false)
    expect(entryHasHolidayFares(entry, 'nlb')).toBe(false)
  })

  it('keeps the LWB fallback to the KMB table', () => {
    expect(entryHasHolidayFares({ faresHoliday: { kmb: ['12.0'] } }, 'lwb')).toBe(true)
  })
})
