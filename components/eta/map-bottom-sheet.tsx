'use client'

import * as React from 'react'

import { useTranslations } from '@/lib/eta/i18n'
import type { UiLanguage } from '@/lib/eta/types'
import { cn } from '@/lib/utils'

export type SheetSnap = 'peek' | 'half' | 'full'

export type MapFitPadding = {
  top: number
  right: number
  bottom: number
  left: number
}

type MapBottomSheetProps = {
  lang: UiLanguage
  snap: SheetSnap
  onSnapChange: (snap: SheetSnap) => void
  renderMap: (padding: MapFitPadding) => React.ReactNode
  contentId?: string
  className?: string
  children: React.ReactNode
}

const SNAP_ORDER: SheetSnap[] = ['peek', 'half', 'full']
const HANDLE_PX = 24
const FLOATING_NAV_CLEARANCE_CSS = '5.5rem + env(safe-area-inset-bottom, 0px)'
const FLOATING_NAV_CLEARANCE_FALLBACK_PX = 88
const HALF_RATIO = 0.55
const MAP_EDGE_PADDING = 24
const FLICK_VELOCITY = 0.35
const DRAG_THRESHOLD_PX = 6
const VELOCITY_STALE_MS = 100

function snapHeight(snap: SheetSnap, containerHeight: number, navClearance: number): number {
  const peekHeight = HANDLE_PX + navClearance
  if (containerHeight <= 0) return peekHeight
  if (snap === 'peek') return Math.min(peekHeight, containerHeight)
  if (snap === 'half') {
    const visibleSheet = Math.round(Math.max(0, containerHeight - navClearance) * HALF_RATIO)
    return Math.max(
      Math.min(peekHeight, containerHeight),
      Math.min(containerHeight, navClearance + visibleSheet)
    )
  }
  return containerHeight
}

type DragState = {
  pointerId: number
  startY: number
  startHeight: number
  currentHeight: number
  maxHeight: number
  lastY: number
  lastTime: number
  velocity: number
  moved: boolean
}

/**
 * Mobile route layout: a full-bleed map with the route header and stop list
 * in a draggable bottom sheet. The sheet snaps to peek (handle only), half,
 * and full (covers the map). The map stays mounted underneath so switching
 * sheet positions never reloads tiles or loses camera state.
 */
