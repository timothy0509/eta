import type { HeadwayWindow } from '@/lib/eta/headway/types'

export const TIMETABLE_DETAIL_MIN = 1
export const TIMETABLE_DETAIL_MAX = 5
export const TIMETABLE_DETAIL_DEFAULT = 3

/** Clamp a stored detail level into the 1-5 slider band. */
export function clampTimetableDetail(value: unknown): number {
  const n = typeof value === 'number' ? value : TIMETABLE_DETAIL_DEFAULT
  if (Number.isNaN(n)) return TIMETABLE_DETAIL_DEFAULT
  return Math.min(TIMETABLE_DETAIL_MAX, Math.max(TIMETABLE_DETAIL_MIN, Math.round(n)))
}

export type MergedHeadwayWindow = {
  startMin: number
  endMin: number
  minHeadway: number
  maxHeadway: number
}

const TOLERANCE_BY_DETAIL: Record<number, number> = {
  4: 1,
  3: 2,
  2: 4,
}

/**
 * Merge nearby frequency windows whose headways stay within the detail
 * level's tolerance. Level 5 returns every GTFS window untouched. Level 1
 * collapses the whole day into one span with the shortest to longest
 * headway. Middle levels merge when the gap is no longer than the headway
 * itself and the headways sit within tolerance. Boundary gaps that match one
 * side extend that period, short single-interval gaps become their own
 * period, and longer breaks stay dividers.
 */
export function simplifyHeadwayWindows(
  windows: HeadwayWindow[],
  detail: number
): MergedHeadwayWindow[] {
  const level = clampTimetableDetail(detail)
  const sorted = [...windows].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (sorted.length === 0) return []
  if (level >= TIMETABLE_DETAIL_MAX) {
    return sorted.map(([startMin, endMin, headwayMin]) => ({
      startMin,
      endMin,
      minHeadway: headwayMin,
      maxHeadway: headwayMin,
    }))
  }
  const tolerance = TOLERANCE_BY_DETAIL[level] ?? 2
  if (level <= TIMETABLE_DETAIL_MIN) {
    // At the lowest detail level, collapse each continuous block of service
    // into one span with its shortest-to-longest headway. Real breaks still
    // split the day instead of claiming service across the whole range.
    const blocks: MergedHeadwayWindow[] = []
    let cur: MergedHeadwayWindow = {
      startMin: sorted[0]![0],
      endMin: sorted[0]![1],
      minHeadway: sorted[0]![2],
      maxHeadway: sorted[0]![2],
    }
    let prevHeadway = sorted[0]![2]
    for (const [s, e, h] of sorted.slice(1)) {
      const gap = s - cur.endMin
      const continuous = gap <= Math.max(prevHeadway, h) + tolerance
      if (!continuous) {
        blocks.push(cur)
        cur = { startMin: s, endMin: e, minHeadway: h, maxHeadway: h }
        prevHeadway = h
        continue
      }
      const gapHeadway = gap > tolerance ? gap : null
      cur = {
        startMin: cur.startMin,
        endMin: Math.max(cur.endMin, e),
        minHeadway: Math.min(cur.minHeadway, h, gapHeadway ?? Infinity),
        maxHeadway: Math.max(cur.maxHeadway, h, gapHeadway ?? 0),
      }
      prevHeadway = h
    }
    blocks.push(cur)
    return blocks
  }
  const merged: MergedHeadwayWindow[] = []
  let cur: MergedHeadwayWindow = {
    startMin: sorted[0]![0],
    endMin: sorted[0]![1],
    minHeadway: sorted[0]![2],
    maxHeadway: sorted[0]![2],
  }
  for (const [s, e, h] of sorted.slice(1)) {
    const gap = s - cur.endMin
    const nextMin = Math.min(cur.minHeadway, h)
    const nextMax = Math.max(cur.maxHeadway, h)
    const continuous = gap <= Math.max(cur.maxHeadway, h) + tolerance
    if (continuous && nextMax - nextMin <= tolerance) {
      cur = {
        startMin: cur.startMin,
        endMin: Math.max(cur.endMin, e),
        minHeadway: nextMin,
        maxHeadway: nextMax,
      }
      continue
    }
    if (gap > 0 && gap <= tolerance) {
      // Rounding-sized gaps are boundaries, not a one-or-two-minute service.
      merged.push({ ...cur, endMin: s })
      cur = { startMin: s, endMin: e, minHeadway: h, maxHeadway: h }
      continue
    }
    if (gap > 0 && Math.abs(gap - cur.maxHeadway) <= tolerance) {
      // The gap fits the current period's headway: extend the current period
      // to the next window's start instead of inventing a break or a ditto
      // period for the boundary.
      merged.push({ ...cur, endMin: s })
      cur = { startMin: s, endMin: e, minHeadway: h, maxHeadway: h }
      continue
    }
    if (gap > 0 && Math.abs(gap - h) <= tolerance) {
      // The gap fits the next period's headway: that period starts at the
      // previous window's end.
      merged.push(cur)
      cur = { startMin: cur.endMin, endMin: e, minHeadway: h, maxHeadway: h }
      continue
    }
    if (gap > 0 && gap <= Math.max(cur.maxHeadway, h) + tolerance) {
      // A single interval between two windows can be a frequency period of
      // its own (e.g. 08:25-08:50 at a 25-minute interval between 20- and
      // 30-minute periods). Longer breaks stay dividers.
      merged.push(cur)
      merged.push({
        startMin: cur.endMin,
        endMin: s,
        minHeadway: gap,
        maxHeadway: gap,
      })
      cur = { startMin: s, endMin: e, minHeadway: h, maxHeadway: h }
      continue
    }
    merged.push(cur)
    cur = { startMin: s, endMin: e, minHeadway: h, maxHeadway: h }
  }
  merged.push(cur)
  return merged
}

export type TimetableDisplayRow =
  | { kind: 'window'; index: number; window: MergedHeadwayWindow }
  | { kind: 'gap'; startMin: number; endMin: number }

/**
 * Interleave divider rows between frequency windows so peak-only routes show
 * the break instead of silently jumping from one range to the next. Gaps are
 * half-open spans between the previous window's end and the next window's
 * start.
 */
export function interleaveServiceGaps(windows: MergedHeadwayWindow[]): TimetableDisplayRow[] {
  const sorted = [...windows].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)
  const rows: TimetableDisplayRow[] = []
  let previousEnd: number | null = null
  sorted.forEach((window, index) => {
    if (previousEnd !== null && window.startMin > previousEnd) {
      rows.push({ kind: 'gap', startMin: previousEnd, endMin: window.startMin })
    }
    rows.push({ kind: 'window', index, window })
    previousEnd = previousEnd === null ? window.endMin : Math.max(previousEnd, window.endMin)
  })
  return rows
}
