'use client'

import * as React from 'react'

type ExpandedRowController = {
  isExpanded: (key: string) => boolean
  toggle: (key: string) => void
  subscribe: (listener: () => void) => () => void
}

const ExpandedRowContext = React.createContext<ExpandedRowController | null>(null)

/**
 * One-open-row controller held outside React state. Toggling a row notifies
 * only the row whose snapshot changed, so expanding an ETA card never
 * re-renders every sibling before its animation can start.
 */
export function ExpandedRowProvider({ children }: { children: React.ReactNode }) {
  const [controller] = React.useState<ExpandedRowController>(() => {
    let current: string | null = null
    const listeners = new Set<() => void>()
    return {
      isExpanded: (key) => current === key,
      toggle: (key) => {
        current = current === key ? null : key
        for (const listener of Array.from(listeners)) listener()
      },
      subscribe: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    }
  })
  return <ExpandedRowContext.Provider value={controller}>{children}</ExpandedRowContext.Provider>
}

function noopSubscribe(): () => void {
  return () => {}
}

export function useExpandedRow(key: string): [boolean, () => void, boolean] {
  const controller = React.useContext(ExpandedRowContext)
  const expanded = React.useSyncExternalStore(
    controller ? controller.subscribe : noopSubscribe,
    () => (controller ? controller.isExpanded(key) : false),
    () => false
  )
  const toggle = React.useCallback(() => {
    controller?.toggle(key)
  }, [controller, key])
  return [expanded, toggle, controller !== null]
}
