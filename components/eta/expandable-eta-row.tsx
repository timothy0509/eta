import * as React from 'react'

import {
  EXPAND_FLIP_DURATION_MS as FLIP_DURATION_MS,
  EXPAND_FLIP_EASING as FLIP_EASING,
  cancelActiveFrameSession,
  collectFollowingElements,
  prefersReducedMotion,
  registerRowTransition,
  type FlipCleanup,
  type RailChange,
} from '@/components/eta/expand-flip'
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
  /**
   * Use the transform-based FLIP transition. Use "swap" when the header
   * content also changes height between expanded and collapsed states.
   */
  animateFlip?: boolean | 'swap'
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
  animateFlip = true,
}: Props) {
  const panelId = React.useId()
  const rowRef = React.useRef<HTMLDivElement>(null)
  const surfaceRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const innerRef = React.useRef<HTMLDivElement>(null)
  const prevExpandedRef = React.useRef(expanded)
  const cleanupRef = React.useRef<FlipCleanup | null>(null)
  const lastHeightRef = React.useRef<number | null>(null)
  const isSwapFlip = animateFlip === 'swap'

  React.useEffect(() => {
    return () => {
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  }, [])

  React.useEffect(() => {
    if (!isSwapFlip) return
    const surface = surfaceRef.current
    if (!surface || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (cleanupRef.current) return
      lastHeightRef.current = surface.getBoundingClientRect().height
    })
    observer.observe(surface)
    return () => observer.disconnect()
  }, [isSwapFlip])

  const handleToggle = () => {
    onToggle()
  }

  React.useLayoutEffect(() => {
    const previousExpanded = prevExpandedRef.current
    prevExpandedRef.current = expanded
    const row = rowRef.current
    const surface = surfaceRef.current
    const content = contentRef.current
    const panel = panelRef.current
    const inner = innerRef.current
    const restorePanelTransition = (target: HTMLElement) => {
      // Commit the inline grid reset while CSS transitions are still disabled,
      // then hand control back to the stylesheet fallback.
      target.getBoundingClientRect()
      target.style.transition = ''
    }
    if (!animateFlip) {
      if (row) {
        const frame = row.closest('[data-expand-frame]') as HTMLElement | null
        if (frame) cancelActiveFrameSession(frame)
      }
      cleanupRef.current?.()
      cleanupRef.current = null
      if (panel) restorePanelTransition(panel)
      if (inner) inner.style.transition = ''
      return
    }
    const isSwap = animateFlip === 'swap'
    if (previousExpanded === expanded) {
      if (isSwap && !cleanupRef.current && surface) {
        lastHeightRef.current = surface.getBoundingClientRect().height
      }
      return
    }
    if (!row || !surface || !content || !panel || !inner) return

    const frame = row.closest('[data-expand-frame]') as HTMLElement | null
    // A previous frame transition may still be holding forced row geometry.
    // Drop it synchronously before measuring or honoring reduced motion.
    if (frame) cancelActiveFrameSession(frame)
    cleanupRef.current?.()
    cleanupRef.current = null
    if (prefersReducedMotion() || typeof surface.animate !== 'function') {
      // Restore the CSS fallback after any JS-driven animation has been
      // cancelled or when this browser cannot run the WAAPI path.
      restorePanelTransition(panel)
      inner.style.transition = ''
      if (isSwap) lastHeightRef.current = surface.getBoundingClientRect().height
      return
    }

    const root =
      frame ?? (row.closest('[data-expand-root]') as HTMLElement | null) ?? row.parentElement ?? row
    const rails = Array.from(root.querySelectorAll<HTMLElement>('[data-expand-rail]'))
    const readRails = () =>
      rails.length === 0
        ? null
        : rails.map((element) => {
            const rect = element.getBoundingClientRect()
            return { top: rect.top, height: rect.height }
          })

    const isExpanding = expanded
    // Disable the fallback grid transition before the first layout read.
    // Reading the surface while the class-driven transition is still active
    // returns its start height, making the measured delta look like zero and
    // skipping the WAAPI flip entirely on the first toggle.
    panel.style.transition = 'none'
    inner.style.transition = 'none'
    const finalHeight = surface.getBoundingClientRect().height
    let expandedHeight = finalHeight
    let collapsedHeight = finalHeight
    let frameDelta = 0
    let railNew: ReturnType<typeof readRails> = null
    let railOld: ReturnType<typeof readRails> = null
    let startCut = 0
    let endCut = 0
    let followerShift = 0
    let followerEndShift = 0

    if (isSwap) {
      const previousHeight = lastHeightRef.current
      if (previousHeight === null) {
        restorePanelTransition(panel)
        inner.style.transition = ''
        return
      }
      let layoutHeight = finalHeight
      if (isExpanding) {
        if (previousHeight > layoutHeight + 0.5) {
          surface.style.minHeight = `${previousHeight}px`
          layoutHeight = surface.getBoundingClientRect().height
        }
      } else {
        // Hold the expanded panel while the new header content is measured.
        panel.style.gridTemplateRows = '1fr'
        layoutHeight = surface.getBoundingClientRect().height
        const neededHeight = Math.max(previousHeight, finalHeight)
        if (neededHeight > layoutHeight + 0.5) {
          surface.style.minHeight = `${neededHeight}px`
          layoutHeight = surface.getBoundingClientRect().height
        }
      }
      const start = Math.max(0, layoutHeight - previousHeight)
      const end = Math.max(0, layoutHeight - finalHeight)
      startCut = start
      endCut = end
      followerShift = -start
      followerEndShift = -end
    } else {
      // Measure both geometries directly so collapse triggered by opening
      // another row animates too, without relying on this row being clicked.
      // Frame deltas use the real container height change so a grid sibling
      // that already keeps the card tall does not clip the card needlessly.
      if (isExpanding) {
        expandedHeight = finalHeight
        const frameExpanded = frame ? frame.getBoundingClientRect().height : 0
        railNew = readRails()
        panel.style.gridTemplateRows = '0fr'
        collapsedHeight = surface.getBoundingClientRect().height
        railOld = readRails()
        if (frame) {
          frameDelta = Math.max(0, frameExpanded - frame.getBoundingClientRect().height)
        }
        panel.style.gridTemplateRows = '1fr'
      } else {
        collapsedHeight = finalHeight
        const frameCollapsed = frame ? frame.getBoundingClientRect().height : 0
        railNew = readRails()
        panel.style.gridTemplateRows = '1fr'
        expandedHeight = surface.getBoundingClientRect().height
        railOld = readRails()
        if (frame) {
          frameDelta = Math.max(0, frame.getBoundingClientRect().height - frameCollapsed)
        }
      }
      const delta = expandedHeight - collapsedHeight
      if (delta <= 0.5) {
        panel.style.gridTemplateRows = ''
        restorePanelTransition(panel)
        inner.style.transition = ''
        return
      }
      startCut = isExpanding ? delta : 0
      endCut = isExpanding ? 0 : delta
      followerShift = isExpanding ? -delta : 0
      followerEndShift = isExpanding ? 0 : -delta
    }

    const railChanges: RailChange[] = []
    if (railNew && railOld) {
      for (let i = 0; i < rails.length; i += 1) {
        const next = railNew[i]
        const prev = railOld[i]
        if (!next || !prev) continue
        if (next.height <= 0 && prev.height <= 0) continue
        const topDelta = next.top - prev.top
        const heightDelta = next.height - prev.height
        if (Math.abs(topDelta) <= 0.5 && Math.abs(heightDelta) <= 0.5) continue
        railChanges.push({ element: rails[i]!, topDelta, heightDelta })
      }
    }
    inner.style.opacity = '1'
    inner.style.transform = 'translateY(0)'
    const radius = getComputedStyle(surface).borderRadius || '24px'
    const startClip = `inset(0px 0px ${startCut}px 0px round ${radius})`
    const endClip = `inset(0px 0px ${endCut}px 0px round ${radius})`
    surface.style.clipPath = startClip
    surface.style.willChange = 'clip-path'

    const animations: Animation[] = []
    animations.push(
      surface.animate([{ clipPath: startClip }, { clipPath: endClip }], {
        duration: FLIP_DURATION_MS,
        easing: FLIP_EASING,
        fill: 'both',
      })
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
        { duration: FLIP_DURATION_MS, easing: FLIP_EASING, fill: 'both' }
      )
    )

    const viewportPad = 240
    const viewportBottom =
      typeof window !== 'undefined' ? window.innerHeight + viewportPad : Number.POSITIVE_INFINITY
    const followerElements: HTMLElement[] = []
    for (const follower of collectFollowingElements(row, root)) {
      const rect = follower.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      if (rect.bottom < -viewportPad || rect.top > viewportBottom) continue
      followerElements.push(follower)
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
      surface.style.clipPath = ''
      surface.style.willChange = ''
      surface.style.minHeight = ''
      // Keep the panel transition suppressed: clearing it in the same style
      // flush as gridTemplateRows would start a second CSS grid-row transition
      // on collapse after the WAAPI clip animation has already finished.
      panel.style.gridTemplateRows = ''
      inner.style.transition = ''
      inner.style.opacity = ''
      inner.style.transform = ''
      if (isSwap) lastHeightRef.current = finalHeight
      if (cleanupRef.current === cleanup) cleanupRef.current = null
    }
    cleanupRef.current = cleanup
    const rowWaits = animations.map((animation) => animation.finished)
    const frameOwned =
      Boolean(frame) &&
      registerRowTransition(
        frame,
        isExpanding ? frameDelta : 0,
        isExpanding ? 0 : frameDelta,
        cleanup,
        railChanges,
        followerElements,
        followerShift,
        followerEndShift,
        rowWaits,
        isExpanding
      )
    if (frameOwned) return

    for (const follower of followerElements) {
      animations.push(
        follower.animate(
          [
            { transform: `translateY(${followerShift}px)` },
            { transform: `translateY(${followerEndShift}px)` },
          ],
          { duration: FLIP_DURATION_MS, easing: FLIP_EASING, fill: 'both' }
        )
      )
    }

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
