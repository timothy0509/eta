import { describe, expect, it } from 'vitest'

import { isHolidayFareDay, resolveEntryFareArray } from './fare-day'

const SUNDAY = new Date(2026, 11, 20, 12)

describe('isHolidayFareDay', () => {
  it('treats Sundays as holiday fare days', () => {
    expect(isHolidayFareDay(SUNDAY)).toBe(true)
  })

  it('keeps weekdays and Saturdays on weekday fares unless listed', () => {
    expect(isHolidayFareDay(new Date(2026, 11, 19, 12))).toBe(false)
    expect(isHolidayFareDay(new Date(2026, 11, 21, 12))).toBe(false)
    expect(isHolidayFareDay(new Date(2026, 11, 22, 12), ['2026-12-22'])).toBe(true)
    expect(isHolidayFareDay(new Date(2026, 11, 22, 12), ['20261222'])).toBe(true)
  })
})

describe('resolveEntryFareArray', () => {
  it('uses company-specific holiday fares and falls back to weekday', () => {
    const entry = {
      fares: { kmb: ['10.0'], ctb: ['9.0'] },
      faresHoliday: { kmb: ['12.0'] },
    }
    expect(resolveEntryFareArray(entry, 'kmb', { date: SUNDAY })).toEqual(['12.0'])
    expect(resolveEntryFareArray(entry, 'ctb', { date: SUNDAY })).toEqual(['9.0'])
  })

  it('ignores zero-valued and unchanged holiday tables', () => {
    const zero = { fares: ['3.9'], faresHoliday: ['0.0'] }
    expect(resolveEntryFareArray(zero, 'nlb', { date: SUNDAY })).toEqual(['3.9'])
    const same = { fares: ['15.8'], faresHoliday: ['15.8'] }
    expect(resolveEntryFareArray(same, 'nlb', { date: SUNDAY })).toEqual(['15.8'])
  })

  it('rejects a reversed-direction sibling when aligning holiday fares', () => {
    const entry = {
      route: '1',
      serviceType: '2',
      stops: { nlb: ['S1', 'S2', 'S3'] },
      fares: ['12.7', '11.9', '5'],
      faresHoliday: ['21.4', '21.4', '21.4', '21.4', '21.4', '21.4'],
    }
    const correct = {
      route: '1',
      serviceType: '1',
      stops: { nlb: ['S0', 'S1', 'S2', 'S3', 'S4'] },
      fares: ['12.7', '12.7', '12.7', '11.9', '5'],
      faresHoliday: ['10', '11', '12', '13'],
    }
    const reversed = {
      route: '1',
      serviceType: '1',
      stops: { nlb: ['S3', 'S2', 'S1', 'S0', 'S-1', 'S-2'] },
      fares: ['12.7', '12.7', '12.7', '12.7', '11.9', '5'],
      faresHoliday: ['30', '31', '32', '33', '34'],
    }
    expect(
      resolveEntryFareArray(entry, 'nlb', { date: SUNDAY, entries: [entry, correct, reversed] })
    ).toEqual(['11', '12', '13'])
  })

  it('aligns a full-route holiday array whose length equals the variant stops', () => {
    const entry = {
      route: '1',
      serviceType: '2',
      stops: { nlb: ['S1', 'S2', 'S3'] },
      fares: ['12.7', '11.9'],
      faresHoliday: ['1', '2', '3'],
    }
    const full = {
      route: '1',
      serviceType: '1',
      stops: { nlb: ['S0', 'S1', 'S2', 'S3'] },
      fares: ['12.7', '12.7', '11.9'],
      faresHoliday: ['1', '2', '3'],
    }
    expect(resolveEntryFareArray(entry, 'nlb', { date: SUNDAY, entries: [entry, full] })).toEqual([
      '2',
      '3',
      '',
    ])
  })

  it('prefers a longer sibling with the same service type', () => {
    const entry = {
      route: '1',
      serviceType: '2',
      stops: { nlb: ['S1', 'S2'] },
      fares: ['12.7'],
      faresHoliday: ['1', '2', '3'],
    }
    const otherService = {
      route: '1',
      serviceType: '1',
      stops: { nlb: ['S0', 'S1', 'S2', 'S3'] },
      fares: ['12.7', '12.7', '11.9'],
      faresHoliday: ['4', '5', '6'],
    }
    const sameService = {
      route: '1',
      serviceType: '2',
      stops: { nlb: ['S0', 'S1', 'S2', 'S3'] },
      fares: ['12.7', '12.7', '11.9'],
      faresHoliday: ['7', '8', '9'],
    }
    expect(
      resolveEntryFareArray(entry, 'nlb', {
        date: SUNDAY,
        entries: [entry, otherService, sameService],
      })
    ).toEqual(['8', '9'])
  })
})
