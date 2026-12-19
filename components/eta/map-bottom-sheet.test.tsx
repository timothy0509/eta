'use client'

import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { MapBottomSheet, type SheetSnap } from '@/components/eta/map-bottom-sheet'
import { fireEvent, render, screen } from '@/lib/test-utils'

function Harness({
  initial = 'half',
  onSnapChange,
}: {
  initial?: SheetSnap
  onSnapChange?: (snap: SheetSnap) => void
}) {
  const [snap, setSnap] = React.useState<SheetSnap>(initial)
  return (
    <MapBottomSheet
      lang="en"
      snap={snap}
      onSnapChange={(next) => {
        setSnap(next)
        onSnapChange?.(next)
      }}
      contentId="route-sheet-content"
      renderMap={() => <div data-testid="map">Map</div>}
    >
      <div data-testid="sheet-content">Stops</div>
    </MapBottomSheet>
  )
}

describe('MapBottomSheet', () => {
  it('cycles peek, half, and full from the handle', () => {
    const onSnapChange = vi.fn()
    render(<Harness initial="half" onSnapChange={onSnapChange} />)

    expect(screen.queryByTestId('sheet-content')).not.toBeNull()
    const handle = screen.getByRole('button', { name: 'Expand route details' })
    expect(handle.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(handle)
    expect(onSnapChange).toHaveBeenLastCalledWith('full')
    expect(screen.queryByRole('button', { name: 'Hide route details' })).not.toBeNull()
    expect(screen.getByTestId('map').parentElement?.getAttribute('aria-hidden')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Hide route details' }))
    expect(onSnapChange).toHaveBeenLastCalledWith('peek')
    const peekHandle = screen.getByRole('button', { name: 'Show route details' })
    expect(peekHandle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByTestId('sheet-content').parentElement?.getAttribute('aria-hidden')).toBe(
      'true'
    )
    expect(screen.getByTestId('map').parentElement?.getAttribute('aria-hidden')).toBe('false')

    fireEvent.click(peekHandle)
    expect(onSnapChange).toHaveBeenLastCalledWith('half')
  })

  it('supports arrow, home, and end keys on the handle', () => {
    const onSnapChange = vi.fn()
    render(<Harness initial="half" onSnapChange={onSnapChange} />)
    const handle = screen.getByRole('button', { name: 'Expand route details' })

    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    expect(onSnapChange).toHaveBeenLastCalledWith('full')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Hide route details' }), {
      key: 'ArrowDown',
    })
    expect(onSnapChange).toHaveBeenLastCalledWith('half')
    fireEvent.keyDown(handle, { key: 'Home' })
    expect(onSnapChange).toHaveBeenLastCalledWith('peek')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Show route details' }), {
      key: 'End',
    })
    expect(onSnapChange).toHaveBeenLastCalledWith('full')
  })
})
