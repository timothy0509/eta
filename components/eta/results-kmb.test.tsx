import { fireEvent } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'

import { ExpandedRowProvider } from '@/components/eta/expanded-row-context'
import { RouteDepartureRow, type StopChips } from '@/components/eta/results-kmb'
import type { KmbEtaEntryWithLeg } from '@/lib/eta/client'
import { render } from '@/lib/test-utils'

const entry: KmbEtaEntryWithLeg = {
  co: 'kmb',
  route: '1A',
  dir: 'O',
  service_type: 1,
  seq: 1,
  stop: 'S1',
  dest_en: 'Test Dest',
  dest_tc: 'Test Dest',
  dest_sc: 'Test Dest',
  eta_seq: 1,
  eta: new Date(Date.now() + 5 * 60_000).toISOString(),
  rmk_en: '',
  rmk_tc: '',
  rmk_sc: '',
  data_timestamp: new Date().toISOString(),
  leg: null,
}

const stopChips: StopChips = {
  stopId: 'S1',
  fullName: null,
  name: 'Test Stop',
  platform: null,
  stopCode: null,
}

function renderRow({ hasFare, provider = true }: { hasFare: boolean; provider?: boolean }) {
  const row = (
    <div data-expand-frame>
      <RouteDepartureRow
        variantKey="kmb|1A|O|1"
        baseKey="kmb|1A|O|1"
        items={[entry]}
        hasEta
        hasFare={hasFare}
        isArrivingLeg={false}
        routeInfos={{}}
        faresByVariantKey={
          hasFare ? { 'kmb|1A|O|1': { hkd: 6.5, source: 'hk-bus-eta' } } : undefined
        }
        lang="en"
        stopChips={stopChips}
      />
    </div>
  )
  return render(provider ? <ExpandedRowProvider>{row}</ExpandedRowProvider> : row)
}

describe('RouteDepartureRow header expansion', () => {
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

  it('keeps the title in place when there is no subtitle to trade space with', () => {
    const { container, getByText } = renderRow({ hasFare: false })
    const title = getByText('Test Dest')
    const titleWrap = title.closest('.transition-transform') as HTMLElement
    expect(titleWrap.style.transform).toBe('')

    fireEvent.click(container.querySelector('button[aria-expanded]') as HTMLButtonElement)
    expect(container.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe(
      'true'
    )
    expect(titleWrap.style.transform).toBe('')
  })

  it('shifts the title when the expanded card moves its subtitle down', () => {
    const { container, getByText } = renderRow({ hasFare: true })
    const titleWrap = getByText('Test Dest').closest('.transition-transform') as HTMLElement
    expect(titleWrap.style.transform).toBe('')

    fireEvent.click(container.querySelector('button[aria-expanded]') as HTMLButtonElement)
    expect(titleWrap.style.transform).toBe('translateY(7px)')
  })

  it('renders as a static card when no expanded-row provider is present', () => {
    const { container, getByText } = renderRow({ hasFare: true, provider: false })
    expect(getByText('Test Dest')).toBeTruthy()
    expect(container.querySelector('button[aria-controls][aria-expanded]')).toBeNull()
  })
})
