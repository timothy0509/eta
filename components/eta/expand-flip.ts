'use client'

import * as React from 'react'

export const EXPAND_FLIP_DURATION_MS = 260
export const EXPAND_FLIP_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

export type FlipCleanup = () => void

export type RailChange = {
  element: HTMLElement
  topDelta: number
  heightDelta: number
}

type RailTotals = {
  expandTop: number
  collapseTop: number
  expandHeight: number
  collapseHeight: number
}

type FollowerTotals = {
  start: number
  end: number
}

type FrameBatch = {
  frame: HTMLElement
  expandTotal: number
  collapseTotal: number
  cleanups: FlipCleanup[]
  rails: Map<HTMLElement, RailTotals>
  followers: Map<HTMLElement, FollowerTotals>
  waits: Promise<unknown>[]
}

type ActiveFrameSession = {
  frame: HTMLElement
  frameBg: HTMLElement | null
  animations: Animation[]
  waits: Promise<unknown>[]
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
  if (session.frameBg) {
    session.frameBg.style.transform = ''
    session.frameBg.style.transformOrigin = ''
    session.frameBg.style.willChange = ''
  }
  for (const cleanup of session.cleanups) cleanup()
}

export function cancelActiveFrameSession(frame: HTMLElement): void {
  const state = frameStates.get(frame)
  if (state?.active) cleanupFrameSession(state, state.active)
}

function finalizeFrameBatch(frame: HTMLElement): void {
  const state = frameStates.get(frame)
  if (!state) return
  const batch = state.pending
  if (!batch || batch.frame !== frame) return
  state.pending = null
  const { expandTotal, collapseTotal, cleanups, rails, followers, waits } = batch
  if (cleanups.length === 0) return
  if (!frame.isConnected) {
    for (const cleanup of cleanups) cleanup()
    return
  }

  const frameBg = frame.querySelector<HTMLElement>('[data-expand-frame-bg]')
  const session: ActiveFrameSession = { frame, frameBg, animations: [], waits, cleanups }
  state.active = session
  try {
    if (frameBg && (expandTotal > 0.5 || collapseTotal > 0.5)) {
      const height = frameBg.getBoundingClientRect().height
      if (height > 0) {
        const startScale = Math.max(0, (height - expandTotal) / height)
        const endScale = Math.max(0, (height - collapseTotal) / height)
        frameBg.style.transformOrigin = 'top'
        frameBg.style.willChange = 'transform'
        session.animations.push(
          frameBg.animate(
            [{ transform: `scaleY(${startScale})` }, { transform: `scaleY(${endScale})` }],
            {
              duration: EXPAND_FLIP_DURATION_MS,
              easing: EXPAND_FLIP_EASING,
              fill: 'both',
            }
          )
        )
      }
    }

    for (const [follower, totals] of followers) {
      if (!follower.isConnected) continue
      if (Math.abs(totals.start) <= 0.5 && Math.abs(totals.end) <= 0.5) continue
      session.animations.push(
        follower.animate(
          [
            { transform: `translateY(${totals.start}px)` },
            { transform: `translateY(${totals.end}px)` },
          ],
          { duration: EXPAND_FLIP_DURATION_MS, easing: EXPAND_FLIP_EASING, fill: 'both' }
        )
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
          { duration: EXPAND_FLIP_DURATION_MS, easing: EXPAND_FLIP_EASING, fill: 'both' }
        )
      )
    }
  } catch {
    cleanupFrameSession(state, session)
    return
  }
  const pending: Promise<unknown>[] = [
    ...session.animations.map((animation) => animation.finished.catch(() => {})),
    ...session.waits.map((wait) => wait.catch(() => {})),
  ]
  if (pending.length === 0) {
    cleanupFrameSession(state, session)
    return
  }
  Promise.all(pending)
    .then(() => {
      cleanupFrameSession(state, session)
    })
    .catch(() => {})
}

