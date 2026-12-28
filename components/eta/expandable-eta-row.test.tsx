'use client'

import { fireEvent } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ExpandedRowProvider, useExpandedRow } from '@/components/eta/expanded-row-context'
import { ExpandableEtaRow } from '@/components/eta/expandable-eta-row'
import { act, render } from '@/lib/test-utils'

function Harness() {
  const [expanded, setExpanded] = useState(false)
  return (
    <ExpandableEtaRow
      expanded={expanded}
      onToggle={() => setExpanded((v) => !v)}
      toggleLabel="Toggle panel"
      panel={<div>panel body</div>}
    >
      <div>row body</div>
    </ExpandableEtaRow>
  )
}

describe('ExpandableEtaRow', () => {
  it('toggles grid rows and keeps aria wiring', () => {
    const { getByLabelText, container } = render(<Harness />)
    const button = getByLabelText('Toggle panel')
    const panel = container.querySelector('[id]')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(panel?.getAttribute('aria-hidden')).toBe('true')
    expect(panel?.className).toContain('grid-rows-[0fr]')

    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(panel?.getAttribute('aria-hidden')).toBe('false')
    expect(panel?.className).toContain('grid-rows-[1fr]')
  })

  it('falls back without mutating inline geometry when Web Animations is unavailable', () => {
    const originalAnimate = Element.prototype.animate
    delete (Element.prototype as { animate?: unknown }).animate
    try {
      const { getByLabelText, container } = render(<Harness />)
      const button = getByLabelText('Toggle panel')
      expect(() => fireEvent.click(button)).not.toThrow()
      const panel = container.querySelector('[id]') as HTMLElement
      expect(panel.className).toContain('grid-rows-[1fr]')
      expect(panel.style.transition).toBe('')
      expect(panel.style.gridTemplateRows).toBe('')
      expect(panel.querySelector('.ui-expand-inner')?.getAttribute('style')).toBeNull()
    } finally {
      if (originalAnimate) {
        Object.defineProperty(Element.prototype, 'animate', {
          configurable: true,
          writable: true,
          value: originalAnimate,
        })
      } else {
        delete (Element.prototype as { animate?: unknown }).animate
      }
    }
  })
})

type AnimateCall = {
  target: Element
  frames: Keyframe[]
  options: KeyframeAnimationOptions
  cancel: ReturnType<typeof vi.fn>
  resolveFinished: () => void
}

let animateCalls: AnimateCall[] = []

