'use client'

import { render } from '@/lib/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  __resetLivePulseSlotsForTests,
  EtaValue,
  LivePulse,
  MAX_ANIMATED_LIVE_PULSES,
  PaneEnter,
} from '@/components/m3/motion'

describe('PaneEnter', () => {
  it('applies the pane entrance class', () => {
    const { container } = render(<PaneEnter>view</PaneEnter>)
    expect((container.firstChild as HTMLElement | null)?.classList.contains('ui-pane-enter')).toBe(
      true
    )
  })
})

describe('EtaValue', () => {
  it('renders the value with the tick class', () => {
    const { container } = render(<EtaValue key="5 min" value="5 min" />)
    const node = container.querySelector('.ui-eta-tick')
    expect(node?.textContent).toBe('5 min')
  })

  it('replaces the node when the key changes and keeps it when identical', () => {
    const { container, rerender } = render(<EtaValue key="5 min" value="5 min" />)
    const first = container.querySelector('.ui-eta-tick')
    rerender(<EtaValue key="5 min" value="5 min" />)
    expect(container.querySelector('.ui-eta-tick')).toBe(first)
    rerender(<EtaValue key="4 min" value="4 min" />)
    expect(container.querySelector('.ui-eta-tick')).not.toBe(first)
    expect(container.querySelector('.ui-eta-tick')?.textContent).toBe('4 min')
  })
})

describe('LivePulse', () => {
  beforeEach(() => {
    __resetLivePulseSlotsForTests()
  })

  it('animates at most the capped number of dots concurrently', () => {
    const { container } = render(
      <div>
        {Array.from({ length: MAX_ANIMATED_LIVE_PULSES + 2 }, (_, i) => (
          <LivePulse key={i} />
        ))}
      </div>
    )
    expect(container.querySelectorAll('.live-pulse')).toHaveLength(MAX_ANIMATED_LIVE_PULSES)
    expect(container.querySelectorAll('.bg-primary.relative')).toHaveLength(
      MAX_ANIMATED_LIVE_PULSES + 2
    )
  })

  it('renders a static dot when animate is false', () => {
    const { container } = render(<LivePulse animate={false} />)
    expect(container.querySelector('.live-pulse')).toBeNull()
    expect(container.querySelector('.bg-primary.relative')).not.toBeNull()
  })

  it('promotes a waiting dot when an animated dot unmounts', () => {
    const renderDots = (keys: string[]) => (
      <div>
        {keys.map((key) => (
          <LivePulse key={key} className={`pulse-${key}`} />
        ))}
      </div>
    )
    const { container, rerender } = render(renderDots(['a', 'b', 'c', 'd']))
    expect(container.querySelectorAll('.live-pulse')).toHaveLength(MAX_ANIMATED_LIVE_PULSES)
    expect(container.querySelector('.pulse-a.live-pulse')).not.toBeNull()
    expect(container.querySelector('.pulse-d.live-pulse')).toBeNull()

    rerender(renderDots(['b', 'c', 'd']))

    expect(container.querySelectorAll('.live-pulse')).toHaveLength(MAX_ANIMATED_LIVE_PULSES)
    expect(container.querySelector('.pulse-a')).toBeNull()
    expect(container.querySelector('.pulse-d.live-pulse')).not.toBeNull()
  })
})
