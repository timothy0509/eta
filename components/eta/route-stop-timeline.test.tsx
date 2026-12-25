import { fireEvent } from '@testing-library/react'
import { useState } from 'react'
import { beforeAll, describe, expect, it } from 'vitest'

import { RouteStopCard, RouteStopTimeline } from '@/components/eta/route-stop-timeline'
import { render } from '@/lib/test-utils'

function Harness() {
  const [expanded, setExpanded] = useState(false)
  return (
    <RouteStopTimeline>
      <RouteStopCard
        expanded={expanded}
        onToggle={() => setExpanded((value) => !value)}
        seq={1}
        name="Test Stop"
        eta={<span>5 min</span>}
        panel={<div>Panel body</div>}
        toggleLabel="Test Stop"
      />
    </RouteStopTimeline>
  )
}

describe('RouteStopCard', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }),
    })
  })

  it('uses the flip panel animation inside a shared follower root', () => {
    const { container, getByLabelText } = render(<Harness />)
    expect(container.querySelector('[data-expand-root]')).toBeTruthy()
    const panel = container.querySelector('[id]') as HTMLElement
    expect(panel.className).toContain('ui-expand-panel')

    fireEvent.click(getByLabelText('Test Stop'))
    expect(getByLabelText('Test Stop').getAttribute('aria-expanded')).toBe('true')
    expect(panel.className).toContain('grid-rows-[1fr]')
  })
})
