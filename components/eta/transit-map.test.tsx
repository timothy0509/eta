'use client'

import { describe, expect, it, vi } from 'vitest'

import { TransitMap, type TransitMapProps } from '@/components/eta/transit-map'
import { fireEvent, render, waitFor } from '@/lib/test-utils'

type FakeMapInstance = {
  fitBounds: ReturnType<typeof vi.fn>
  flyTo: ReturnType<typeof vi.fn>
  scrollZoom: {
    enable: ReturnType<typeof vi.fn>
    disable: ReturnType<typeof vi.fn>
  }
}

const mapMock = vi.hoisted(() => ({
  instances: [] as unknown[],
}))

vi.mock('next-themes', () => ({
  useTheme: () => ({ resolvedTheme: 'light' }),
}))

vi.mock('@/lib/eta/direct/map-pmtiles', () => ({
  registerMapPmtilesProtocol: vi.fn(async () => {}),
}))

vi.mock('maplibre-gl', () => {
  class FakeBounds {
    extend = vi.fn()
  }
  class FakeMap {
    fitBounds = vi.fn()
    flyTo = vi.fn()
    jumpTo = vi.fn()
    setStyle = vi.fn()
    resize = vi.fn()
    remove = vi.fn()
    addSource = vi.fn()
    removeSource = vi.fn()
    getSource = vi.fn(() => null)
    addLayer = vi.fn()
    hasImage = vi.fn(() => false)
    addImage = vi.fn()
    removeImage = vi.fn()
    getZoom = vi.fn(() => 14)
    getCanvas = vi.fn(() => ({ style: {} }))
    scrollZoom = { enable: vi.fn(), disable: vi.fn() }
    on = vi.fn()

    constructor() {
      mapMock.instances.push(this)
    }
  }
  return { Map: FakeMap, LngLatBounds: FakeBounds }
})

const PADDING = { top: 48, right: 48, bottom: 48, left: 464 }
const MARKERS = [{ id: 's1', lat: 22.3, lng: 114.2 }]
const POLYLINES = [
  {
    id: 'r1',
    path: [
      { lat: 22.3, lng: 114.2 },
      { lat: 22.31, lng: 114.21 },
    ],
  },
]

function mapProps(overrides: Partial<TransitMapProps> = {}): TransitMapProps {
  return {
    lang: 'en',
    fitKey: 'variant-1',
    fitPadding: PADDING,
    markers: MARKERS,
    polylines: POLYLINES,
    ...overrides,
  }
}

describe('TransitMap padding', () => {
  it('fits with absolute padding and flies to focus points with the same padding', async () => {
    mapMock.instances.length = 0
    const { rerender } = render(<TransitMap {...mapProps()} />)

    await waitFor(() => expect(mapMock.instances.length).toBe(1))
    const map = mapMock.instances[0] as FakeMapInstance

    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(1))
    expect(map.fitBounds.mock.calls[0][1]).toEqual({
      padding: PADDING,
      absolutePadding: true,
      maxZoom: 14.5,
    })

    rerender(<TransitMap {...mapProps({ focusPoint: { lat: 22.3, lng: 114.2, zoom: 15 } })} />)
    await waitFor(() => expect(map.flyTo).toHaveBeenCalledTimes(1))
    expect(map.flyTo.mock.calls[0][0]).toEqual({
      center: [114.2, 22.3],
      zoom: 15,
      duration: 600,
      padding: PADDING,
    })

    rerender(<TransitMap {...mapProps({ focusPoint: { lat: 22.31, lng: 114.21, zoom: 15 } })} />)
    await waitFor(() => expect(map.flyTo).toHaveBeenCalledTimes(2))
    expect(map.flyTo.mock.calls[1][0]).toEqual({
      center: [114.21, 22.31],
      zoom: 15,
      duration: 600,
      padding: PADDING,
    })
  })

  it('handles trackpad pinch zoom over the map without a click and keeps plain wheel scroll', async () => {
    mapMock.instances.length = 0
    const { getByRole } = render(<TransitMap {...mapProps()} />)

    await waitFor(() => expect(mapMock.instances.length).toBe(1))
    const map = mapMock.instances[0] as FakeMapInstance
    const target = getByRole('application')

    fireEvent.wheel(target, { deltaY: 100 })
    expect(map.scrollZoom.enable).not.toHaveBeenCalled()
    expect(map.scrollZoom.disable).not.toHaveBeenCalled()

    fireEvent.wheel(target, { deltaY: -2, ctrlKey: true })
    expect(map.scrollZoom.enable).toHaveBeenCalledTimes(1)

    // Once the pinch is over, a plain wheel event returns to page scrolling.
    fireEvent.wheel(target, { deltaY: 100 })
    expect(map.scrollZoom.disable).toHaveBeenCalledTimes(1)

    // A click pins scroll zoom until the pointer leaves the map.
    fireEvent.pointerDown(target)
    fireEvent.wheel(target, { deltaY: -2, ctrlKey: true })
    fireEvent.wheel(target, { deltaY: 100 })
    expect(map.scrollZoom.disable).toHaveBeenCalledTimes(1)

    fireEvent.mouseLeave(target)
    expect(map.scrollZoom.disable).toHaveBeenCalledTimes(2)
  })
})
