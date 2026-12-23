import { describe, expect, it } from 'vitest'

import { disableBrowserPageZoom } from '@/lib/eta/page-zoom'

describe('disableBrowserPageZoom', () => {
  it('prevents page zoom on trackpad pinch and ctrl+wheel but allows plain wheel', () => {
    const cleanup = disableBrowserPageZoom()

    const pinch = new WheelEvent('wheel', { deltaY: -2, ctrlKey: true, cancelable: true })
    window.dispatchEvent(pinch)
    expect(pinch.defaultPrevented).toBe(true)

    const plain = new WheelEvent('wheel', { deltaY: 100, cancelable: true })
    window.dispatchEvent(plain)
    expect(plain.defaultPrevented).toBe(false)

    const gesture = new Event('gesturestart', { cancelable: true })
    window.dispatchEvent(gesture)
    expect(gesture.defaultPrevented).toBe(true)

    cleanup()

    const afterCleanup = new WheelEvent('wheel', { ctrlKey: true, cancelable: true })
    window.dispatchEvent(afterCleanup)
    expect(afterCleanup.defaultPrevented).toBe(false)
  })
})
