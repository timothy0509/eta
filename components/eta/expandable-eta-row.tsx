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
  const surfaceRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const innerRef = React.useRef<HTMLDivElement>(null)
  const prevExpandedRef = React.useRef(expanded)
  const cleanupRef = React.useRef<FlipCleanup | null>(null)

  React.useEffect(() => {
    return () => {
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  }, [])

  const handleToggle = () => {
    onToggle()
  }

  React.useLayoutEffect(() => {
    const previousExpanded = prevExpandedRef.current
    prevExpandedRef.current = expanded
    if (!animateFlip) return
    if (previousExpanded === expanded) return
    const row = rowRef.current
    const surface = surfaceRef.current
    const content = contentRef.current
    const panel = panelRef.current
    const inner = innerRef.current
    if (!row || !surface || !content || !panel || !inner) return
    if (prefersReducedMotion()) return

    // Drop any running flip before measuring the new layout.
    cleanupRef.current?.()
    cleanupRef.current = null

    const isExpanding = expanded
    const finalHeight = surface.getBoundingClientRect().height

    panel.style.transition = 'none'
    inner.style.transition = 'none'
    // Measure both geometries directly so collapse triggered by opening
    // another row animates too, without relying on this row being clicked.
    let expandedHeight: number
    let collapsedHeight: number
    if (isExpanding) {
      expandedHeight = finalHeight
      panel.style.gridTemplateRows = '0fr'
      collapsedHeight = surface.getBoundingClientRect().height
      panel.style.gridTemplateRows = '1fr'
    } else {
      collapsedHeight = finalHeight
      panel.style.gridTemplateRows = '1fr'
      expandedHeight = surface.getBoundingClientRect().height
    }
    inner.style.opacity = '1'
    inner.style.transform = 'translateY(0)'
    const delta = expandedHeight - collapsedHeight
    if (delta <= 0.5) {
      panel.style.transition = ''
      panel.style.gridTemplateRows = ''
      inner.style.transition = ''
      inner.style.opacity = ''
      inner.style.transform = ''
      return
    }
    const contentExpandedHeight = content.getBoundingClientRect().height

    // Freeze the row at its final layout height so following cards only move
    // via transforms while the surface itself clips from the bottom.
    row.style.height = `${expandedHeight}px`
    surface.style.position = 'absolute'
    surface.style.left = '0'
    surface.style.right = '0'
    surface.style.top = '0'
    content.style.height = `${contentExpandedHeight}px`
    const startSurfaceHeight = isExpanding ? collapsedHeight : expandedHeight
    const endSurfaceHeight = isExpanding ? expandedHeight : collapsedHeight
    surface.style.height = `${startSurfaceHeight}px`

    const animations: Animation[] = []
    animations.push(
      surface.animate(
        [{ height: `${startSurfaceHeight}px` }, { height: `${endSurfaceHeight}px` }],
        { duration: FLIP_DURATION_MS, easing: FLIP_EASING }
      )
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
    const followerShift = isExpanding ? -delta : 0
    const followerEndShift = isExpanding ? 0 : -delta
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
          { duration: FLIP_DURATION_MS, easing: FLIP_EASING, composite: 'add' }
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
      row.style.height = ''
      surface.style.position = ''
      surface.style.left = ''
      surface.style.right = ''
      surface.style.top = ''
      surface.style.height = ''
      content.style.height = ''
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
    <div ref={rowRef} className={cn('relative rounded-2xl', className)}>
      <div
        ref={surfaceRef}
        className={cn(
          'group bg-surface-container pointer-events-none relative overflow-hidden rounded-2xl border border-[var(--outline-variant)]/10 shadow-sm',
          'hover:bg-surface-container-high focus-within:ring-primary/30 focus-within:ring-2 focus-within:outline-none hover:shadow'
        )}
      >
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={toggleLabel}
          onClick={handleToggle}
          className="pointer-events-auto absolute inset-0 z-0 cursor-pointer"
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
              flush
                ? 'p-0'
                : dense
                  ? 'py-2 pr-2.5 pl-3.5 sm:py-3 sm:pr-3 sm:pl-4'
                  : 'py-3 pr-3 pl-4'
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
    </div>
  )
}
