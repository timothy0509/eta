'use client'

import { render } from '@/lib/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  __resetLivePulseSlotsForTests,
  EtaValue,
  LivePulse,
  MAX_ANIMATED_LIVE_PULSES,
  PaneEnter,
} from '@/components/m3/motion'

describe('PaneEnter', () => {
  it('applies the pane entrance class', () => {
    const { container } = render(<PaneEnter>view</PaneEnter>)
    expect((container.firstChild as HTMLElement | null)?.classList.contains('ui-pane-enter')).toBe(
      true
    )
  })
})

describe('EtaValue', () => {
  function mockEtaBox(initialClientWidth: number, initialScrollWidth: number) {
    let clientWidth = initialClientWidth
    let scrollWidth = initialScrollWidth
    const savedClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    const savedScrollWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => clientWidth,
    })
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get: () => scrollWidth,
    })
    return {
      setClientWidth(next: number) {
        clientWidth = next
      },
      setScrollWidth(next: number) {
        scrollWidth = next
      },
      restore() {
        if (savedClientWidth) {
          Object.defineProperty(HTMLElement.prototype, 'clientWidth', savedClientWidth)
        } else {
          Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
        }
        if (savedScrollWidth) {
          Object.defineProperty(HTMLElement.prototype, 'scrollWidth', savedScrollWidth)
        } else {
          Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth')
        }
      },
    }
  }

  it('renders the value with the tick class', () => {
    const { container } = render(<EtaValue key="5 min" value="5 min" />)
    const node = container.querySelector('.ui-eta-tick')
    expect(node?.textContent).toBe('5 min')
  })

  it('replaces the node when the key changes and keeps it when identical', () => {
    const { container, rerender } = render(<EtaValue key="5 min" value="5 min" />)
    const first = container.querySelector('.ui-eta-tick')
    rerender(<EtaValue key="5 min" value="5 min" />)
    expect(container.querySelector('.ui-eta-tick')).toBe(first)
    rerender(<EtaValue key="4 min" value="4 min" />)
    expect(container.querySelector('.ui-eta-tick')).not.toBe(first)
    expect(container.querySelector('.ui-eta-tick')?.textContent).toBe('4 min')
  })

  it('refits when the containing block grows', () => {
    const metrics = mockEtaBox(60, 80)
    const savedResizeObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')
    const observers: Array<{ callback: ResizeObserverCallback; observed: Element[] }> = []
    class FakeResizeObserver {
      private readonly entry: { callback: ResizeObserverCallback; observed: Element[] }
      constructor(callback: ResizeObserverCallback) {
        this.entry = { callback, observed: [] }
        observers.push(this.entry)
      }
      observe(target: Element) {
        this.entry.observed.push(target)
      }
      unobserve(target: Element) {
        const index = this.entry.observed.indexOf(target)
        if (index >= 0) this.entry.observed.splice(index, 1)
      }
      disconnect() {
        this.entry.observed.length = 0
      }
    }
    try {
      Object.defineProperty(globalThis, 'ResizeObserver', {
        configurable: true,
        writable: true,
        value: FakeResizeObserver,
      })
      const { container } = render(
        <div>
          <EtaValue key="即將到達" value="即將到達" fit />
        </div>
      )
      const node = container.querySelector('.ui-eta-tick') as HTMLElement
      const parent = node.parentElement as HTMLElement
      const observer = observers[0]
      expect(node.style.fontSize).toBe('12px')
      expect(observer).toBeDefined()
      expect(observer?.observed).toContain(parent)
      metrics.setClientWidth(100)
      observer?.callback(
        [{ target: parent } as unknown as ResizeObserverEntry],
        {} as unknown as ResizeObserver
      )
      expect(node.style.fontSize).toBe('')
    } finally {
      metrics.restore()
      if (savedResizeObserver) {
        Object.defineProperty(globalThis, 'ResizeObserver', savedResizeObserver)
      } else {
        Reflect.deleteProperty(globalThis, 'ResizeObserver')
      }
    }
  })

  it('refits values when a web font loads after they mount', async () => {
    const metrics = mockEtaBox(60, 80)
    const savedFonts = Object.getOwnPropertyDescriptor(document, 'fonts')
    let resolveReady: () => void = () => {}
    const ready = new Promise<void>((resolve) => {
      resolveReady = resolve
    })
    const listeners = new Map<string, Set<() => void>>()
    const fakeFonts = {
      ready,
      addEventListener(type: string, listener: () => void) {
        const bucket = listeners.get(type) ?? new Set<() => void>()
        bucket.add(listener)
        listeners.set(type, bucket)
      },
    } as unknown as FontFaceSet
    const fireLoadingDone = () => {
      for (const listener of listeners.get('loadingdone') ?? []) listener()
    }
    try {
      Object.defineProperty(document, 'fonts', { configurable: true, value: fakeFonts })
      const first = render(<EtaValue key="first" value="即將到達" fit />)
      const firstNode = first.container.querySelector('.ui-eta-tick') as HTMLElement
      expect(firstNode.style.fontSize).toBe('12px')
      resolveReady()
      await Promise.resolve()
      metrics.setScrollWidth(100)
      fireLoadingDone()
      expect(firstNode.style.fontSize).toBe('9.6px')

      // A value mounted after `ready` resolved still refits when its face arrives.
      metrics.setScrollWidth(80)
      const second = render(<EtaValue key="second" value="即將到達" fit />)
      const secondNode = second.container.querySelector('.ui-eta-tick') as HTMLElement
      expect(secondNode.style.fontSize).toBe('12px')
      metrics.setScrollWidth(100)
      fireLoadingDone()
      expect(secondNode.style.fontSize).toBe('9.6px')
    } finally {
      metrics.restore()
      if (savedFonts) {
        Object.defineProperty(document, 'fonts', savedFonts)
      } else {
        Reflect.deleteProperty(document, 'fonts')
      }
    }
  })

  it('shrinks overflowing values to one line when fit is enabled', () => {
    const metrics = mockEtaBox(60, 80)
    try {
      const { container } = render(<EtaValue key="即將到達" value="即將到達" fit />)
      const node = container.querySelector('.ui-eta-tick') as HTMLElement
      expect(node.classList.contains('whitespace-nowrap')).toBe(true)
      expect(node.style.fontSize).toBe('12px')
    } finally {
      metrics.restore()
    }
  })

  it('keeps the base size when the fitted value already fits', () => {
    const metrics = mockEtaBox(80, 80)
    try {
      const { container } = render(<EtaValue key="5 min" value="5 min" fit />)
      const node = container.querySelector('.ui-eta-tick') as HTMLElement
      expect(node.style.fontSize).toBe('')
    } finally {
      metrics.restore()
    }
  })

  it('leaves unconstrained values untouched when fit is off', () => {
    const metrics = mockEtaBox(60, 80)
    try {
      const { container } = render(<EtaValue key="即將到達" value="即將到達" />)
      const node = container.querySelector('.ui-eta-tick') as HTMLElement
      expect(node.classList.contains('whitespace-nowrap')).toBe(false)
      expect(node.style.fontSize).toBe('')
    } finally {
      metrics.restore()
    }
  })
})

