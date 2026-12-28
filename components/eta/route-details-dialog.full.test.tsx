'use client'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FullTimetable, TimetableTable } from '@/components/eta/route-details-dialog'
import type { HeadwayIndex, VariantSchedule } from '@/lib/eta/headway/types'
import type { TimetableVariantInfo } from '@/lib/eta/headway/route-timetable'
import { ALL_DAYS } from '@/lib/eta/headway/bands'
import { act, fireEvent, render } from '@/lib/test-utils'

const indexRef = vi.hoisted(() => ({ current: null as HeadwayIndex | null }))

vi.mock('@/lib/eta/headway/use-headway-schedule', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/headway/use-headway-schedule')>()
  return {
    ...actual,
    useHeadwayIndex: () => indexRef.current,
  }
})

const PING_TIN = { en: 'Ping Tin', tc: '平田', sc: '平田' }
const CENTRAL = { en: 'Central (Central Ferry Piers)', tc: '中環(渡輪碼頭)', sc: '中環(渡輪碼頭)' }
const ADMIRALTY = { en: 'Admiralty (Admiralty Centre)', tc: '金鐘(金鐘中心)', sc: '金鐘(金鐘中心)' }

function sameAllDays(day: (typeof ALL_DAYS)[number], windows: [number, number, number][]) {
  return { [day]: windows } as Partial<
    Record<(typeof ALL_DAYS)[number], [number, number, number][]>
  >
}

function everyDayTable<T>(make: (day: (typeof ALL_DAYS)[number]) => T) {
  return Object.fromEntries(ALL_DAYS.map((day) => [day, make(day)])) as Record<string, T>
}

const MAIN_OUTBOUND: VariantSchedule = {
  src: ['1256'],
  span: everyDayTable(() => ['0520', '2330'] as [string, string]),
  headway: everyDayTable(() => [[320, 1410, 15]] as [number, number, number][]),
}

const MAIN_INBOUND: VariantSchedule = {
  src: ['1257'],
  span: everyDayTable(() => ['0710', '2430'] as [string, string]),
  headway: everyDayTable(() => [[430, 1470, 20]] as [number, number, number][]),
}

const SPECIAL_OUTBOUND: VariantSchedule = {
  src: ['8317'],
  span: sameAllDays('monday', [[462, 474, 1]]) as VariantSchedule['span'],
  departures: Object.fromEntries(
    ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map((day) => [day, [462, 474]])
  ),
}

const INDEX: HeadwayIndex = {
  updated: '2026-12-21',
  holidays: [],
  variants: {
    'kmb|603|O|1': MAIN_OUTBOUND,
    'kmb|603|O|2': SPECIAL_OUTBOUND,
    'kmb|603|I|1': MAIN_INBOUND,
  },
}

const VARIANTS: TimetableVariantInfo[] = [
  { co: 'kmb', bound: 'O', serviceType: '1', origin: PING_TIN, destination: CENTRAL },
  { co: 'kmb', bound: 'O', serviceType: '2', origin: PING_TIN, destination: ADMIRALTY },
  { co: 'kmb', bound: 'I', serviceType: '1', origin: CENTRAL, destination: PING_TIN },
]