export function MapBottomSheet({
  lang,
  snap,
  onSnapChange,
  renderMap,
  contentId,
  className,
  children,
}: MapBottomSheetProps) {
  const { t } = useTranslations(lang)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const sheetRef = React.useRef<HTMLDivElement>(null)
  const clearanceProbeRef = React.useRef<HTMLSpanElement>(null)
  const dragRef = React.useRef<DragState | null>(null)
  const suppressClickRef = React.useRef(false)
  const [containerHeight, setContainerHeight] = React.useState(0)
  const [navClearance, setNavClearance] = React.useState(FLOATING_NAV_CLEARANCE_FALLBACK_PX)
  // Drag writes the transform straight to the DOM. Keeping it out of React
  // state avoids a full sheet rerender on every pointermove.
  const dragOffsetRef = React.useRef<number | null>(null)
  const settleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const measure = () => {
      setContainerHeight(container.getBoundingClientRect().height)
      const probeHeight = clearanceProbeRef.current?.getBoundingClientRect().height ?? 0
      if (probeHeight > 0) setNavClearance(Math.round(probeHeight))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    if (clearanceProbeRef.current) observer.observe(clearanceProbeRef.current)
    return () => observer.disconnect()
  }, [])

  React.useEffect(() => {
    const timer = settleTimerRef
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  // A parent render mid-drag would reset the style prop; reapply the dragged
  // transform before paint so the sheet never jumps under the finger.
  React.useLayoutEffect(() => {
    const offset = dragOffsetRef.current
    if (offset !== null && sheetRef.current) {
      sheetRef.current.style.transform = `translate3d(0, ${offset}px, 0)`
    }
  })

  const peekHeight = HANDLE_PX + navClearance
  const settledHeight = snapHeight(snap, containerHeight, navClearance)
  const padding = React.useMemo<MapFitPadding>(() => {
    const bottom =
      containerHeight > 0
        ? Math.min(
            settledHeight + MAP_EDGE_PADDING,
            Math.max(MAP_EDGE_PADDING, containerHeight - 96)
          )
        : settledHeight + MAP_EDGE_PADDING
    return {
      top: MAP_EDGE_PADDING,
      right: MAP_EDGE_PADDING,
      bottom,
      left: MAP_EDGE_PADDING,
    }
  }, [containerHeight, settledHeight])

  const changeSnap = React.useCallback(
    (next: SheetSnap) => {
      if (next !== snap) onSnapChange(next)
    },
    [onSnapChange, snap]
  )

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    const sheet = sheetRef.current
    const container = containerRef.current
    if (!sheet || !container) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    suppressClickRef.current = false
    const containerRect = container.getBoundingClientRect()
    const sheetRect = sheet.getBoundingClientRect()
    const maxHeight = containerRect.height
    const currentHeight = Math.max(0, Math.min(maxHeight, containerRect.bottom - sheetRect.top))
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: currentHeight,
      currentHeight,
      maxHeight,
      lastY: event.clientY,
      lastTime: performance.now(),
      velocity: 0,
      moved: false,
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const delta = drag.startY - event.clientY
    if (!drag.moved && Math.abs(delta) < DRAG_THRESHOLD_PX) return
    const sheet = sheetRef.current
    if (!sheet) return
    if (!drag.moved) {
      drag.moved = true
      sheet.style.transition = 'none'
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
    }
    const now = performance.now()
    const elapsed = now - drag.lastTime
    if (elapsed > 0) {
      drag.velocity = (drag.lastY - event.clientY) / elapsed
      drag.lastY = event.clientY
      drag.lastTime = now
    }
    const minHeight = Math.min(peekHeight, drag.maxHeight)
    const next = Math.max(minHeight, Math.min(drag.maxHeight, drag.startHeight + delta))
    drag.currentHeight = next
    const offset = Math.max(0, drag.maxHeight - next)
    dragOffsetRef.current = offset
    sheet.style.transform = `translate3d(0, ${offset}px, 0)`
  }

  const finishDrag = (event: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (!drag.moved) return

    suppressClickRef.current = true
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 0)

    const heights = SNAP_ORDER.map((candidate) =>
      snapHeight(candidate, drag.maxHeight, navClearance)
    )
    let nearestIndex = 0
    for (let index = 1; index < heights.length; index += 1) {
      if (
        Math.abs(heights[index] - drag.currentHeight) <
        Math.abs(heights[nearestIndex] - drag.currentHeight)
      ) {
        nearestIndex = index
      }
    }
    const velocity =
      cancelled || performance.now() - drag.lastTime > VELOCITY_STALE_MS ? 0 : drag.velocity
    let targetIndex = nearestIndex
    if (velocity > FLICK_VELOCITY) {
      targetIndex = Math.min(SNAP_ORDER.length - 1, nearestIndex + 1)
    } else if (velocity < -FLICK_VELOCITY) {
      targetIndex = Math.max(0, nearestIndex - 1)
    }
    const targetSnap = SNAP_ORDER[targetIndex]
    const targetHeight = snapHeight(targetSnap, drag.maxHeight, navClearance)
    const targetOffset = Math.max(0, drag.maxHeight - targetHeight)
    dragOffsetRef.current = targetOffset
    const sheet = sheetRef.current
    if (sheet) {
      // Flush the dragged transform before restoring the transition so the
      // release animates from the finger's position to the target snap.
      void sheet.offsetHeight
      sheet.style.transition = ''
      sheet.style.transform = `translate3d(0, ${targetOffset}px, 0)`
    }
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null
      dragOffsetRef.current = null
    }, 340)
    if (targetSnap !== snap) onSnapChange(targetSnap)
  }

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    const next: SheetSnap = snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek'
    changeSnap(next)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = SNAP_ORDER.indexOf(snap)
    let nextIndex: number | null = null
    if (event.key === 'ArrowUp') {
      nextIndex = Math.min(SNAP_ORDER.length - 1, currentIndex + 1)
    } else if (event.key === 'ArrowDown') {
      nextIndex = Math.max(0, currentIndex - 1)
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = SNAP_ORDER.length - 1
    }
    if (nextIndex === null) return
    event.preventDefault()
    changeSnap(SNAP_ORDER[nextIndex])
  }

  const handleLabel =
    snap === 'peek'
      ? t('kmb.showRouteSheet')
      : snap === 'half'
        ? t('kmb.expandRouteSheet')
        : t('kmb.collapseRouteSheet')
  const settledOffset = containerHeight > 0 ? Math.max(0, containerHeight - settledHeight) : 0
  const sheetHeight = containerHeight > 0 ? `${containerHeight}px` : '100%'

  return (
    <div ref={containerRef} className={cn('bg-surface relative overflow-hidden', className)}>
      <span
        ref={clearanceProbeRef}
        aria-hidden
        className="pointer-events-none invisible absolute bottom-0 left-0 w-0"
        style={{ height: `calc(${FLOATING_NAV_CLEARANCE_CSS})` }}
      />
      <div
        className={cn(
          'absolute inset-0 transition-opacity duration-200 motion-reduce:transition-none',
          snap === 'full' && 'pointer-events-none opacity-0'
        )}
        aria-hidden={snap === 'full'}
        inert={snap === 'full' ? true : undefined}
      >
        {renderMap(padding)}
      </div>

      <div
        ref={sheetRef}
        className={cn(
          'bg-surface absolute inset-x-0 bottom-0 z-10 flex flex-col overflow-hidden rounded-t-3xl shadow-[0_-8px_28px_rgba(0,0,0,0.18)] will-change-transform',
          'transition-transform duration-300 ease-[var(--ui-ease-out)] motion-reduce:transition-none',
          snap === 'full' && 'rounded-t-none'
        )}
        style={
          {
            height: sheetHeight,
            transform: `translate3d(0, ${settledOffset}px, 0)`,
            '--sheet-hidden': `${settledOffset}px`,
          } as React.CSSProperties
        }
      >
        <button
          type="button"
          aria-label={handleLabel}
          title={handleLabel}
          aria-expanded={snap !== 'peek'}
          aria-controls={contentId}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
          onKeyDown={handleKeyDown}
          className="text-on-surface flex h-6 w-full shrink-0 cursor-grab touch-none items-center justify-center focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset active:cursor-grabbing"
        >
          <span aria-hidden className="bg-outline h-1 w-8 rounded-full" />
        </button>

        <div
          id={contentId}
          aria-hidden={snap === 'peek'}
          inert={snap === 'peek' ? true : undefined}
          className={cn(
            'flex min-h-0 flex-1 flex-col overflow-hidden',
            snap === 'peek' && 'pointer-events-none opacity-0'
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
