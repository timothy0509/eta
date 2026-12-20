import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { render } from '@/lib/test-utils'

type FakeObserver = {
  callback: ResizeObserverCallback
  observed: Element[]
  unobserved: Element[]
  observe: (target: Element) => void
  unobserve: (target: Element) => void
  disconnect: () => void
}

const rafQueue = new Map<number, FrameRequestCallback>()
let observers: FakeObserver[] = []
let rafId = 0

const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
const originalScrollWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth')

function flushNextRaf(): boolean {
  const next = rafQueue.entries().next().value as [number, FrameRequestCallback] | undefined
  if (!next) return false
  rafQueue.delete(next[0])
  act(() => {
    next[1](0)
  })
  return true
}

beforeEach(() => {
  vi.resetModules()
  rafQueue.clear()
  observers = []
  rafId = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    rafId += 1
    rafQueue.set(rafId, callback)
    return rafId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafQueue.delete(id)
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private entry: FakeObserver
      constructor(callback: ResizeObserverCallback) {
        this.entry = {
          callback,
          observed: [],
          unobserved: [],
          observe: (target) => {
            this.entry.observed.push(target)
          },
          unobserve: (target) => {
            this.entry.unobserved.push(target)
          },
          disconnect: () => {},
        }
        observers.push(this.entry)
      }
      observe(target: Element) {
        this.entry.observe(target)
      }
      unobserve(target: Element) {
        this.entry.unobserve(target)
      }
      disconnect() {
        this.entry.disconnect()
      }
    }
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  if (originalClientWidth) {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth)
  } else {
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
  }
  if (originalScrollWidth) {
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', originalScrollWidth)
  } else {
    delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth
  }
})

function installWidths(options: { containerWidth: number; contentWidth: number; slow?: boolean }) {
  let slow = options.slow === true
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      if (this.classList.contains('block') && this.classList.contains('overflow-hidden')) {
        if (slow) {
          slow = false
          const end = performance.now() + 5
          while (performance.now() < end) {
            // Force the shared scheduler past its slice budget.
          }
        }
        return options.containerWidth
      }
      return 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute('data-measure') ? options.contentWidth : 0
    },
  })
}

describe('Marquee measurement scheduler', () => {
  it('shares one observer and one rAF across marquee instances', async () => {
    installWidths({ containerWidth: 50, contentWidth: 100 })
    const { Marquee } = await import('@/components/ui/marquee')
    const { container, unmount } = render(
      <div>
        <Marquee>First long label</Marquee>
        <Marquee>Second long label</Marquee>
      </div>
    )

    expect(observers).toHaveLength(1)
    expect(observers[0]?.observed).toHaveLength(2)
    expect(rafId).toBe(1)

    while (rafQueue.size > 0) {
      expect(flushNextRaf()).toBe(true)
    }
    expect(container.querySelectorAll('.marquee-container')).toHaveLength(2)
    expect(container.querySelectorAll('.marquee-track')).toHaveLength(2)

    unmount()
    expect(observers[0]?.unobserved).toHaveLength(2)
  })

  it('defers remaining measurements to the next frame after its time slice', async () => {
    installWidths({ containerWidth: 50, contentWidth: 100, slow: true })
    const { Marquee } = await import('@/components/ui/marquee')
    const { container, unmount } = render(
      <div>
        <Marquee>First long label</Marquee>
        <Marquee>Second long label</Marquee>
      </div>
    )

    expect(flushNextRaf()).toBe(true)
    expect(container.querySelectorAll('.marquee-container')).toHaveLength(1)
    expect(rafId).toBe(2)

    while (rafQueue.size > 0) {
      expect(flushNextRaf()).toBe(true)
    }
    expect(container.querySelectorAll('.marquee-container')).toHaveLength(2)
    expect(rafId).toBe(2)
    unmount()
  })
})