export function registerRowTransition(
  frame: HTMLElement | null,
  frameExpand: number,
  frameCollapse: number,
  cleanup: FlipCleanup,
  railChanges: RailChange[],
  followers: HTMLElement[],
  followerStartShift: number,
  followerEndShift: number,
  rowWaits: Promise<unknown>[],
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
      followers: new Map(),
      waits: [],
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
  batch.waits.push(...rowWaits)
  for (const follower of followers) {
    let totals = batch.followers.get(follower)
    if (!totals) {
      totals = { start: 0, end: 0 }
      batch.followers.set(follower, totals)
    }
    totals.start += followerStartShift
    totals.end += followerEndShift
  }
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

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function collectFollowingElements(
  element: HTMLElement,
  root: HTMLElement | null
): HTMLElement[] {
  const out: HTMLElement[] = []
  let node: HTMLElement | null = element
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

function isVisible(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

/**
 * Reusable transform/clip-path accordion for simple surfaces whose header
 * stays in place while the panel opens. It avoids animating grid rows, so the
 * browser does not lay out the panel's contents on every animation frame.
 */
export function useFlipExpandPanel<T extends HTMLElement = HTMLElement>(open: boolean) {
  const surfaceRef = React.useRef<T | null>(null)
  const panelRef = React.useRef<HTMLDivElement | null>(null)
  const innerRef = React.useRef<HTMLDivElement | null>(null)
  const cleanupRef = React.useRef<FlipCleanup | null>(null)
  const prevOpenRef = React.useRef(open)

  React.useEffect(() => {
    return () => {
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  }, [])

  React.useLayoutEffect(() => {
    const previous = prevOpenRef.current
    prevOpenRef.current = open
    if (previous === open) return

    const surface = surfaceRef.current
    const panel = panelRef.current
    const inner = innerRef.current
    if (!surface || !panel || !inner) return

    const frame = surface.closest('[data-expand-frame]') as HTMLElement | null
    cleanupRef.current?.()
    cleanupRef.current = null
    if (frame) cancelActiveFrameSession(frame)

    if (typeof surface.animate !== 'function' || prefersReducedMotion()) {
      // Restore the CSS fallback after any JS-driven animation has been
      // cancelled or when this browser cannot run the WAAPI path.
      panel.style.transition = ''
      inner.style.transition = ''
      return
    }

    const isExpanding = open
    panel.style.transition = 'none'
    inner.style.transition = 'none'

    const finalHeight = surface.getBoundingClientRect().height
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
    const delta = expandedHeight - collapsedHeight
    if (delta <= 0.5) {
      panel.style.gridTemplateRows = ''
      // Commit the inline grid reset while CSS transitions are still disabled,
      // then hand control back to the stylesheet fallback.
      panel.getBoundingClientRect()
      panel.style.transition = ''
      inner.style.transition = ''
      return
    }

    inner.style.opacity = '1'
    inner.style.translate = '0px 0px'
    inner.style.transform = 'translateY(0)'

    const radius = getComputedStyle(surface).borderRadius || '16px'
    const startCut = isExpanding ? delta : 0
    const endCut = isExpanding ? 0 : delta
    const startClip = `inset(0px 0px ${startCut}px 0px round ${radius})`
    const endClip = `inset(0px 0px ${endCut}px 0px round ${radius})`
    surface.style.clipPath = startClip
    surface.style.willChange = 'clip-path'

    const animations: Animation[] = []
    animations.push(
      surface.animate([{ clipPath: startClip }, { clipPath: endClip }], {
        duration: EXPAND_FLIP_DURATION_MS,
        easing: EXPAND_FLIP_EASING,
        fill: 'both',
      })
    )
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
        { duration: EXPAND_FLIP_DURATION_MS, easing: EXPAND_FLIP_EASING, fill: 'both' }
      )
    )

    const root =
      frame ??
      (surface.closest('[data-expand-root]') as HTMLElement | null) ??
      surface.parentElement
    const followers = collectFollowingElements(surface, root).filter(isVisible)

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
      // Keep the panel transition suppressed: clearing it together with
      // gridTemplateRows would start a second CSS grid-row transition on
      // collapse after the WAAPI clip animation has already finished.
      panel.style.gridTemplateRows = ''
      inner.style.transition = ''
      inner.style.opacity = ''
      inner.style.translate = ''
      inner.style.transform = ''
      if (cleanupRef.current === cleanup) cleanupRef.current = null
    }
    cleanupRef.current = cleanup
    const rowWaits = animations.map((animation) => animation.finished)
    const followerShift = isExpanding ? -delta : 0
    const followerEndShift = isExpanding ? 0 : -delta
    if (
      frame &&
      registerRowTransition(
        frame,
        0,
        0,
        cleanup,
        [],
        followers,
        followerShift,
        followerEndShift,
        rowWaits,
        isExpanding
      )
    ) {
      return
    }

    for (const follower of followers) {
      animations.push(
        follower.animate(
          [
            { transform: `translateY(${followerShift}px)` },
            { transform: `translateY(${followerEndShift}px)` },
          ],
          { duration: EXPAND_FLIP_DURATION_MS, easing: EXPAND_FLIP_EASING, fill: 'both' }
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
  }, [open])

  return { surfaceRef, panelRef, innerRef }
}
