import { describe, expect, it } from 'vitest'

import {
  clampTimetableDetail,
  interleaveServiceGaps,
  simplifyHeadwayWindows,
  TIMETABLE_DETAIL_DEFAULT,
} from '@/lib/eta/timetable-detail'

describe('clampTimetableDetail', () => {
  it('keeps values inside the 1-5 band', () => {
    expect(clampTimetableDetail(3)).toBe(3)
    expect(clampTimetableDetail(0)).toBe(1)
    expect(clampTimetableDetail(9)).toBe(5)
    expect(clampTimetableDetail(Number.NaN)).toBe(TIMETABLE_DETAIL_DEFAULT)
    expect(clampTimetableDetail(undefined)).toBe(TIMETABLE_DETAIL_DEFAULT)
  })
})

describe('simplifyHeadwayWindows', () => {
  it('returns every window untouched at max detail', () => {
    const windows = [
      [335, 341, 6],
      [341, 347, 6],
      [347, 353, 7],
    ] as [number, number, number][]
    const merged = simplifyHeadwayWindows(windows, 5)
    expect(merged).toHaveLength(3)
    expect(merged[0]).toEqual({ startMin: 335, endMin: 341, minHeadway: 6, maxHeadway: 6 })
  })

  it('merges contiguous near-identical headways at mid detail', () => {
    const windows = [
      [335, 341, 6],
      [341, 347, 7],
      [347, 353, 6],
    ] as [number, number, number][]
    const merged = simplifyHeadwayWindows(windows, 3)
    expect(merged).toHaveLength(1)
    expect(merged[0]).toEqual({ startMin: 335, endMin: 353, minHeadway: 6, maxHeadway: 7 })
  })

  it('keeps windows with very different headways apart until level 1', () => {
    const windows = [
      [360, 600, 6],
      [600, 840, 20],
    ] as [number, number, number][]
    expect(simplifyHeadwayWindows(windows, 4)).toHaveLength(2)
    expect(simplifyHeadwayWindows(windows, 2)).toHaveLength(2)
    const collapsed = simplifyHeadwayWindows(windows, 1)
    expect(collapsed).toHaveLength(1)
    expect(collapsed[0]).toEqual({ startMin: 360, endMin: 840, minHeadway: 6, maxHeadway: 20 })
  })

  it('keeps service gaps at every detail level, including level 1', () => {
    const windows = [
      [360, 420, 6],
      [900, 960, 6],
    ] as [number, number, number][]
    expect(simplifyHeadwayWindows(windows, 4)).toHaveLength(2)
    expect(simplifyHeadwayWindows(windows, 1)).toHaveLength(2)
    expect(simplifyHeadwayWindows(windows, 1)).toEqual([
      { startMin: 360, endMin: 420, minHeadway: 6, maxHeadway: 6 },
      { startMin: 900, endMin: 960, minHeadway: 6, maxHeadway: 6 },
    ])
  })

  it('merges each continuous block at level 1 without hiding real breaks', () => {
    const windows = [
      [390, 440, 25],
      [465, 505, 20],
      [530, 620, 30],
      [900, 1020, 30],
      [1020, 1070, 25],
      [1095, 1120, 25],
      [1145, 1170, 25],
      [1170, 1260, 30],
    ] as [number, number, number][]
    expect(simplifyHeadwayWindows(windows, 1)).toEqual([
      { startMin: 390, endMin: 620, minHeadway: 20, maxHeadway: 30 },
      { startMin: 900, endMin: 1260, minHeadway: 25, maxHeadway: 30 },
    ])
  })

  it('merges equal-headway windows separated by no more than one headway', () => {
    const windows = [
      [390, 450, 30],
      [480, 510, 30],
      [540, 630, 30],
      [900, 1050, 30],
      [1080, 1110, 30],
      [1140, 1260, 30],
    ] as [number, number, number][]
    const merged = simplifyHeadwayWindows(windows, 3)
    expect(merged).toEqual([
      { startMin: 390, endMin: 630, minHeadway: 30, maxHeadway: 30 },
      { startMin: 900, endMin: 1260, minHeadway: 30, maxHeadway: 30 },
    ])
  })

  it('extends a window and keeps a single-interval gap as its own period', () => {
    const windows = [
      [390, 440, 25],
      [465, 505, 20],
      [530, 620, 30],
      [900, 960, 30],
    ] as [number, number, number][]
    expect(simplifyHeadwayWindows(windows, 3)).toEqual([
      { startMin: 390, endMin: 465, minHeadway: 25, maxHeadway: 25 },
      { startMin: 465, endMin: 505, minHeadway: 20, maxHeadway: 20 },
      { startMin: 505, endMin: 530, minHeadway: 25, maxHeadway: 25 },
      { startMin: 530, endMin: 620, minHeadway: 30, maxHeadway: 30 },
      { startMin: 900, endMin: 960, minHeadway: 30, maxHeadway: 30 },
    ])
  })

  it('treats rounding-sized gaps as contiguous instead of a fake frequency period', () => {
    const windows = [
      [360, 420, 20],
      [422, 480, 25],
    ] as [number, number, number][]
    expect(simplifyHeadwayWindows(windows, 3)).toEqual([
      { startMin: 360, endMin: 422, minHeadway: 20, maxHeadway: 20 },
      { startMin: 422, endMin: 480, minHeadway: 25, maxHeadway: 25 },
    ])
    expect(simplifyHeadwayWindows(windows, 1)).toEqual([
      { startMin: 360, endMin: 480, minHeadway: 20, maxHeadway: 25 },
    ])
  })

  it('extends the next period when the gap matches its headway', () => {
    const windows = [
      [360, 420, 20],
      [450, 510, 30],
    ] as [number, number, number][]
    expect(simplifyHeadwayWindows(windows, 3)).toEqual([
      { startMin: 360, endMin: 420, minHeadway: 20, maxHeadway: 20 },
      { startMin: 420, endMin: 510, minHeadway: 30, maxHeadway: 30 },
    ])
  })
})

describe('interleaveServiceGaps', () => {
  it('inserts a gap row between genuinely separate windows', () => {
    const rows = interleaveServiceGaps([
      { startMin: 390, endMin: 620, minHeadway: 30, maxHeadway: 30 },
      { startMin: 900, endMin: 1020, minHeadway: 30, maxHeadway: 30 },
    ])
    expect(rows).toEqual([
      {
        kind: 'window',
        index: 0,
        window: { startMin: 390, endMin: 620, minHeadway: 30, maxHeadway: 30 },
      },
      { kind: 'gap', startMin: 620, endMin: 900 },
      {
        kind: 'window',
        index: 1,
        window: { startMin: 900, endMin: 1020, minHeadway: 30, maxHeadway: 30 },
      },
    ])
  })

  it('adds no gaps for contiguous or overlapping windows', () => {
    const rows = interleaveServiceGaps([
      { startMin: 360, endMin: 420, minHeadway: 12, maxHeadway: 12 },
      { startMin: 420, endMin: 480, minHeadway: 10, maxHeadway: 10 },
    ])
    expect(rows.every((row) => row.kind === 'window')).toBe(true)
  })
})
