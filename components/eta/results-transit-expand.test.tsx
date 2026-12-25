'use client'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LrtResults } from '@/components/eta/results-lrt'
import { MtrResults } from '@/components/eta/results-mtr'
import type { MtrScheduleResponse } from '@/lib/eta/mtr'
import type { LrtScheduleResponse } from '@/lib/eta/direct/lrt'
import { act, fireEvent, render, screen } from '@/lib/test-utils'

type AnimateCall = {
  target: Element
  frames: Keyframe[]
  options: KeyframeAnimationOptions
  cancel: ReturnType<typeof vi.fn>
  resolveFinished: () => void
}

let animateCalls: AnimateCall[] = []
let originalAnimate: typeof Element.prototype.animate
let originalRect: typeof Element.prototype.getBoundingClientRect

function installAnimateMock() {
  animateCalls = []
  originalAnimate = Element.prototype.animate
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: function (frames: Keyframe[], options?: KeyframeAnimationOptions) {
      let resolveFinished!: () => void
      const finished = new Promise<void>((resolve) => {
        resolveFinished = resolve
      })
      const call: AnimateCall = {
        target: this as Element,
        frames,
        options: options ?? {},
        cancel: vi.fn(resolveFinished),
        resolveFinished,
      }
      animateCalls.push(call)
      return {
        cancel: call.cancel,
        finished,
        playState: 'running',
      } as unknown as Animation
    },
  })
}

function installRectMock(heightForSurface: (surface: HTMLElement) => number) {
  originalRect = Element.prototype.getBoundingClientRect
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: function () {
      if (this instanceof HTMLElement) {
        const button = this.querySelector<HTMLButtonElement>(':scope > button[aria-controls]')
        if (button) {
          const height = heightForSurface(this)
          return {
            x: 0,
            y: 0,
            left: 0,
            top: 0,
            width: 300,
            height,
            right: 300,
            bottom: height,
            toJSON: () => ({}),
          } as DOMRect
        }
      }
      return originalRect.call(this)
    },
  })
}

function restoreMocks() {
  if (originalAnimate) {
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: originalAnimate,
    })
  } else {
    delete (Element.prototype as { animate?: unknown }).animate
  }
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: originalRect,
  })
}

function panelRows(surface: HTMLElement): '1fr' | '0fr' {
  const button = surface.querySelector<HTMLButtonElement>(':scope > button[aria-controls]')
  const panel = document.getElementById(button?.getAttribute('aria-controls') ?? '')
  const rows =
    panel?.style.gridTemplateRows || (panel?.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
  return rows === '1fr' ? '1fr' : '0fr'
}

async function resolveAnimations() {
  await act(async () => {
    for (const call of [...animateCalls]) call.resolveFinished()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('Real MTR and LRT expandable rows', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }),
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('flips a real LRT row and keeps its subtitle visible when expanded', async () => {
    installAnimateMock()
    installRectMock((surface) => 80 + (panelRows(surface) === '1fr' ? 120 : 0))
    try {
      const schedule: LrtScheduleResponse = {
        system_time: '12:00',
        platform_list: [
          {
            platform_id: 1,
            route_list: [
              {
                train_length: 1,
                arrival_departure: 'D',
                dest_en: 'Central',
                dest_ch: '中環',
                time_en: '3',
                time_ch: '3',
                route_no: '505',
                stop: 0,
              },
            ],
          },
        ],
      }
      render(
        <LrtResults
          title="Central"
          lang="en"
          stationId="1"
          schedule={schedule}
          hasStation
          onRefresh={() => {}}
        />
      )

      const row = screen.getByRole('button', { name: /505 Central/ })
      expect(screen.getAllByText(/Departing/)).toHaveLength(1)
      fireEvent.click(row)
      expect(animateCalls.some((call) => call.frames[0] && 'clipPath' in call.frames[0])).toBe(true)
      expect(screen.getAllByText(/Departing/)).toHaveLength(1)
      await resolveAnimations()
    } finally {
      restoreMocks()
    }
  })

  it('flips a real MTR row whose header changes height', async () => {
    installAnimateMock()
    installRectMock((surface) => {
      const button = surface.querySelector<HTMLButtonElement>(':scope > button[aria-controls]')
      const expanded = button?.getAttribute('aria-expanded') === 'true'
      const headerHeight = expanded ? 40 : 120
      return headerHeight + (panelRows(surface) === '1fr' ? 160 : 0)
    })
    try {
      const schedule: MtrScheduleResponse = {
        status: 1,
        data: {
          'TWL-CEN': {
            UP: [
              { dest: 'TWL', plat: '1', ttnt: '2' },
              { dest: 'TWL', plat: '1', ttnt: '5' },
            ],
          },
        },
      }
      render(
        <MtrResults title="Central" lang="en" sta="CEN" schedule={schedule} onRefresh={() => {}} />
      )

      const row = screen.getByRole('button', { name: 'Tsuen Wan Line' })
      fireEvent.click(row)
      const clip = animateCalls.find((call) => call.frames[0] && 'clipPath' in call.frames[0])
      expect(clip?.frames).toEqual([
        { clipPath: 'inset(0px 0px 80px 0px round 24px)' },
        { clipPath: 'inset(0px 0px 0px 0px round 24px)' },
      ])
      await resolveAnimations()

      animateCalls = []
      fireEvent.click(row)
      const collapseClip = animateCalls.find(
        (call) => call.frames[0] && 'clipPath' in call.frames[0]
      )
      expect(collapseClip?.frames).toEqual([
        { clipPath: 'inset(0px 0px 80px 0px round 24px)' },
        { clipPath: 'inset(0px 0px 160px 0px round 24px)' },
      ])
      await resolveAnimations()
    } finally {
      restoreMocks()
    }
  })
})