describe('ExpandableEtaRow frame batching', () => {
  let originalAnimate: typeof Element.prototype.animate | undefined

  beforeEach(() => {
    animateCalls = []
    originalAnimate = Element.prototype.animate
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: function (frames: Keyframe[], options?: KeyframeAnimationOptions) {
        let resolveFinished!: () => void
        const finished = new Promise<void>((resolve) => {
          resolveFinished = resolve
        })
        const call: AnimateCall = {
          target: this,
          frames,
          options: options ?? {},
          cancel: vi.fn(resolveFinished),
          resolveFinished,
        }
        animateCalls.push(call)
        return {
          cancel: call.cancel,
          finished,
          playState: 'running',
        } as unknown as Animation
      },
    })
  })

  afterEach(() => {
    if (originalAnimate) {
      Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: originalAnimate,
      })
    } else {
      delete (Element.prototype as { animate?: unknown }).animate
    }
  })

  async function resolveAllAnimations() {
    await act(async () => {
      for (const call of [...animateCalls]) call.resolveFinished()
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  function BatchRow({ rowKey, label }: { rowKey: string; label: string }) {
    const [expanded, toggle] = useExpandedRow(rowKey)
    return (
      <ExpandableEtaRow
        expanded={expanded}
        onToggle={toggle}
        toggleLabel={label}
        animateFlip
        panel={<div>panel {label}</div>}
      >
        <div>header {label}</div>
      </ExpandableEtaRow>
    )
  }

  function BatchHarness() {
    return (
      <ExpandedRowProvider>
        <div data-expand-frame>
          <div data-expand-frame-bg />
          <div data-expand-rail />
          <BatchRow rowKey="a" label="Row A" />
          <BatchRow rowKey="b" label="Row B" />
          <BatchRow rowKey="c" label="Row C" />
        </div>
      </ExpandedRowProvider>
    )
  }

  function installFrameGeometry(container: HTMLElement) {
    const buttons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[aria-controls][aria-expanded]')
    )
    const rowExpandedHeights: Record<string, number> = { 'Row A': 220, 'Row B': 260, 'Row C': 180 }
    const rows = buttons.map((button) => {
      const surface = button.parentElement as HTMLElement
      const root = surface.parentElement as HTMLElement
      const panel = surface.querySelector<HTMLElement>('[id]') as HTMLElement
      const expandedHeight = rowExpandedHeights[button.getAttribute('aria-label') ?? ''] ?? 180
      const height = () => {
        const rowsValue =
          panel.style.gridTemplateRows ||
          (panel.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
        return rowsValue === '1fr' ? expandedHeight : 60
      }
      return { surface, root, panel, height }
    })
    const frame = container.querySelector<HTMLElement>('[data-expand-frame]') as HTMLElement
    const frameBg = container.querySelector<HTMLElement>('[data-expand-frame-bg]') as HTMLElement
    const rail = container.querySelector<HTMLElement>('[data-expand-rail]') as HTMLElement
    const frameHeight = () => 20 + rows.reduce((sum, row) => sum + row.height(), 0)
    const rect = (width: number, height: number, top = 0): DOMRect =>
      ({
        x: 0,
        y: top,
        left: 0,
        top,
        width,
        height,
        right: width,
        bottom: top + height,
        toJSON: () => ({}),
      }) as DOMRect
    const defineRect = (element: HTMLElement, getRect: () => DOMRect) => {
      Object.defineProperty(element, 'getBoundingClientRect', {
        configurable: true,
        value: getRect,
      })
    }
    rows.forEach((row, index) => {
      defineRect(row.surface, () => rect(300, row.height()))
      defineRect(row.root, () => rect(300, row.height(), index * 100))
    })
    defineRect(frame, () => rect(390, frameHeight()))
    defineRect(frameBg, () => rect(390, frameHeight()))
    defineRect(rail, () => rect(28, 40 + rows.reduce((sum, row) => sum + row.height(), 0)))
    return { rows, frame, frameBg, rail }
  }

  it('aggregates simultaneous collapse and expansion into shared follower and rail animations', async () => {
    const { container, getByLabelText } = render(<BatchHarness />)
    const geometry = installFrameGeometry(container)

    fireEvent.click(getByLabelText('Row A'))
    await act(async () => {
      await Promise.resolve()
    })
    await resolveAllAnimations()
    animateCalls = []

    fireEvent.click(getByLabelText('Row B'))
    await act(async () => {
      await Promise.resolve()
    })

    const rowC = geometry.rows[2]!
    const followerCalls = animateCalls.filter((call) => call.target === rowC.root)
    expect(followerCalls).toHaveLength(1)
    expect(followerCalls[0]!.frames).toEqual([
      { transform: 'translateY(-200px)' },
      { transform: 'translateY(-160px)' },
    ])
    expect(followerCalls[0]!.options.composite).toBeUndefined()

    const railCalls = animateCalls.filter((call) => call.target === geometry.rail)
    expect(railCalls).toHaveLength(1)
    expect(railCalls[0]!.frames).toEqual([
      { transform: 'translateY(0px)', clipPath: 'inset(0px 0px 200px 0px round 16px)' },
      { transform: 'translateY(0px)', clipPath: 'inset(0px 0px 160px 0px round 16px)' },
    ])

    const bgCalls = animateCalls.filter((call) => call.target === geometry.frameBg)
    expect(bgCalls).toHaveLength(1)
    expect(bgCalls[0]!.frames).toEqual([
      { transform: `scaleY(${360 / 560})` },
      { transform: `scaleY(${400 / 560})` },
    ])

    await resolveAllAnimations()
    expect(geometry.frameBg.style.transform).toBe('')
    expect(geometry.frameBg.style.transformOrigin).toBe('')
    expect(geometry.frameBg.style.willChange).toBe('')
    // Row A collapsed while Row B expanded. Clearing gridTemplateRows at the
    // end of the clip animation must not re-enable the CSS grid-row transition.
    expect(geometry.rows[0]!.panel.style.gridTemplateRows).toBe('')
    expect(geometry.rows[0]!.panel.style.transition).toBe('none')
    expect(geometry.rows[1]!.panel.style.gridTemplateRows).toBe('')
    expect(geometry.rows[1]!.panel.style.transition).toBe('none')
  })

  it('disables the CSS grid transition before measuring the first expand', () => {
    function MeasureHarness() {
      const [expanded, setExpanded] = useState(false)
      return (
        <ExpandableEtaRow
          expanded={expanded}
          onToggle={() => setExpanded((value) => !value)}
          toggleLabel="Measure row"
          animateFlip
          panel={<div>panel body</div>}
        >
          <div>header</div>
        </ExpandableEtaRow>
      )
    }

    let clicked = false
    let firstSurfaceRead = true
    let transitionAtFirstSurfaceRead: string | null = null
    const originalRect = Element.prototype.getBoundingClientRect
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      writable: true,
      value: function () {
        if (this instanceof HTMLElement) {
          const button = this.querySelector<HTMLElement>(
            ':scope > button[aria-label="Measure row"]'
          )
          if (button) {
            const panel = document.getElementById(button.getAttribute('aria-controls') ?? '')
            if (clicked && firstSurfaceRead && panel) {
              firstSurfaceRead = false
              transitionAtFirstSurfaceRead = panel.style.transition
            }
            const rows =
              panel?.style.gridTemplateRows ||
              (panel?.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
            const height = 60 + (rows === '1fr' ? 140 : 0)
            return {
              x: 0,
              y: 0,
              left: 0,
              top: 0,
              width: 300,
              height,
              right: 300,
              bottom: height,
              toJSON: () => ({}),
            } as DOMRect
          }
        }
        return originalRect.call(this)
      },
    })

    try {
      const { getByLabelText } = render(<MeasureHarness />)
      clicked = true
      fireEvent.click(getByLabelText('Measure row'))
      expect(transitionAtFirstSurfaceRead).toBe('none')
      expect(animateCalls.some((call) => call.frames.some((frame) => 'clipPath' in frame))).toBe(
        true
      )
    } finally {
      if (originalRect) {
        Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
          configurable: true,
          writable: true,
          value: originalRect,
        })
      }
    }
  })

  it('cancels and resets an in-flight batch on a fast toggle', async () => {
    const { container, getByLabelText } = render(<BatchHarness />)
    const geometry = installFrameGeometry(container)

    fireEvent.click(getByLabelText('Row A'))
    await act(async () => {
      await Promise.resolve()
    })
    const firstBatch = [...animateCalls]
    expect(firstBatch.length).toBeGreaterThan(0)
    expect(geometry.rows[0]!.surface.style.clipPath).not.toBe('')

    fireEvent.click(getByLabelText('Row A'))
    await act(async () => {
      await Promise.resolve()
    })

    for (const call of firstBatch) {
      expect(call.cancel).toHaveBeenCalled()
    }
    const secondBatch = animateCalls.filter((call) => !firstBatch.includes(call))
    expect(secondBatch.length).toBeGreaterThan(0)

    await resolveAllAnimations()
    expect(geometry.rows[0]!.surface.style.clipPath).toBe('')
    expect(geometry.rows[0]!.surface.style.willChange).toBe('')
    expect(geometry.rows[0]!.panel.style.gridTemplateRows).toBe('')
    expect(geometry.rows[0]!.panel.style.transition).toBe('none')
    expect(geometry.frameBg.style.transform).toBe('')
    expect(geometry.frameBg.style.transformOrigin).toBe('')
    expect(geometry.frameBg.style.willChange).toBe('')
  })

  it('cancels an in-flight flip and restores the CSS transition when animateFlip turns off', async () => {
    function DisableHarness() {
      const [expanded, setExpanded] = useState(false)
      const [animateFlip, setAnimateFlip] = useState<boolean | 'swap'>(true)
      return (
        <>
          <button type="button" onClick={() => setAnimateFlip(false)}>
            Disable flip
          </button>
          <ExpandableEtaRow
            expanded={expanded}
            onToggle={() => setExpanded((value) => !value)}
            toggleLabel="Disable flip row"
            animateFlip={animateFlip}
            panel={<div>panel body</div>}
          >
            <div>header</div>
          </ExpandableEtaRow>
        </>
      )
    }

    const originalRect = Element.prototype.getBoundingClientRect
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      writable: true,
      value: function () {
        if (this instanceof HTMLElement) {
          const button = this.querySelector<HTMLElement>(
            ':scope > button[aria-label="Disable flip row"]'
          )
          if (button) {
            const panel = document.getElementById(button.getAttribute('aria-controls') ?? '')
            const rows =
              panel?.style.gridTemplateRows ||
              (panel?.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
            const height = 60 + (rows === '1fr' ? 140 : 0)
            return {
              x: 0,
              y: 0,
              left: 0,
              top: 0,
              width: 300,
              height,
              right: 300,
              bottom: height,
              toJSON: () => ({}),
            } as DOMRect
          }
        }
        return originalRect.call(this)
      },
    })

    try {
      const { container, getByLabelText, getByRole } = render(<DisableHarness />)
      const rowButton = getByLabelText('Disable flip row')
      const panel = document.getElementById(
        rowButton.getAttribute('aria-controls') ?? ''
      ) as HTMLElement
      const surface = rowButton.parentElement as HTMLElement

      fireEvent.click(rowButton)
      const firstBatch = [...animateCalls]
      expect(firstBatch.length).toBeGreaterThan(0)
      expect(panel.style.transition).toBe('none')
      expect(surface.style.clipPath).not.toBe('')

      fireEvent.click(getByRole('button', { name: 'Disable flip' }))
      for (const call of firstBatch) {
        expect(call.cancel).toHaveBeenCalled()
      }
      expect(surface.style.clipPath).toBe('')
      expect(panel.style.gridTemplateRows).toBe('')
      expect(panel.style.transition).toBe('')

      await resolveAllAnimations()
      expect(surface.style.clipPath).toBe('')
      expect(panel.style.gridTemplateRows).toBe('')
      expect(panel.style.transition).toBe('')
      expect(container.querySelectorAll('button[aria-controls]')).toHaveLength(1)
    } finally {
      if (originalRect) {
        Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
          configurable: true,
          writable: true,
          value: originalRect,
        })
      }
    }
  })

  it('still fades swapped content when the net height change is zero', async () => {
    function BalancedSwapHarness() {
      const [expanded, setExpanded] = useState(false)
      return (
        <ExpandableEtaRow
          expanded={expanded}
          onToggle={() => setExpanded((value) => !value)}
          toggleLabel="Balanced swap row"
          animateFlip="swap"
          panel={<div>Replacement panel</div>}
        >
          <div>{expanded ? 'Short header' : 'Tall header with summary'}</div>
        </ExpandableEtaRow>
      )
    }

    const originalRect = Element.prototype.getBoundingClientRect
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      writable: true,
      value: function () {
        if (this instanceof HTMLElement) {
          const button = this.querySelector<HTMLElement>('button[aria-label="Balanced swap row"]')
          const panel = button
            ? document.getElementById(button.getAttribute('aria-controls') ?? '')
            : null
          if (button && panel) {
            const expanded = button.getAttribute('aria-expanded') === 'true'
            const rows =
              panel.style.gridTemplateRows ||
              (panel.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
            const height = (expanded ? 40 : 140) + (rows === '1fr' ? 100 : 0)
            return {
              x: 0,
              y: 0,
              left: 0,
              top: 0,
              width: 300,
              height,
              right: 300,
              bottom: height,
              toJSON: () => ({}),
            } as DOMRect
          }
        }
        return originalRect.call(this)
      },
    })

    try {
      const { getByLabelText } = render(<BalancedSwapHarness />)
      fireEvent.click(getByLabelText('Balanced swap row'))
      const fade = animateCalls.find((call) => call.frames[0] && 'opacity' in call.frames[0])
      expect(fade?.frames).toEqual([
        { opacity: 0, transform: 'translateY(-6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ])
      expect(fade).toBeTruthy()
      await resolveAllAnimations()
    } finally {
      if (originalRect) {
        Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
          configurable: true,
          writable: true,
          value: originalRect,
        })
      }
    }
  })

  it('handles a header whose height swaps between collapsed and expanded states', async () => {
    function SwapHarness() {
      const [expanded, setExpanded] = useState(false)
      return (
        <ExpandableEtaRow
          expanded={expanded}
          onToggle={() => setExpanded((value) => !value)}
          toggleLabel="Swap row"
          animateFlip="swap"
          panel={<div>Expanded panel</div>}
        >
          <div>{expanded ? 'Compact header' : 'Tall summary header'}</div>
        </ExpandableEtaRow>
      )
    }

    const originalRect = Element.prototype.getBoundingClientRect
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      writable: true,
      value: function () {
        if (this instanceof HTMLElement) {
          const button = this.querySelector<HTMLElement>('button[aria-label="Swap row"]')
          const panel = button
            ? document.getElementById(button.getAttribute('aria-controls') ?? '')
            : null
          if (button && panel) {
            const expanded = button.getAttribute('aria-expanded') === 'true'
            const rows =
              panel.style.gridTemplateRows ||
              (panel.className.includes('grid-rows-[1fr]') ? '1fr' : '0fr')
            const height = (expanded ? 40 : 100) + (rows === '1fr' ? 200 : 0)
            return {
              x: 0,
              y: 0,
              left: 0,
              top: 0,
              width: 300,
              height,
              right: 300,
              bottom: height,
              toJSON: () => ({}),
            } as DOMRect
          }
        }
        return originalRect.call(this)
      },
    })

    try {
      const { getByLabelText } = render(<SwapHarness />)

      fireEvent.click(getByLabelText('Swap row'))
      const expandClip = animateCalls.find((call) => call.frames[0] && 'clipPath' in call.frames[0])
      expect(expandClip?.frames).toEqual([
        { clipPath: 'inset(0px 0px 140px 0px round 24px)' },
        { clipPath: 'inset(0px 0px 0px 0px round 24px)' },
      ])
      await resolveAllAnimations()
      animateCalls = []

      fireEvent.click(getByLabelText('Swap row'))
      const collapseClip = animateCalls.find(
        (call) => call.frames[0] && 'clipPath' in call.frames[0]
      )
      expect(collapseClip?.frames).toEqual([
        { clipPath: 'inset(0px 0px 60px 0px round 24px)' },
        { clipPath: 'inset(0px 0px 200px 0px round 24px)' },
      ])
      await resolveAllAnimations()
    } finally {
      if (originalRect) {
        Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
          configurable: true,
          writable: true,
          value: originalRect,
        })
      }
    }
  })
})