describe('FullTimetable direction and special sections', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-16T12:00:00'))
    indexRef.current = INDEX
  })

  afterEach(() => {
    vi.useRealTimers()
    indexRef.current = null
  })

  it('defaults direction to the selected stop-list variant and shows main even when a special was selected', () => {
    const { getByRole, getByText, queryByRole } = render(
      <FullTimetable baseKey="kmb|603|O|2" lang="en" variants={VARIANTS} currentKey="kmb|603|O|2" />
    )
    const directionButton = getByRole('button', { name: 'Switch to Inbound timetable' })
    expect(directionButton.textContent).toContain('Outbound')
    expect(directionButton.textContent).toContain('Central (Central Ferry Piers)')
    expect(directionButton.className).toContain('bg-primary-container')
    expect(directionButton.className).not.toContain('bg-secondary-container')
    expect(getByText('Every ~15 min')).not.toBeNull()
    expect(
      getByRole('button', { name: /Special departure timetables/ }).getAttribute('aria-expanded')
    ).toBe('false')
    expect(queryByRole('heading', { name: /Admiralty/ })).toBeNull()
  })

  it('expands the special departure timetable with a descriptive heading', () => {
    const { getByRole, getAllByText, queryByRole } = render(
      <FullTimetable baseKey="kmb|603|O|1" lang="en" variants={VARIANTS} />
    )
    const toggle = getByRole('button', { name: /Special departure timetables/ })
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
    expect(panel?.className).toContain('ui-expand-panel')
    expect(panel?.className).toContain('grid-rows-[0fr]')
    expect(panel?.getAttribute('aria-hidden')).toBe('true')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(panel?.className).toContain('grid-rows-[1fr]')
    expect(panel?.getAttribute('aria-hidden')).toBe('false')
    expect(getByRole('heading', { name: 'Ping Tin → Admiralty (Admiralty Centre)' })).not.toBeNull()
    expect(getAllByText('07:42').length).toBeGreaterThan(0)
    expect(getAllByText('07:54').length).toBeGreaterThan(0)
    expect(queryByRole('heading', { name: /Kai Tak/ })).toBeNull()
  })

  it('animates the special timetable panel with clip-path and transforms instead of grid rows', async () => {
    type Call = {
      target: Element
      frames: Keyframe[]
      options: KeyframeAnimationOptions
      cancel: ReturnType<typeof vi.fn>
      resolveFinished: () => void
    }
    const calls: Call[] = []
    const originalAnimate = Element.prototype.animate
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: function (frames: Keyframe[], options?: KeyframeAnimationOptions) {
        let resolveFinished!: () => void
        const finished = new Promise<void>((resolve) => {
          resolveFinished = resolve
        })
        const call: Call = {
          target: this as Element,
          frames,
          options: options ?? {},
          cancel: vi.fn(resolveFinished),
          resolveFinished,
        }
        calls.push(call)
        return {
          cancel: call.cancel,
          finished,
          playState: 'running',
        } as unknown as Animation
      },
    })

    try {
      const { getByRole } = render(
        <FullTimetable baseKey="kmb|603|O|1" lang="en" variants={VARIANTS} />
      )
      const toggle = getByRole('button', { name: /Special departure timetables/ })
      const panel = document.getElementById(
        toggle.getAttribute('aria-controls') ?? ''
      ) as HTMLElement
      const surface = panel.parentElement as HTMLElement
      const inner = panel.querySelector<HTMLElement>('.ui-expand-inner') as HTMLElement

      const rect = (height: number): DOMRect =>
        ({
          x: 0,
          y: 0,
          left: 0,
          top: 0,
          width: 300,
          height,
          right: 300,
          bottom: height,
          toJSON: () => ({}),
        }) as DOMRect
      Object.defineProperty(surface, 'getBoundingClientRect', {
        configurable: true,
        value: () => {
          const rows =
            panel.style.gridTemplateRows ||
            (panel.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
          return rect(rows === '1fr' ? 200 : 54)
        },
      })

      fireEvent.click(toggle)
      expect(panel.style.transition).toBe('none')
      const clip = calls.find((call) => call.target === surface)
      expect(clip?.frames).toEqual([
        { clipPath: 'inset(0px 0px 146px 0px round 16px)' },
        { clipPath: 'inset(0px 0px 0px 0px round 16px)' },
      ])
      const fade = calls.find((call) => call.target === inner)
      expect(fade?.frames[0]).toEqual({ opacity: 0, transform: 'translateY(-6px)' })
      expect(surface.style.clipPath).toContain('inset(')

      await act(async () => {
        for (const call of [...calls]) call.resolveFinished()
        await Promise.resolve()
        await Promise.resolve()
      })
      calls.length = 0
      expect(surface.style.clipPath).toBe('')
      expect(panel.style.gridTemplateRows).toBe('')

      fireEvent.click(toggle)
      expect(panel.style.gridTemplateRows).toBe('1fr')
      const collapseClip = calls.find((call) => call.target === surface)
      expect(collapseClip?.frames).toEqual([
        { clipPath: 'inset(0px 0px 0px 0px round 16px)' },
        { clipPath: 'inset(0px 0px 146px 0px round 16px)' },
      ])
      await act(async () => {
        for (const call of [...calls]) call.resolveFinished()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(panel.style.gridTemplateRows).toBe('')
      expect(panel.style.transition).toBe('none')
      expect(surface.style.clipPath).toBe('')
    } finally {
      if (originalAnimate) {
        Object.defineProperty(Element.prototype, 'animate', {
          configurable: true,
          writable: true,
          value: originalAnimate,
        })
      } else {
        delete (Element.prototype as { animate?: unknown }).animate
      }
    }
  })

  it('lists a same-endpoint fixed departure as a special timetable', () => {
    const lohas = { en: 'Lohas Park Station', tc: '康城站', sc: '康城站' }
    const tiu = { en: 'Tiu Keng Leng Station', tc: '調景嶺站', sc: '调景岭站' }
    const tsuenWan = { en: 'Tsuen Wan West Station', tc: '荃灣西站', sc: '荃湾西站' }
    const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
    indexRef.current = {
      updated: '2026-12-21',
      holidays: [],
      variants: {
        'kmb|290X|O|1': {
          src: ['8409'],
          span: everyDayTable(() => ['0510', '2230']),
          headway: everyDayTable(() => [[470, 1040, 30]]),
        },
        'kmb|290X|O|2': {
          src: ['1000512'],
          span: Object.fromEntries(weekdays.map((day) => [day, ['0640', '0715']])),
          departures: Object.fromEntries(weekdays.map((day) => [day, [400, 435]])),
        },
        'kmb|290X|O|3': {
          src: ['1000651'],
          span: Object.fromEntries(weekdays.map((day) => [day, ['1750', '1750']])),
          departures: Object.fromEntries(weekdays.map((day) => [day, [1070]])),
        },
      },
    }
    const { getAllByText, getByRole, getByText, queryByRole } = render(
      <FullTimetable
        baseKey="kmb|290X|O|1"
        lang="en"
        variants={[
          { co: 'kmb', bound: 'O', serviceType: '1', origin: lohas, destination: tsuenWan },
          { co: 'kmb', bound: 'O', serviceType: '2', origin: tiu, destination: tsuenWan },
          { co: 'kmb', bound: 'O', serviceType: '3', origin: lohas, destination: tsuenWan },
        ]}
      />
    )
    expect(getByText('07:50–17:20')).not.toBeNull()
    expect(queryByRole('heading', { name: /Lohas Park Station/ })).toBeNull()
    const toggle = getByRole('button', { name: /Special departure timetables/ })
    expect(toggle.textContent).toContain('2')
    fireEvent.click(toggle)
    expect(
      getByRole('heading', { name: 'Tiu Keng Leng Station → Tsuen Wan West Station' })
    ).not.toBeNull()
    expect(getAllByText('17:50').length).toBeGreaterThan(0)
    expect(
      getByRole('heading', { name: 'Lohas Park Station → Tsuen Wan West Station' })
    ).not.toBeNull()
  })

  it('uses the stop-difference description for a special timetable with the same endpoints', () => {
    const lohas = { en: 'Lohas Park Station', tc: '康城站', sc: '康城站' }
    const tsuenWan = { en: 'Tsuen Wan West Station', tc: '荃灣西站', sc: '荃湾西站' }
    const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
    indexRef.current = {
      updated: '2026-12-21',
      holidays: [],
      variants: {
        'kmb|290X|O|1': {
          src: ['8409'],
          span: everyDayTable(() => ['0510', '2230']),
          headway: everyDayTable(() => [[470, 1040, 30]]),
        },
        'kmb|290X|O|3': {
          src: ['1000651'],
          span: Object.fromEntries(weekdays.map((day) => [day, ['1750', '1750']])),
          departures: Object.fromEntries(weekdays.map((day) => [day, [1070]])),
        },
      },
    }
    const { getByRole, getByText } = render(
      <FullTimetable
        baseKey="kmb|290X|O|1"
        lang="en"
        variants={[
          { co: 'kmb', bound: 'O', serviceType: '1', origin: lohas, destination: tsuenWan },
          {
            co: 'kmb',
            bound: 'O',
            serviceType: '3',
            origin: lohas,
            destination: tsuenWan,
            stopNote: {
              kind: 'via',
              stops: [
                'Fire and Ambulance Services Academy',
                'The Chinese Medicine Hospital of Hong Kong',
              ],
              total: 2,
            },
          },
        ]}
      />
    )
    fireEvent.click(getByRole('button', { name: /Special departure timetables/ }))
    expect(
      getByRole('heading', { name: 'Lohas Park Station → Tsuen Wan West Station' })
    ).not.toBeNull()
    expect(
      getByText(
        'Via Fire and Ambulance Services Academy and The Chinese Medicine Hospital of Hong Kong'
      )
    ).not.toBeNull()
  })

  it('switches between inbound and outbound timetables inside the timetable UI', () => {
    const { getByRole, getByText, queryByRole } = render(
      <FullTimetable baseKey="kmb|603|O|1" lang="en" variants={VARIANTS} />
    )
    fireEvent.click(getByRole('button', { name: 'Switch to Inbound timetable' }))
    expect(getByText('Every ~20 min')).not.toBeNull()
    const toggle = getByRole('button', { name: 'Switch to Outbound timetable' })
    expect(toggle.textContent).toContain('Inbound')
    expect(toggle.textContent).toContain('Ping Tin')
    // The weekday-only special belongs to the outbound direction.
    expect(queryByRole('button', { name: /Special departure timetables/ })).toBeNull()
  })

  it('keeps the direction button on one row without a separate Direction label', () => {
    const { getByRole, queryByText } = render(
      <FullTimetable baseKey="kmb|603|O|1" lang="en" variants={VARIANTS} />
    )
    expect(queryByText('Direction')).toBeNull()
    const toggle = getByRole('button', { name: 'Switch to Inbound timetable' })
    expect(toggle.className).toContain('w-full')
  })

  it('wraps day bands instead of scrolling them horizontally', () => {
    const weekday = ['0600', '2200'] as [string, string]
    const saturday = ['0600', '2300'] as [string, string]
    const sunday = ['0700', '2300'] as [string, string]
    const dayTable = <T,>(make: (day: (typeof ALL_DAYS)[number]) => T) =>
      Object.fromEntries(ALL_DAYS.map((day) => [day, make(day)])) as Record<
        (typeof ALL_DAYS)[number],
        T
      >
    const banded: VariantSchedule = {
      src: ['banded'],
      span: dayTable((day) =>
        day === 'saturday' ? saturday : day === 'sunday' || day === 'holiday' ? sunday : weekday
      ),
      headway: dayTable(() => [[360, 1380, 15]] as [number, number, number][]),
    }
    indexRef.current = {
      updated: '2026-12-21',
      holidays: [],
      variants: { 'kmb|118|O|1': banded },
    }
    const { getByRole, getByText } = render(
      <FullTimetable
        baseKey="kmb|118|O|1"
        lang="en"
        variants={[
          { co: 'kmb', bound: 'O', serviceType: '1', origin: PING_TIN, destination: CENTRAL },
        ]}
      />
    )
    const group = getByRole('group', { name: 'Full timetable' })
    expect(group.className).toContain('flex-wrap')
    expect(group.className).not.toContain('overflow-x-auto')
    expect(getByRole('button', { name: /Weekdays/ })).not.toBeNull()
    expect(getByRole('button', { name: /Saturdays/ })).not.toBeNull()
    fireEvent.click(getByRole('button', { name: /Sundays & holidays/ }))
    expect(getByText('07:00')).not.toBeNull()
    expect(getByText('23:00')).not.toBeNull()
  })
})

