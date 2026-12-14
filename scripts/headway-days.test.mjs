import { describe, expect, it } from 'vitest'

import {
  classifyDays,
  copySundayToHoliday,
  DAY_TYPES,
  expandFoldedWeekdays,
} from './headway-days.mjs'

function calendar(active) {
  const cal = {}
  for (const day of DAY_TYPES) cal[day] = active.includes(day)
  return cal
}

describe('classifyDays', () => {
  it('expands a weekday bitmask into per-day keys', () => {
    expect(classifyDays(calendar(['monday', 'wednesday', 'friday']))).toEqual([
      'monday',
      'wednesday',
      'friday',
    ])
  })

  it('keeps Saturday and Sunday separate from weekdays', () => {
    expect(classifyDays(calendar(['saturday', 'sunday']))).toEqual(['saturday', 'sunday'])
  })

  it('returns no keys for an empty bitmask', () => {
    expect(classifyDays(calendar([]))).toEqual([])
  })
})

describe('expandFoldedWeekdays', () => {
  it('fills the five weekday keys from a folded table', () => {
    const out = expandFoldedWeekdays({ weekday: ['0535', '2340'] })
    expect(out.monday).toEqual(['0535', '2340'])
    expect(out.friday).toEqual(['0535', '2340'])
    expect(out.saturday).toBeUndefined()
  })

  it('copies arrays so one day cannot mutate another', () => {
    const out = expandFoldedWeekdays({
      weekday: [
        [335, 425, 9],
        [425, 540, 6],
      ],
    })
    out.monday[0][2] = 99
    out.tuesday.pop()
    expect(out.weekday).toEqual([
      [335, 425, 9],
      [425, 540, 6],
    ])
    expect(out.wednesday).toEqual([
      [335, 425, 9],
      [425, 540, 6],
    ])
  })

  it('keeps existing per-day values and tables without a folded key', () => {
    const mixed = expandFoldedWeekdays({ weekday: ['0535', '2340'], friday: ['0600', '2200'] })
    expect(mixed.friday).toEqual(['0600', '2200'])
    const untouched = { monday: ['0535', '2340'] }
    expect(expandFoldedWeekdays(untouched)).toBe(untouched)
  })
})

describe('copySundayToHoliday', () => {
  it('copies sunday to holiday without aliasing', () => {
    const table = copySundayToHoliday({ sunday: [[360, 1320, 10]] })
    expect(table.holiday).toEqual([[360, 1320, 10]])
    table.holiday[0][2] = 20
    expect(table.sunday).toEqual([[360, 1320, 10]])
  })

  it('keeps an existing holiday table and skips tables without sunday', () => {
    const withHoliday = { sunday: [[360, 1320, 10]], holiday: [[400, 1300, 15]] }
    expect(copySundayToHoliday(withHoliday)).toBe(withHoliday)
    expect(copySundayToHoliday(withHoliday).holiday).toEqual([[400, 1300, 15]])
    const noSunday = { saturday: [[360, 1320, 10]] }
    expect(copySundayToHoliday(noSunday).holiday).toBeUndefined()
  })
})