describe('LivePulse', () => {
  beforeEach(() => {
    __resetLivePulseSlotsForTests()
  })

  it('animates at most the capped number of dots concurrently', () => {
    const { container } = render(
      <div>
        {Array.from({ length: MAX_ANIMATED_LIVE_PULSES + 2 }, (_, i) => (
          <LivePulse key={i} />
        ))}
      </div>
    )
    expect(container.querySelectorAll('.live-pulse')).toHaveLength(MAX_ANIMATED_LIVE_PULSES)
    expect(container.querySelectorAll('.bg-primary.relative')).toHaveLength(
      MAX_ANIMATED_LIVE_PULSES + 2
    )
  })

  it('renders a static dot when animate is false', () => {
    const { container } = render(<LivePulse animate={false} />)
    expect(container.querySelector('.live-pulse')).toBeNull()
    expect(container.querySelector('.bg-primary.relative')).not.toBeNull()
  })

  it('promotes a waiting dot when an animated dot unmounts', () => {
    const renderDots = (keys: string[]) => (
      <div>
        {keys.map((key) => (
          <LivePulse key={key} className={`pulse-${key}`} />
        ))}
      </div>
    )
    const { container, rerender } = render(renderDots(['a', 'b', 'c', 'd']))
    expect(container.querySelectorAll('.live-pulse')).toHaveLength(MAX_ANIMATED_LIVE_PULSES)
    expect(container.querySelector('.pulse-a.live-pulse')).not.toBeNull()
    expect(container.querySelector('.pulse-d.live-pulse')).toBeNull()

    rerender(renderDots(['b', 'c', 'd']))

    expect(container.querySelectorAll('.live-pulse')).toHaveLength(MAX_ANIMATED_LIVE_PULSES)
    expect(container.querySelector('.pulse-a')).toBeNull()
    expect(container.querySelector('.pulse-d.live-pulse')).not.toBeNull()
  })
})
