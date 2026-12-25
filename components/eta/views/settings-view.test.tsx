'use client'

import { ThemeProvider } from 'next-themes'
import { describe, expect, it, beforeEach, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/lib/test-utils'
import { SettingsView } from '@/components/eta/views/settings-view'
import { useAppStore } from '@/lib/store'

// The settings view switches layouts at the Tailwind lg breakpoint via
// matchMedia. jsdom has no real media queries, so tests pick a side and can
// flip it to exercise breakpoint-change behavior.
const DESKTOP_QUERY = '(min-width: 1024px)'

type MediaController = {
  setDesktop: (desktop: boolean) => void
}

function mockMatchMedia(desktop = false): MediaController {
  let matchesDesktop = desktop
  const changeHandlers: Array<() => void> = []
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      get matches() {
        return matchesDesktop && query === DESKTOP_QUERY
      },
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_event: string, handler: () => void) => {
        if (query === DESKTOP_QUERY) changeHandlers.push(handler)
      },
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
  return {
    setDesktop(value: boolean) {
      matchesDesktop = value
      for (const handler of changeHandlers) handler()
    },
  }
}

function renderSettings() {
  return render(
    <ThemeProvider attribute="class">
      <SettingsView lang="en" />
    </ThemeProvider>
  )
}

describe('SettingsView', () => {
  beforeEach(() => {
    mockMatchMedia(false)
    useAppStore.setState({
      lang: 'en',
      autoRefreshSeconds: 60,
      nearbyRadiusKm: 2,
      preferredStopCompany: 'kmb',
      favorites: [],
      favoritesGroups: [],
      recents: [],
    })
  })

  it('lists every category in the desktop sidebar and shows one panel at a time', () => {
    mockMatchMedia(true)
    renderSettings()
    for (const label of [
      'Appearance',
      'Language',
      'Auto Refresh',
      'Route information',
      'Stop order',
      'Nearby',
      'Timetable detail',
      'Saved data',
      'Storage',
      'About',
    ]) {
      expect(screen.getByRole('tab', { name: label })).not.toBeNull()
    }
    // Default panel is appearance; other panels stay hidden.
    expect(screen.getByRole('heading', { name: 'Appearance' })).not.toBeNull()
    expect(screen.queryByRole('heading', { name: 'Storage' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Storage' }))
    expect(screen.getByRole('heading', { name: 'Storage' })).not.toBeNull()
    expect(screen.queryByRole('heading', { name: 'Appearance' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/settings\.[a-zA-Z]+/)
    expect(document.body.textContent).not.toMatch(/common\.[a-zA-Z]+/)
  })

  it('renders a mobile accordion with one section open at a time', () => {
    renderSettings()
    // No desktop tab strip on mobile.
    expect(screen.queryByRole('tab')).toBeNull()
    for (const label of ['Appearance', 'Saved data', 'Storage', 'About']) {
      expect(screen.getByRole('button', { name: label })).not.toBeNull()
    }
    // Appearance is expanded by default; collapsed sections stay out of the
    // accessibility tree along with their controls.
    expect(screen.getByRole('region', { name: 'Appearance' })).not.toBeNull()
    const appearanceToggle = screen.getByRole('button', { name: 'Appearance' })
    const appearancePanel = document.getElementById(
      appearanceToggle.getAttribute('aria-controls') ?? ''
    )
    expect(appearancePanel?.className).toContain('ui-expand-panel')
    expect(screen.queryByRole('region', { name: 'Saved data' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear search history' })).toBeNull()
    // Expanding a section reveals its controls and collapses the previous one.
    fireEvent.click(screen.getByRole('button', { name: 'Saved data' }))
    expect(screen.getByRole('region', { name: 'Saved data' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Clear search history' })).not.toBeNull()
    expect(screen.queryByRole('region', { name: 'Appearance' })).toBeNull()
    // Tapping the open header collapses it again.
    fireEvent.click(screen.getByRole('button', { name: 'Saved data' }))
    expect(screen.queryByRole('region', { name: 'Saved data' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear search history' })).toBeNull()
  })

  it('batches accordion followers and cancels in-flight animations on rapid toggle', async () => {
    type Call = {
      target: Element
      frames: Keyframe[]
      options: KeyframeAnimationOptions
      cancel: ReturnType<typeof vi.fn>
      resolveFinished: () => void
    }
    const calls: Call[] = []
    const originalAnimate = Element.prototype.animate
    const originalRect = Element.prototype.getBoundingClientRect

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
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      writable: true,
      value: function () {
        if (this instanceof HTMLElement && this.matches('section.card-m3')) {
          const button = this.querySelector<HTMLButtonElement>('button[aria-controls]')
          const panel = button
            ? document.getElementById(button.getAttribute('aria-controls') ?? '')
            : null
          const rows = panel
            ? panel.style.gridTemplateRows ||
              (panel.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
            : '0fr'
          const height = 60 + (rows === '1fr' ? 200 : 0)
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
        return originalRect.call(this)
      },
    })

    try {
      renderSettings()
      const card = (name: string) =>
        screen.getByRole('button', { name }).closest('section') as HTMLElement
      const appearance = card('Appearance')
      const saved = card('Saved data')
      const storage = card('Storage')

      fireEvent.click(screen.getByRole('button', { name: 'Saved data' }))
      await act(async () => {
        await Promise.resolve()
      })

      expect(calls.some((call) => call.target === appearance && call.frames[0]?.clipPath)).toBe(
        true
      )
      expect(calls.some((call) => call.target === saved && call.frames[0]?.clipPath)).toBe(true)
      const storageFollower = calls.find(
        (call) => call.target === storage && call.frames.every((frame) => 'transform' in frame)
      )
      expect(storageFollower?.frames).toEqual([
        { transform: 'translateY(-200px)' },
        { transform: 'translateY(-200px)' },
      ])

      const firstBatch = [...calls]
      fireEvent.click(screen.getByRole('button', { name: 'Storage' }))
      await act(async () => {
        await Promise.resolve()
      })
      expect(firstBatch.every((call) => call.cancel.mock.calls.length > 0)).toBe(true)

      await act(async () => {
        for (const call of [...calls]) call.resolveFinished()
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(
        document.getElementById(
          screen.getByRole('button', { name: 'Storage' }).getAttribute('aria-controls') ?? ''
        )?.style.gridTemplateRows
      ).toBe('')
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
      Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
        configurable: true,
        writable: true,
        value: originalRect,
      })
    }
  })

  it('falls back to the first category when a collapsed mobile view grows to desktop', () => {
    const media = mockMatchMedia()
    renderSettings()
    // Collapse the open section so no category stays active.
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }))
    expect(screen.queryByRole('region')).toBeNull()
    // Grow past the lg breakpoint: the desktop panel must not stay empty.
    act(() => media.setDesktop(true))
    const appearanceTab = screen.getByRole('tab', { name: 'Appearance' })
    expect(appearanceTab.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Appearance' })).not.toBeNull()
    expect(screen.queryByRole('heading', { name: 'Storage' })).toBeNull()
  })

  it('changes the persisted preferred stop company', () => {
    mockMatchMedia(true)
    renderSettings()
    fireEvent.click(screen.getByRole('tab', { name: 'Stop order' }))
    fireEvent.click(screen.getByRole('button', { name: 'NLB' }))
    expect(useAppStore.getState().preferredStopCompany).toBe('nlb')
    expect(screen.getByRole('button', { name: 'NLB' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'No preference' }))
    expect(useAppStore.getState().preferredStopCompany).toBeNull()
  })

  it('changes the persisted nearby radius', () => {
    mockMatchMedia(true)
    renderSettings()
    fireEvent.click(screen.getByRole('tab', { name: 'Nearby' }))
    const slider = screen.getByLabelText('Search radius') as HTMLInputElement
    fireEvent.change(slider, { target: { value: '3.5' } })
    expect(useAppStore.getState().nearbyRadiusKm).toBe(3.5)
  })

  it('clears search history after a confirm tap', () => {
    useAppStore.getState().addRecent({
      id: 'mtr:CEN',
      mode: 'mtr',
      title: 'Central',
      line: 'TWL',
      sta: 'CEN',
    })
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Saved data' }))
    const clearButton = screen.getByRole('button', { name: 'Clear search history' })
    fireEvent.click(clearButton)
    expect(useAppStore.getState().recents).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Tap again to confirm' }))
    expect(useAppStore.getState().recents).toHaveLength(0)
  })

  it('shows a notice after clearing the cache', async () => {
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Storage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear cached timetables' }))
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe('Cache cleared.')
  })

  it('reports skipped entries on a partial import', async () => {
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Saved data' }))
    const file = new File(
      [
        JSON.stringify([
          { id: 'mtr:CEN', mode: 'mtr', title: 'Central', line: 'TWL', sta: 'CEN' },
          { id: 'broken', title: 'Missing mode' },
        ]),
      ],
      'favorites.json',
      { type: 'application/json' }
    )
    fireEvent.change(screen.getByLabelText('Import'), { target: { files: [file] } })
    expect(await screen.findByText('1 of 2 imported, 1 skipped')).not.toBeNull()
    expect(useAppStore.getState().favorites).toHaveLength(1)
  })

  it('accepts an empty array import and reports zero', async () => {
    useAppStore.setState({
      favorites: [{ id: 'mtr:CEN', mode: 'mtr', title: 'Central', line: 'TWL', sta: 'CEN' }],
    })
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Saved data' }))
    const file = new File(['[]'], 'empty.json', { type: 'application/json' })
    fireEvent.change(screen.getByLabelText('Import'), { target: { files: [file] } })
    expect(await screen.findByText('0 favorites ready')).not.toBeNull()
    expect(useAppStore.getState().favorites).toHaveLength(0)
  })

  it('rejects a non-array file', async () => {
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Saved data' }))
    const file = new File(['{"favorites": []}'], 'bad.json', { type: 'application/json' })
    fireEvent.change(screen.getByLabelText('Import'), { target: { files: [file] } })
    expect(await screen.findByText('Could not read that file.')).not.toBeNull()
  })
})
