'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

type MarqueeMeasureTask = { container: HTMLElement; check: () => void }

// One shared observer/rAF batches every Marquee measurement on a screen. The
// old per-instance ResizeObserver + rAF setup spawned dozens of observers and
// callbacks when the routes list mounted.
const marqueeTasks = new Set<MarqueeMeasureTask>()
const taskByContainer = new WeakMap<Element, MarqueeMeasureTask>()
const dirtyMarqueeTasks = new Set<MarqueeMeasureTask>()
let sharedMarqueeRaf = 0
let sharedMarqueeObserver: ResizeObserver | null = null
const MARQUEE_SLICE_MS = 4

function scheduleMarqueeMeasure(): void {
  if (sharedMarqueeRaf) return
  sharedMarqueeRaf = requestAnimationFrame(flushMarqueeMeasure)
}

function flushMarqueeMeasure(): void {
  sharedMarqueeRaf = 0
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now()
  for (const task of Array.from(dirtyMarqueeTasks)) {
    dirtyMarqueeTasks.delete(task)
    if (!marqueeTasks.has(task)) continue
    task.check()
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (now - start >= MARQUEE_SLICE_MS) break
  }
  if (dirtyMarqueeTasks.size > 0) scheduleMarqueeMeasure()
}

function registerMarquee(container: HTMLElement, check: () => void): () => void {
  const task: MarqueeMeasureTask = { container, check }
  marqueeTasks.add(task)
  taskByContainer.set(container, task)
  dirtyMarqueeTasks.add(task)
  if (typeof ResizeObserver !== 'undefined') {
    if (!sharedMarqueeObserver) {
      sharedMarqueeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const target = taskByContainer.get(entry.target)
          if (target && marqueeTasks.has(target)) dirtyMarqueeTasks.add(target)
        }
        scheduleMarqueeMeasure()
      })
    }
    sharedMarqueeObserver.observe(container)
  }
  scheduleMarqueeMeasure()
  return () => {
    marqueeTasks.delete(task)
    dirtyMarqueeTasks.delete(task)
    taskByContainer.delete(container)
    sharedMarqueeObserver?.unobserve(container)
  }
}

type Props = {
  children: React.ReactNode
  className?: string
  /** Speed in pixels per second (default 30) */
  speed?: number
  /** Tooltip with the full text, shown when content truncates */
  title?: string
}

/**
 * A single-line text container that scrolls horizontally when content overflows.
 * Uses duplicate content approach for seamless infinite scroll.
 * - Only animates when overflow is detected (scrollWidth > clientWidth)
 * - Pauses animation on hover / touch
 */
export function Marquee({ children, className, speed = 30, title }: Props) {
  const containerRef = React.useRef<HTMLSpanElement>(null)
  const [needsMarquee, setNeedsMarquee] = React.useState(false)
  const [animDuration, setAnimDuration] = React.useState(5)
  const [scrollDistance, setScrollDistance] = React.useState(0)
  const lastMeasureRef = React.useRef({ overflowing: false, distance: 0, duration: 5 })

  // Check if content overflows and calculate animation duration.
  // Cached so repeated observer fires and parent rerenders do not
  // force state updates when the measured widths are unchanged.
  React.useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    const check = () => {
      // Find the measurement span
      const measureSpan = container.querySelector('span[data-measure]') as HTMLElement | null
      if (!measureSpan) return

      const containerW = container.clientWidth
      const contentW = measureSpan.scrollWidth
      if (!containerW || !contentW) return
      const isOverflowing = contentW > containerW

      if (!isOverflowing) {
        if (lastMeasureRef.current.overflowing) {
          lastMeasureRef.current = { overflowing: false, distance: 0, duration: 5 }
          setNeedsMarquee(false)
        }
        return
      }

      // Users who opted out of motion get static text instead of a
      // scrolling heading, even when the content overflows.
      if (reduceMotion) {
        if (lastMeasureRef.current.overflowing) {
          lastMeasureRef.current = { overflowing: false, distance: 0, duration: 5 }
          setNeedsMarquee(false)
        }
        return
      }

      if (speed <= 0) return
      // Distance to scroll = one copy width + gap
      const gap = 32 // 2rem = 32px
      const distance = contentW + gap
      const duration = distance / speed
      const last = lastMeasureRef.current
      if (
        last.overflowing &&
        last.distance === distance &&
        Math.abs(last.duration - duration) < 0.01
      ) {
        return
      }
      lastMeasureRef.current = { overflowing: true, distance, duration }
      setNeedsMarquee(true)
      setScrollDistance(distance)
      setAnimDuration(duration)
    }

    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // jsdom and SSR have no ResizeObserver; the shared scheduler still
    // measures once on the next frame and content stays static otherwise.
    return registerMarquee(container, check)
  }, [children, speed])

  return (
    <span
      ref={containerRef}
      title={title}
      className={cn(
        'block overflow-hidden whitespace-nowrap',
        needsMarquee && 'marquee-container',
        className
      )}
    >
      {/* Always render a measurement span */}
      <span
        data-measure
        aria-hidden={needsMarquee}
        className={cn(
          'whitespace-nowrap',
          needsMarquee ? 'pointer-events-none invisible absolute' : 'inline-block'
        )}
      >
        {children}
      </span>

      {/* Animated track (only when overflow detected) */}
      {needsMarquee && (
        <span
          className="marquee-track inline-flex"
          style={
            {
              '--marquee-duration': `${animDuration}s`,
              '--marquee-distance': `${scrollDistance}px`,
            } as React.CSSProperties
          }
        >
          <span className="shrink-0 pr-8">{children}</span>
          <span className="shrink-0 pr-8" aria-hidden="true">
            {children}
          </span>
        </span>
      )}
    </span>
  )
}
