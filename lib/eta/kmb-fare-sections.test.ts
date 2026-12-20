import { describe, expect, it } from 'vitest'

import { getFaresBySeq, groupConsecutiveBy, groupIntoFareSections } from './kmb-fare-sections'

describe('getFaresBySeq', () => {
  it('maps 1-indexed sequences from array fares', () => {
    expect(getFaresBySeq({ fares: ['10.5', '8.0', '5.2'] }, 'kmb')).toEqual({
      1: 10.5,
      2: 8,
      3: 5.2,
    })
  })

  it('reads per-company fares from object fares', () => {
    expect(getFaresBySeq({ fares: { kmb: ['7.1'] } }, 'kmb')).toEqual({ 1: 7.1 })
  })

  it('falls back to the kmb table for LWB object fares', () => {
    expect(getFaresBySeq({ fares: { kmb: ['7.1'] } }, 'lwb')).toEqual({ 1: 7.1 })
  })

  it('skips unusable entries', () => {
    expect(getFaresBySeq({ fares: ['9.0', '', 'abc', '-1'] }, 'kmb')).toEqual({ 1: 9 })
  })

  it('returns empty when fares are missing', () => {
    expect(getFaresBySeq({ fares: null }, 'kmb')).toEqual({})
  })

  it('uses holiday fares on Sundays and listed holidays', () => {
    const entry = {
      route: '1',
      fares: ['12.7', '11.9'],
      faresHoliday: ['21.4', '20.0'],
    }
    expect(getFaresBySeq(entry, 'nlb', { date: new Date(2026, 11, 20, 12) })).toEqual({
      1: 21.4,
      2: 20,
    })
    expect(getFaresBySeq(entry, 'nlb', { date: new Date(2026, 11, 21, 12) })).toEqual({
      1: 12.7,
      2: 11.9,
    })
    expect(
      getFaresBySeq(entry, 'nlb', {
        date: new Date(2026, 11, 22, 12),
        holidays: ['2026-12-22'],
      })
    ).toEqual({ 1: 21.4, 2: 20 })
  })

  it('aligns holiday fares by stop id when the holiday array covers the full route', () => {
    const entry = {
      route: '1',
      stops: { nlb: ['S1', 'S2'] },
      bound: { nlb: 'O' },
      fares: ['12.7', '11.9'],
      faresHoliday: ['21.4', '21.4', '20.0'],
    }
    const full = {
      route: '1',
      stops: { nlb: ['S0', 'S1', 'S2', 'S3'] },
      bound: { nlb: 'O' },
      fares: ['12.7', '12.7', '11.9', '11.9'],
      faresHoliday: ['21.4', '21.4', '20.0'],
    }
    expect(
      getFaresBySeq(entry, 'nlb', {
        date: new Date(2026, 11, 20, 12),
        entries: [entry, full],
      })
    ).toEqual({ 1: 21.4, 2: 20 })
  })
})

describe('groupIntoFareSections', () => {
  it('groups consecutive stops with the same fare', () => {
    const sections = groupIntoFareSections(['a', 'b', 'c'], (item) => (item === 'c' ? 5 : 10))
    expect(sections).toEqual([
      { fare: 10, items: ['a', 'b'] },
      { fare: 5, items: ['c'] },
    ])
  })

  it('keeps unknown fares in their own section', () => {
    const sections = groupIntoFareSections(['a', 'b'], () => null)
    expect(sections).toEqual([{ fare: null, items: ['a', 'b'] }])
  })
})

describe('groupConsecutiveBy', () => {
  it('groups consecutive stops with the same street', () => {
    const sections = groupConsecutiveBy(['a', 'b', 'c'], (item) =>
      item === 'c' ? 'Second St' : 'Main St'
    )
    expect(sections).toEqual([
      { key: 'Main St', items: ['a', 'b'] },
      { key: 'Second St', items: ['c'] },
    ])
  })

  it('starts a new section when a street repeats non-consecutively', () => {
    const sections = groupConsecutiveBy(['a', 'b', 'c'], (item) =>
      item === 'b' ? 'Second St' : 'Main St'
    )
    expect(sections).toEqual([
      { key: 'Main St', items: ['a'] },
      { key: 'Second St', items: ['b'] },
      { key: 'Main St', items: ['c'] },
    ])
  })

  it('groups unknown streets together', () => {
    const sections = groupConsecutiveBy(['a', 'b'], () => null)
    expect(sections).toEqual([{ key: null, items: ['a', 'b'] }])
  })
})
