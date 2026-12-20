import { describe, expect, it } from 'vitest'

import { isHolidayFareDay } from './fare-day'

describe('isHolidayFareDay', () => {
  it('treats Sundays as holiday fare days', () => {
    expect(isHolidayFareDay(new Date(2026, 11, 20, 12))).toBe(true)
  })

  it('keeps weekdays and Saturdays on weekday fares unless listed', () => {
    expect(isHolidayFareDay(new Date(2026, 11, 19, 12))).toBe(false)
    expect(isHolidayFareDay(new Date(2026, 11, 21, 12))).toBe(false)
    expect(isHolidayFareDay(new Date(2026, 11, 22, 12), ['2026-12-22'])).toBe(true)
    expect(isHolidayFareDay(new Date(2026, 11, 22, 12), ['20261222'])).toBe(true)
  })
})
