import { describe, expect, it } from 'vitest'

import { ALL_DAYS, bandLabelKey, bandLabelParts, buildTimetableBands } from './bands'
import type { VariantSchedule } from './types'

function sameAllDays(headway: number): VariantSchedule {
  const table = Object.fromEntries(ALL_DAYS.map((day) => [day, [[360, 1320, headway]]]))
  const span = Object.fromEntries(ALL_DAYS.map((day) => [day, ['0600', '2200']]))
  return { src: ['1001'], span, headway: table }
}

describe('buildTimetableBands', () => {
  it('collapses one timetable shared by every day into a single band', () => {
    const bands = buildTimetableBands(sameAllDays(10))
    expect(bands).toHaveLength(1)
    expect(bands[0]!.days).toEqual(ALL_DAYS)
    expect(bandLabelKey(bands[0]!)).toBe('kmb.scheduleEveryDay')
  })

  it('does not call a Mon-Sun band "every day" when holidays differ', () => {
    const schedule = sameAllDays(10)
    schedule.headway!.holiday = [[400, 1300, 15]]
    const bands = buildTimetableBands(schedule)
    expect(bands.map((band) => band.days)).toEqual([
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
      ['holiday'],
    ])
    expect(bandLabelKey(bands[0]!)).toBeNull()
    expect(bandLabelKey(bands[1]!)).toBe('kmb.scheduleHoliday')
    expect(bandLabelParts(bands[0]!)).toEqual([
      { kind: 'range', startKey: 'kmb.scheduleMonday', endKey: 'kmb.scheduleSundayShort' },
    ])
  })

  it('splits weekdays, Saturday and Sunday/holiday into three bands', () => {
    const schedule: VariantSchedule = {
      src: ['1001'],
      span: Object.fromEntries(ALL_DAYS.map((day) => [day, ['0600', '2200']])),
      headway: {
        monday: [[360, 1320, 10]],
        tuesday: [[360, 1320, 10]],
        wednesday: [[360, 1320, 10]],
        thursday: [[360, 1320, 10]],
        friday: [[360, 1320, 10]],
        saturday: [[360, 1320, 15]],
        sunday: [[360, 1320, 20]],
        holiday: [[360, 1320, 20]],
      },
    }
    const bands = buildTimetableBands(schedule)
    expect(bands.map((band) => band.days)).toEqual([
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
      ['saturday'],
      ['sunday', 'holiday'],
    ])
    expect(bands.map((band) => bandLabelKey(band))).toEqual([
      'kmb.scheduleWeekday',
      'kmb.scheduleSaturday',
      'kmb.scheduleSundayHoliday',
    ])
  })

  it('labels a Saturday/Sunday/holiday band as the weekend', () => {
    const schedule: VariantSchedule = {
      src: ['1001'],
      span: {
        saturday: ['0600', '2200'],
        sunday: ['0600', '2200'],
        holiday: ['0600', '2200'],
      },
      headway: {
        saturday: [[360, 1320, 10]],
        sunday: [[360, 1320, 10]],
        holiday: [[360, 1320, 10]],
      },
    }
    const band = buildTimetableBands(schedule)[0]!
    expect(band.days).toEqual(['saturday', 'sunday', 'holiday'])
    expect(bandLabelKey(band)).toBe('kmb.scheduleWeekend')
  })

  it('keeps differing weekdays in separate bands', () => {
    const schedule: VariantSchedule = {
      src: ['1001'],
      span: { monday: ['0600', '2200'], tuesday: ['0600', '2200'] },
      headway: {
        monday: [[360, 1320, 10]],
        tuesday: [[360, 1320, 12]],
      },
    }
    const bands = buildTimetableBands(schedule)
    expect(bands.map((band) => band.days)).toEqual([['monday'], ['tuesday']])
    expect(bands.map((band) => bandLabelKey(band))).toEqual([
      'kmb.scheduleMonday',
      'kmb.scheduleTuesday',
    ])
  })

  it('leaves days without a table out entirely', () => {
    const schedule: VariantSchedule = {
      src: ['1001'],
      span: { monday: ['0600', '2200'] },
      headway: { monday: [[360, 1320, 10]] },
    }
    expect(buildTimetableBands(schedule).map((band) => band.days)).toEqual([['monday']])
  })

  it('groups non-consecutive days and leaves them untranslated as a list', () => {
    const schedule: VariantSchedule = {
      src: ['1001'],
      span: { monday: ['0600', '2200'], wednesday: ['0600', '2200'], friday: ['0600', '2200'] },
      headway: {
        monday: [[360, 1320, 10]],
        wednesday: [[360, 1320, 10]],
        friday: [[360, 1320, 10]],
      },
    }
    const bands = buildTimetableBands(schedule)
    expect(bands[0]!.days).toEqual(['monday', 'wednesday', 'friday'])
    expect(bandLabelKey(bands[0]!)).toBeNull()
  })

  it('compresses a partial weekday run into one inclusive range', () => {
    const schedule: VariantSchedule = {
      src: ['1001'],
      span: {
        monday: ['0600', '2200'],
        tuesday: ['0600', '2200'],
        wednesday: ['0600', '2200'],
        thursday: ['0600', '2200'],
        friday: ['0630', '2200'],
      },
      headway: {
        monday: [[360, 1320, 10]],
        tuesday: [[360, 1320, 10]],
        wednesday: [[360, 1320, 10]],
        thursday: [[360, 1320, 10]],
        friday: [[390, 1320, 10]],
      },
    }
    const bands = buildTimetableBands(schedule)
    expect(bands.map((band) => band.days)).toEqual([
      ['monday', 'tuesday', 'wednesday', 'thursday'],
      ['friday'],
    ])
    expect(bandLabelKey(bands[0]!)).toBeNull()
    expect(bandLabelParts(bands[0]!)).toEqual([
      { kind: 'range', startKey: 'kmb.scheduleMonday', endKey: 'kmb.scheduleThursdayShort' },
    ])
    expect(bandLabelParts(bands[1]!)[0]).toEqual({ kind: 'key', key: 'kmb.scheduleFriday' })
  })

  it('compresses separate runs and keeps holidays out of ranges', () => {
    const band = {
      id: 'monday' as const,
      days: ['monday', 'tuesday', 'wednesday', 'saturday', 'sunday', 'holiday'] as const,
      representative: 'monday' as const,
    }
    expect(bandLabelParts({ ...band, days: [...band.days] })).toEqual([
      { kind: 'range', startKey: 'kmb.scheduleMonday', endKey: 'kmb.scheduleWednesdayShort' },
      { kind: 'key', key: 'kmb.scheduleSaturday' },
      { kind: 'key', key: 'kmb.scheduleSunday' },
      { kind: 'key', key: 'kmb.scheduleHoliday' },
    ])
  })

  it('keeps short consecutive runs as a day list', () => {
    const band = {
      id: 'monday' as const,
      days: ['monday', 'tuesday'] as const,
      representative: 'monday' as const,
    }
    expect(bandLabelParts({ ...band, days: [...band.days] })).toEqual([
      { kind: 'key', key: 'kmb.scheduleMonday' },
      { kind: 'key', key: 'kmb.scheduleTuesday' },
    ])
  })

  it('folds legacy weekday data into one band', () => {
    const schedule: VariantSchedule = {
      src: ['1001'],
      span: { weekday: ['0600', '2200'] },
      headway: { weekday: [[360, 1320, 10]] },
    }
    expect(buildTimetableBands(schedule)[0]!.days).toEqual([
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
    ])
  })

  it('bands by the schedule a stop actually sees', () => {
    const schedule: VariantSchedule = {
      src: ['8354', '8496'],
      span: { monday: ['0520', '2330'], saturday: ['0530', '2330'] },
      headway: {
        monday: [[320, 1410, 12]],
        saturday: [[320, 1410, 12]],
      },
      special: [
        {
          src: '8496',
          origin: 'PO TAT BUS TERMINUS',
          departures: { monday: [405], saturday: [405] },
        },
      ],
      freqSrc: [0],
      stopCov: { POTAT: [1] },
    }
    // At the route level the spans differ, so the days split.
    expect(buildTimetableBands(schedule).map((band) => band.days)).toEqual([
      ['monday'],
      ['saturday'],
    ])
    // At the special-only stop the frequency table is hidden; the stop sees
    // the same single departure pattern on both days, so they merge.
    expect(buildTimetableBands(schedule, 'POTAT').map((band) => band.days)).toEqual([
      ['monday', 'saturday'],
    ])
  })

  it('splits days when a special timetable runs only on some of them', () => {
    const main: VariantSchedule = sameAllDays(15)
    const weekdayDays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
    const weekdayExtra: VariantSchedule = {
      src: ['9001'],
      span: Object.fromEntries(weekdayDays.map((day) => [day, ['0742', '0754']])),
      departures: Object.fromEntries(weekdayDays.map((day) => [day, [462, 474]])),
    }
    expect(buildTimetableBands(main).map((band) => band.days)).toEqual([ALL_DAYS])
    expect(buildTimetableBands(main, null, [weekdayExtra]).map((band) => band.days)).toEqual([
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
      ['saturday', 'sunday', 'holiday'],
    ])
  })
})
