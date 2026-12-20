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

type RailTotals = {
  expandTop: number
  collapseTop: number
  expandHeight: number
  collapseHeight: number
}

type RailChange = {
  element: HTMLElement
  topDelta: number
  heightDelta: number
}

type FrameBatch = {
  frame: HTMLElement
  expandTotal: number
  collapseTotal: number
  cleanups: FlipCleanup[]
  rails: Map<HTMLElement, RailTotals>
}

type ActiveFrameSession = {
  frame: HTMLElement
  animations: Animation[]
  cleanups: FlipCleanup[]
}

type FrameState = {
  active: ActiveFrameSession | null
  pending: FrameBatch | null
}

const frameStates = new WeakMap<HTMLElement, FrameState>()

function getFrameState(frame: HTMLElement): FrameState {
  let state = frameStates.get(frame)
  if (!state) {
    state = { active: null, pending: null }
    frameStates.set(frame, state)
  }
  return state
}

function cleanupFrameSession(state: FrameState, session: ActiveFrameSession): void {
  if (state.active !== session) return
  state.active = null
  for (const animation of session.animations) {
    try {
      animation.cancel()
    } catch {
      // Best effort.
    }
  }
  session.frame.style.clipPath = ''
  session.frame.style.willChange = ''
  for (const cleanup of session.cleanups) cleanup()
}

function cancelActiveFrameSession(frame: HTMLElement): void {
  const state = frameStates.get(frame)
  if (state?.active) cleanupFrameSession(state, state.active)
}

function finalizeFrameBatch(frame: HTMLElement): void {
  const state = frameStates.get(frame)
  if (!state) return
  const batch = state.pending
  if (!batch || batch.frame !== frame) return
  state.pending = null
  const { expandTotal, collapseTotal, cleanups, rails } = batch
  if (cleanups.length === 0) return
  if (!frame.isConnected) {
    for (const cleanup of cleanups) cleanup()
    return
  }

  const session: ActiveFrameSession = { frame, animations: [], cleanups }
  state.active = session
  try {
    if (expandTotal > 0.5 || collapseTotal > 0.5) {
      const radius = getComputedStyle(frame).borderRadius || '24px'
      const startCut = Math.max(0, expandTotal)
      const endCut = Math.max(0, collapseTotal)
      const startClip = `inset(0px 0px ${startCut}px 0px round ${radius})`
      const endClip = `inset(0px 0px ${endCut}px 0px round ${radius})`
      frame.style.clipPath = startClip
      frame.style.willChange = 'clip-path'
      session.animations.push(
        frame.animate([{ clipPath: startClip }, { clipPath: endClip }], {
          duration: FLIP_DURATION_MS,
          easing: FLIP_EASING,
          fill: 'both',
        })
      )
    }

    for (const [rail, totals] of rails) {
      if (!rail.isConnected) continue
      const topStart = -totals.expandTop
      const topEnd = totals.collapseTop
      const cutStart = Math.max(0, totals.expandHeight)
      const cutEnd = Math.max(0, -totals.collapseHeight)
      if (
        Math.abs(topStart) <= 0.5 &&
        Math.abs(topEnd) <= 0.5 &&
        cutStart <= 0.5 &&
        cutEnd <= 0.5
      ) {
        continue
      }
      const radius = getComputedStyle(rail).borderRadius || '16px'
      const startClip = `inset(0px 0px ${cutStart}px 0px round ${radius})`
      const endClip = `inset(0px 0px ${cutEnd}px 0px round ${radius})`
      session.animations.push(
        rail.animate(
          [
            { transform: `translateY(${topStart}px)`, clipPath: startClip },
            { transform: `translateY(${topEnd}px)`, clipPath: endClip },
          ],
          { duration: FLIP_DURATION_MS, easing: FLIP_EASING, fill: 'both' }
        )
      )
    }
  } catch {
    cleanupFrameSession(state, session)
    return
  }
  if (session.animations.length === 0) {
    cleanupFrameSession(state, session)
    return
  }
  Promise.all(session.animations.map((animation) => animation.finished))
    .then(() => {
      cleanupFrameSession(state, session)
    })
    .catch(() => {})
}

function registerRowTransition(
  frame: HTMLElement | null,
  frameExpand: number,
  frameCollapse: number,
  cleanup: FlipCleanup,
  railChanges: RailChange[],
  isExpanding: boolean
): boolean {
  if (!frame || !frame.isConnected) return false
  const state = getFrameState(frame)
  if (!state.pending) {
    const batch: FrameBatch = {
      frame,
      expandTotal: 0,
      collapseTotal: 0,
      cleanups: [],
      rails: new Map(),
    }
    state.pending = batch
    queueMicrotask(() => {
      finalizeFrameBatch(frame)
    })
  }
  const batch = state.pending
  if (!batch) return false
  batch.expandTotal += frameExpand
  batch.collapseTotal += frameCollapse
  batch.cleanups.push(cleanup)
  for (const change of railChanges) {
    let totals = batch.rails.get(change.element)
    if (!totals) {
      totals = { expandTop: 0, collapseTop: 0, expandHeight: 0, collapseHeight: 0 }
      batch.rails.set(change.element, totals)
    }
    if (isExpanding) {
      totals.expandTop += change.topDelta
      totals.expandHeight += change.heightDelta
    } else {
      totals.collapseTop += change.topDelta
      totals.collapseHeight += change.heightDelta
    }
  }
  return true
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

    const frame = row.closest('[data-expand-frame]') as HTMLElement | null
    // A previous frame transition may still be holding forced row geometry.
    // Drop it synchronously before measuring or honoring reduced motion.
    if (frame) cancelActiveFrameSession(frame)
    cleanupRef.current?.()
    cleanupRef.current = null
    if (prefersReducedMotion()) return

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
    const finalHeight = surface.getBoundingClientRect().height

    panel.style.transition = 'none'
    inner.style.transition = 'none'
    // Measure both geometries directly so collapse triggered by opening
    // another row animates too, without relying on this row being clicked.
    // Frame deltas use the real container height change so a grid sibling
    // that already keeps the card tall does not clip the card needlessly.
    let expandedHeight: number
    let collapsedHeight: number
    let frameDelta = 0
    let railNew: ReturnType<typeof readRails> = null
    let railOld: ReturnType<typeof readRails> = null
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
    const delta = expandedHeight - collapsedHeight
    if (delta <= 0.5) {
      panel.style.transition = ''
      panel.style.gridTemplateRows = ''
      inner.style.transition = ''
      inner.style.opacity = ''
      inner.style.transform = ''
      return
    }
    const radius = getComputedStyle(surface).borderRadius || '24px'
    const startCut = isExpanding ? delta : 0
    const endCut = isExpanding ? 0 : delta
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
          {
            duration: FLIP_DURATION_MS,
            easing: FLIP_EASING,
            composite: 'add',
            fill: 'both',
          }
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
      surface.style.clipPath = ''
      surface.style.willChange = ''
      panel.style.transition = ''
      panel.style.gridTemplateRows = ''
      inner.style.transition = ''
      inner.style.opacity = ''
      inner.style.transform = ''
      if (cleanupRef.current === cleanup) cleanupRef.current = null
    }
    cleanupRef.current = cleanup
    const frameOwned =
      (frameDelta > 0.5 || railChanges.length > 0) &&
      registerRowTransition(
        frame,
        isExpanding ? frameDelta : 0,
        isExpanding ? 0 : frameDelta,
        cleanup,
        railChanges,
        isExpanding
      )
    if (frameOwned) return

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
