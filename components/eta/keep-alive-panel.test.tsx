'use client'

import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  KeepAlivePanel,
  useNavTabActive,
  useNavTabScrollMemory,
} from '@/components/eta/keep-alive-panel'
import { fireEvent, render, screen } from '@/lib/test-utils'

function Counter({ label }: { label: string }) {
  const [count, setCount] = React.useState(0)
  const tabActive = useNavTabActive()
  return (
    <div>
      <span>{`${label}:${count}:${tabActive ? 'active' : 'hidden'}`}</span>
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        {`inc-${label}`}
      </button>
    </div>
  )
}

function Panels({ active }: { active: 'a' | 'b' }) {
  return (
    <>
      <KeepAlivePanel panelKey="a" active={active === 'a'}>
        <Counter label="a" />
      </KeepAlivePanel>
      <KeepAlivePanel panelKey="b" active={active === 'b'}>
        <Counter label="b" />
      </KeepAlivePanel>
    </>
  )
}

describe('KeepAlivePanel', () => {
  it('mounts lazily, keeps hidden tabs mounted, and preserves state on return', () => {
    const { container, rerender } = render(<Panels active="a" />)
    expect(screen.getByText('a:0:active')).not.toBeNull()
    expect(container.querySelector('[data-nav-panel="b"]')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'inc-a' }))
    expect(screen.getByText('a:1:active')).not.toBeNull()

    rerender(<Panels active="b" />)
    expect(container.querySelector('[data-nav-panel="a"]')?.hasAttribute('hidden')).toBe(true)
    expect(screen.getByText('a:1:hidden')).not.toBeNull()
    expect(screen.getByText('b:0:active')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'inc-b' }))
    rerender(<Panels active="a" />)

    expect(container.querySelector('[data-nav-panel="a"]')?.hasAttribute('hidden')).toBe(false)
    expect(container.querySelector('[data-nav-panel="b"]')?.hasAttribute('hidden')).toBe(true)
    expect(screen.getByText('a:1:active')).not.toBeNull()
    expect(screen.getByText('b:1:hidden')).not.toBeNull()
  })
})

function ScrollHarness() {
  const [key, setKey] = React.useState('a')
  useNavTabScrollMemory(key)
  return (
    <div>
      <button type="button" onClick={() => setKey('a')}>
        go-a
      </button>
      <button type="button" onClick={() => setKey('b')}>
        go-b
      </button>
    </div>
  )
}

describe('useNavTabScrollMemory', () => {
  const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY')
  const originalScrollTo = Object.getOwnPropertyDescriptor(window, 'scrollTo')

  afterEach(() => {
    if (originalScrollY) Object.defineProperty(window, 'scrollY', originalScrollY)
    if (originalScrollTo) Object.defineProperty(window, 'scrollTo', originalScrollTo)
  })

  it('restores each tab scroll offset when returning', () => {
    let scrollY = 0
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => scrollY,
    })
    const scrollTo = vi.fn((options?: ScrollToOptions) => {
      if (options?.top !== undefined) scrollY = options.top
    })
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollTo,
    })

    render(<ScrollHarness />)

    scrollY = 120
    fireEvent.scroll(window)
    fireEvent.click(screen.getByRole('button', { name: 'go-b' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' })

    scrollY = 40
    fireEvent.scroll(window)
    fireEvent.click(screen.getByRole('button', { name: 'go-a' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 120, left: 0, behavior: 'instant' })

    fireEvent.click(screen.getByRole('button', { name: 'go-b' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 40, left: 0, behavior: 'instant' })
  })
})
