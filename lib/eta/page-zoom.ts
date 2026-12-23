/**
 * Stop trackpad pinch gestures and ctrl+wheel from zooming the whole browser
 * page. The map's own handlers still receive the same events and manage map
 * zoom. Returns a cleanup that removes the listeners.
 */
export function disableBrowserPageZoom(): () => void {
  if (typeof window === 'undefined') return () => {}

  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey) event.preventDefault()
  }
  const onGesture = (event: Event) => {
    event.preventDefault()
  }
  const options: AddEventListenerOptions = { capture: true, passive: false }

  window.addEventListener('wheel', onWheel, options)
  window.addEventListener('gesturestart', onGesture, options)
  window.addEventListener('gesturechange', onGesture, options)

  return () => {
    window.removeEventListener('wheel', onWheel, { capture: true })
    window.removeEventListener('gesturestart', onGesture, { capture: true })
    window.removeEventListener('gesturechange', onGesture, { capture: true })
  }
}
