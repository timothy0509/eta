import * as React from 'react'

import { cn } from '@/lib/utils'

type Props = {
  expanded: boolean
  onToggle: () => void
  /**
   * Left-edge strip color or gradient. For KMB entries this is the operator
   * color from `getOperatorColor`, not the route badge color. Joint routes
   * pass a two-operator gradient.
   */
  color?: string
  className?: string
  flush?: boolean
  /** Tighter header and panel padding for compact route-mode lists. */
  dense?: boolean
  children: React.ReactNode
  panel: React.ReactNode
  toggleLabel: string
  /** Use the transform-based FLIP transition (header layout must stay fixed). */
  animateFlip?: boolean
}

const FLIP_DURATION_MS = 260
const FLIP_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

type FlipCleanup = () => void
type PendingToggle = { fromHeight: number; fromExpanded: boolean }

function cubicBezierEase(t: number, x1: number, y1: number, x2: number, y2: number): number {
  const sample = (u: number) => {
    const inv = 1 - u
    const x = 3 * inv * inv * u * x1 + 3 * inv * u * u * x2 + u * u * u
    const y = 3 * inv * inv * u * y1 + 3 * inv * u * u * y2 + u * u * u
    return { x, y }
  }
  let low = 0
  let high = 1
  for (let i = 0; i < 12; i += 1) {
    const mid = (low + high) / 2
    const { x } = sample(mid)
    if (x < t) low = mid
    else high = mid
  }
  return sample((low + high) / 2).y
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function collectFollowingElements(row: HTMLElement, root: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = []
  let node: HTMLElement | null = row
  while (node && node !== root) {
    let sibling = node.nextElementSibling
    while (sibling) {
      if (sibling instanceof HTMLElement) out.push(sibling)
      sibling = sibling.nextElementSibling
    }
    node = node.parentElement
  }
  return out
}

export function ExpandableEtaRow({
  expanded,
  onToggle,
  color,
  className,
  flush,
  dense,
  children,
  panel,
  toggleLabel,
  animateFlip = false,
}: Props) {
  const panelId = React.useId()
  const rowRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const innerRef = React.useRef<HTMLDivElement>(null)
  const pendingRef = React.useRef<PendingToggle | null>(null)
  const cleanupRef = React.useRef<FlipCleanup | null>(null)

  React.useEffect(() => {
    return () => {
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  }, [])

  const handleToggle = () => {
    if (animateFlip && rowRef.current) {
      const fromHeight = rowRef.current.getBoundingClientRect().height
      pendingRef.current = { fromHeight, fromExpanded: expanded }
    }
    onToggle()
  }

  React.useLayoutEffect(() => {
    if (!animateFlip) return
    const pending = pendingRef.current
    pendingRef.current = null
    if (!pending || pending.fromExpanded === expanded) return
    const row = rowRef.current
    const content = contentRef.current
    const panel = panelRef.current
    const inner = innerRef.current
    if (!row || !content || !panel || !inner) return
    if (prefersReducedMotion()) return

    // Drop any running flip before measuring the new layout.
    cleanupRef.current?.()
    cleanupRef.current = null

    const isExpanding = expanded
    const finalHeight = row.getBoundingClientRect().height

    panel.style.transition = 'none'
    inner.style.transition = 'none'
    // Force the expanded panel geometry so both directions animate between
    // the full expanded height and the collapsed header height.
    panel.style.gridTemplateRows = '1fr'
    inner.style.opacity = '1'
    inner.style.transform = 'translateY(0)'
    const expandedHeight = isExpanding ? finalHeight : row.getBoundingClientRect().height
    const collapsedHeight = isExpanding ? pending.fromHeight : finalHeight
    const delta = expandedHeight - collapsedHeight
    if (delta <= 0.5) {
      panel.style.transition = ''
      panel.style.gridTemplateRows = ''
      inner.style.transition = ''
      inner.style.opacity = ''
      inner.style.transform = ''
      return
    }

    const startScale = isExpanding ? collapsedHeight / expandedHeight : 1
    const endScale = isExpanding ? 1 : collapsedHeight / expandedHeight
    const followerShift = isExpanding ? -delta : 0
    const followerEndShift = isExpanding ? 0 : -delta

    row.style.transformOrigin = 'top'
    content.style.transformOrigin = 'top'
    row.style.willChange = 'transform'
    content.style.willChange = 'transform'

    const animations: Animation[] = []
    // Sample the two inverse scales together so rowScale * contentScale stays
    // 1 through the whole curve; interpolating each independently would make
    // the panel swell mid-animation.
    const steps = 24
    const rowFrames: Keyframe[] = []
    const contentFrames: Keyframe[] = []
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps
      const eased = cubicBezierEase(t, 0.2, 0.8, 0.2, 1)
      const scale = startScale * (endScale / startScale) ** eased
      rowFrames.push({ offset: t, transform: `scaleY(${scale})` })
      contentFrames.push({ offset: t, transform: `scaleY(${1 / scale})` })
    }
    animations.push(row.animate(rowFrames, { duration: FLIP_DURATION_MS, easing: 'linear' }))
    animations.push(
      content.animate(contentFrames, { duration: FLIP_DURATION_MS, easing: 'linear' })
    )

    // Panel content fade/slide (compositor properties only).
    animations.push(
      inner.animate(
        isExpanding
          ? [
              { opacity: 0, transform: 'translateY(-6px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ]
          : [
              { opacity: 1, transform: 'translateY(0)' },
              { opacity: 0, transform: 'translateY(-6px)' },
            ],
        { duration: FLIP_DURATION_MS, easing: FLIP_EASING }
      )
    )

    const root =
      (row.closest('[data-expand-root]') as HTMLElement | null) ?? row.parentElement ?? row
    const viewportPad = 240
    const viewportBottom =
      typeof window !== 'undefined' ? window.innerHeight + viewportPad : Number.POSITIVE_INFINITY
    const followers = collectFollowingElements(row, root)
    for (const follower of followers) {
      const rect = follower.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      if (rect.bottom < -viewportPad || rect.top > viewportBottom) continue
      animations.push(
        follower.animate(
          [
            { transform: `translateY(${followerShift}px)` },
            { transform: `translateY(${followerEndShift}px)` },
          ],
          { duration: FLIP_DURATION_MS, easing: FLIP_EASING }
        )
      )
    }

    let cleaned = false
    const cleanup: FlipCleanup = () => {
      if (cleaned) return
      cleaned = true
      for (const animation of animations) {
        try {
          animation.cancel()
        } catch {
          // Best effort.
        }
      }
      row.style.transformOrigin = ''
      row.style.willChange = ''
      content.style.transformOrigin = ''
      content.style.willChange = ''
      panel.style.transition = ''
      panel.style.gridTemplateRows = ''
      inner.style.transition = ''
      inner.style.opacity = ''
      inner.style.transform = ''
      if (cleanupRef.current === cleanup) cleanupRef.current = null
    }
    cleanupRef.current = cleanup
    const last = animations[animations.length - 1]
    if (last) {
      last.finished
        .then(() => {
          if (cleanupRef.current === cleanup) cleanup()
        })
        .catch(() => {})
    } else {
      cleanup()
    }
  }, [animateFlip, expanded])

  return (
    <div
      ref={rowRef}
      className={cn(
        'bg-surface-container hover:bg-surface-container-high focus-within:ring-primary/30 relative overflow-hidden rounded-2xl border border-[var(--outline-variant)]/10 shadow-sm focus-within:ring-2 focus-within:outline-none hover:shadow',
        className
      )}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        aria-label={toggleLabel}
        onClick={handleToggle}
        className="absolute inset-0 z-0 cursor-pointer"
      />

      <div ref={contentRef} className="pointer-events-none relative z-10 origin-top">
        {color ? (
          <span
            className="pointer-events-none absolute inset-y-2.5 left-0 z-10 w-1 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
            style={{ background: color }}
            aria-hidden
          />
        ) : null}

        <div
          className={cn(
            'pointer-events-none relative z-10',
            flush ? 'p-0' : dense ? 'py-2 pr-2.5 pl-3.5 sm:py-3 sm:pr-3 sm:pl-4' : 'py-3 pr-3 pl-4'
          )}
        >
          {children}
        </div>

        <div
          ref={panelRef}
          id={panelId}
          className={cn(
            'ui-expand-panel grid motion-reduce:transition-none',
            animateFlip ? 'ui-expand-flip' : '',
            expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          )}
          aria-hidden={!expanded}
          inert={!expanded}
        >
          <div className="min-h-0 overflow-hidden">
            <div
              ref={innerRef}
              className={cn(
                'ui-expand-inner pointer-events-none relative z-10',
                dense ? 'pr-2.5 pb-2 pl-3.5 sm:pr-3 sm:pb-3 sm:pl-4' : 'pr-3 pb-3 pl-4',
                expanded ? 'translate-y-0' : '-translate-y-1.5'
              )}
            >
              {panel}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
