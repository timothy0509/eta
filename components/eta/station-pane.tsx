'use client'

import * as React from 'react'

type StationPaneProps = {
  /** Fully controlled search combobox (MTR or LRT). */
  search: React.ReactNode
}

/**
 * Shared shell for the MTR and LRT stop panes. Saving station views was
 * removed with the Views feature; station selection still drives the result
 * pane through the schedule hooks in each pane.
 */
export function StationPane({ search }: StationPaneProps) {
  return <div className="space-y-4">{search}</div>
}