describe('TimetableTable service gaps', () => {
  it('merges equal 30-minute windows and labels the real midday break', () => {
    const saturday: VariantSchedule = {
      src: ['1066', '1000142'],
      span: { saturday: ['0630', '2100'] },
      headway: {
        saturday: [
          [390, 450, 30],
          [480, 510, 30],
          [540, 630, 30],
          [900, 1050, 30],
          [1080, 1110, 30],
          [1140, 1260, 30],
        ],
      },
    }
    const { getAllByRole, getByText, queryByText } = render(
      <TimetableTable schedule={saturday} dayType="saturday" lang="en" detail={3} />
    )
    expect(getByText('06:30–10:30')).not.toBeNull()
    expect(getByText('15:00–21:00')).not.toBeNull()
    expect(getAllByRole('separator')).toHaveLength(1)
    expect(queryByText('10:30–15:00')).toBeNull()
    expect(queryByText('No scheduled departures')).toBeNull()
    expect(queryByText('08:00–08:30')).toBeNull()
    expect(queryByText('18:00–18:30')).toBeNull()
  })

  it('turns the 08:25-08:50 interval into its own 25-minute period', () => {
    const weekday: VariantSchedule = {
      src: ['1066', '1000142'],
      span: { monday: ['0630', '2100'] },
      headway: {
        monday: [
          [390, 440, 25],
          [465, 505, 20],
          [530, 620, 30],
          [900, 1020, 30],
        ],
      },
    }
    const { getAllByText, getAllByRole, getByText, queryByText } = render(
      <TimetableTable schedule={weekday} dayType="monday" lang="en" detail={3} />
    )
    expect(getByText('06:30–07:45')).not.toBeNull()
    expect(getByText('07:45–08:25')).not.toBeNull()
    expect(getByText('08:25–08:50')).not.toBeNull()
    expect(getByText('08:50–10:20')).not.toBeNull()
    expect(getAllByText('Every ~25 min')).toHaveLength(2)
    expect(queryByText('06:30–07:20')).toBeNull()
    // The midday break remains a divider; the small boundary periods do not.
    expect(getAllByRole('separator')).toHaveLength(1)
  })

  it('keeps the midday break at the lowest detail level', () => {
    const weekday: VariantSchedule = {
      src: ['1066', '1000142'],
      span: { monday: ['0630', '2100'] },
      headway: {
        monday: [
          [390, 440, 25],
          [465, 505, 20],
          [530, 620, 30],
          [900, 1020, 30],
          [1020, 1070, 25],
          [1095, 1120, 25],
          [1145, 1170, 25],
          [1170, 1260, 30],
        ],
      },
    }
    const { getAllByRole, getByText, queryByText } = render(
      <TimetableTable schedule={weekday} dayType="monday" lang="en" detail={1} />
    )
    expect(getByText('06:30–10:20')).not.toBeNull()
    expect(getByText('15:00–21:00')).not.toBeNull()
    expect(getByText('Every 20-30 min')).not.toBeNull()
    expect(getByText('Every 25-30 min')).not.toBeNull()
    expect(queryByText('06:30–21:00')).toBeNull()
    expect(getAllByRole('separator')).toHaveLength(1)
  })
})
