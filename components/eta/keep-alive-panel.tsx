'use client'

import * as React from 'react'

const NavTabActiveContext = React.createContext(true)

/** Whether the nearest KeepAlivePanel is the visible nav tab. */
export function useNavTabActive(): boolean {
  return React.useContext(NavTabActiveContext)
}

/**
 * Keeps a visited nav panel mounted and hides it when another tab is active.
 * A panel mounts lazily on its first activation so hidden tabs never fetch or
 * compute until opened. Descendants read the active flag through context to
 * pause polling and watchers while their tab is hidden.
 */
export function KeepAlivePanel({
  panelKey,
  active,
  children,
}: {
  panelKey: string
  active: boolean
  children: React.ReactNode
}) {
  const [mounted, setMounted] = React.useState(active)
  if (active && !mounted) setMounted(true)
  if (!mounted && !active) return null

  return (
    <NavTabActiveContext.Provider value={active}>
      <div hidden={!active} data-nav-panel={panelKey}>
        {children}
      </div>
    </NavTabActiveContext.Provider>
  )
}

/**
 * Remembers the window scroll offset per nav tab and restores it when that
 * tab becomes visible again. Tracking follows the active key so collapsing
 * the previous panel never records the browser's clamped offset over the
 * tab's real position.
 */
export function useNavTabScrollMemory(activeKey: string): void {
  const positionsRef = React.useRef<Record<string, number>>({})
  const activeKeyRef = React.useRef(activeKey)
  const previousKeyRef = React.useRef(activeKey)

  React.useEffect(() => {
    const record = () => {
      positionsRef.current[activeKeyRef.current] = window.scrollY
    }
    record()
    window.addEventListener('scroll', record, { passive: true })
    return () => window.removeEventListener('scroll', record)
  }, [])

  React.useLayoutEffect(() => {
    if (previousKeyRef.current === activeKey) return
    previousKeyRef.current = activeKey
    activeKeyRef.current = activeKey
    const top = positionsRef.current[activeKey] ?? 0
    try {
      window.scrollTo({ top, left: 0, behavior: 'instant' })
    } catch {
      // jsdom and locked-down embeds have no scrollTo; tab switching still works.
    }
  }, [activeKey])
}
