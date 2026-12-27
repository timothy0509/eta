'use client'

import * as React from 'react'

/**
 * Sliding pill shared by the transport switcher, section navs and route info
 * tabs. Measures the active button relative to its container and moves a
 * single absolute indicator with the shared spring transition.
 */
export function useSlidingIndicator<T extends HTMLElement>(activeId: string, extraKey: string) {
  const containerRef = React.useRef<T | null>(null)
  const buttonRefs = React.useRef(new Map<string, HTMLButtonElement>())
  const [indicator, setIndicator] = React.useState({ x: 0, y: 0, w: 0, h: 0, ready: false })

  const measure = React.useCallback(() => {
    const container = containerRef.current
    const activeButton = buttonRefs.current.get(activeId)
    if (!container || !activeButton) return
    const containerRect = container.getBoundingClientRect()
    const rect = activeButton.getBoundingClientRect()
    // Hidden controls measure at zero size. Stay unready until visible so the
    // pill never flashes at 0.
    if (rect.width === 0 && rect.height === 0) return
    setIndicator({
      x: rect.left - containerRect.left,
      y: rect.top - containerRect.top,
      w: rect.width,
      h: rect.height,
      ready: true,
    })
  }, [activeId])

  React.useLayoutEffect(() => {
    measure()
  }, [measure, extraKey])

  React.useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measure())
    observer.observe(container)
    for (const button of buttonRefs.current.values()) observer.observe(button)
    return () => observer.disconnect()
  }, [measure])

  return { containerRef, buttonRefs, indicator }
}
