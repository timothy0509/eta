'use client'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { KeepAlivePanel } from '@/components/eta/keep-alive-panel'
import { NearbyView } from '@/components/eta/views/nearby-view'
import { listLrtRoutes } from '@/lib/eta/direct/eta-db'
import { act, fireEvent, render, screen } from '@/lib/test-utils'

vi.mock('@/lib/eta/direct/eta-db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/direct/eta-db')>()
  return {
    ...actual,
    listLrtRoutes: vi.fn(),
  }
})

const watchPosition = vi.fn()
const clearWatch = vi.fn()
const getCurrentPosition = vi.fn()

describe.each(['kmb', 'mtr', 'lrt'] as const)('NearbyView %s watch', (mode) => {
  beforeEach(() => {
    window.localStorage.clear()
    watchPosition.mockReset()
    clearWatch.mockReset()
    getCurrentPosition.mockReset()
    let nextWatchId = 0
    watchPosition.mockImplementation(() => {
      nextWatchId += 1
      return nextWatchId
    })
    vi.mocked(listLrtRoutes).mockResolvedValue({ routes: [], refreshed: null })
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition, clearWatch },
    })
    Object.defineProperty(window.navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'prompt' }) },
    })
  })

  afterEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('stops watching while hidden and resumes when visible', async () => {
    const view = (active: boolean) => (
      <KeepAlivePanel panelKey={`nearby:${mode}`} active={active}>
        <NearbyView lang="en" mode={mode} />
      </KeepAlivePanel>
    )
    const { rerender } = render(view(true))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Follow location' }))
    expect(watchPosition).toHaveBeenCalledTimes(1)

    rerender(view(false))
    expect(clearWatch).toHaveBeenCalledWith(1)

    rerender(view(true))
    expect(watchPosition).toHaveBeenCalledTimes(2)
  })
})
