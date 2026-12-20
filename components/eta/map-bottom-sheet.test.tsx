'use client'

import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { MapBottomSheet, type SheetSnap } from '@/components/eta/map-bottom-sheet'
import { act, fireEvent, render, screen } from '@/lib/test-utils'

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

function pointerEvent(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  clientY: number
): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  Object.defineProperty(event, 'pointerType', { value: 'touch' })
  return event
}

function mockSheetRects() {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    const rect = (left: number, top: number, width: number, height: number): DOMRect =>
      ({
        x: left,
        y: top,
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        toJSON: () => ({}),
      }) as DOMRect
    if (this.className.includes('absolute inset-x-0 bottom-0')) return rect(0, 320, 390, 480)
    if (this.className.includes('invisible absolute bottom-0')) return rect(0, 0, 0, 88)
    if (
      this.className.includes('bg-surface relative overflow-hidden') &&
      this.querySelector('button[aria-controls="route-sheet-content"]')
    ) {
      return rect(0, 0, 390, 800)
    }
    return rect(0, 0, 0, 0)
  })
}

describe('MapBottomSheet drag handling', () => {
  it('writes drag transforms directly and lets a later tap snap win', () => {
    vi.useFakeTimers()
    const rectSpy = mockSheetRects()
    try {
      render(<Harness initial="half" />)
      const handle = screen.getByRole('button', { name: 'Expand route details' })
      const sheet = handle.parentElement as HTMLElement
      expect(sheet.style.transform).toBe('translate3d(0, 320px, 0)')

      fireEvent(handle, pointerEvent('pointerdown', 500))
      fireEvent(handle, pointerEvent('pointermove', 430))
      expect(sheet.style.transform).toBe('translate3d(0, 250px, 0)')

      // Released near the same half snap; a tap before the old settle timer
      // must not be overridden by the stale drag offset.
      fireEvent(handle, pointerEvent('pointerup', 430))
      expect(sheet.style.transform).toBe('translate3d(0, 320px, 0)')
      act(() => {
        vi.advanceTimersByTime(1)
      })
      fireEvent.click(handle)
      expect(sheet.style.transform).toBe('translate3d(0, 0px, 0)')
      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(sheet.style.transform).toBe('translate3d(0, 0px, 0)')
    } finally {
      rectSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('snaps to the nearest sheet position after a drag release', () => {
    mockSheetRects()
    try {
      const onSnapChange = vi.fn()
      render(<Harness initial="half" onSnapChange={onSnapChange} />)
      const handle = screen.getByRole('button', { name: 'Expand route details' })
      fireEvent(handle, pointerEvent('pointerdown', 500))
      fireEvent(handle, pointerEvent('pointermove', 200))
      fireEvent(handle, pointerEvent('pointerup', 200))
      expect(onSnapChange).toHaveBeenLastCalledWith('full')
    } finally {
      vi.restoreAllMocks()
    }
  })
})
