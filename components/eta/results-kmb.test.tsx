import { fireEvent } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { ExpandedRowProvider } from '@/components/eta/expanded-row-context'
import { RouteDepartureRow, type StopChips } from '@/components/eta/results-kmb'
import type { KmbEtaEntryWithLeg, KmbRouteInfoLite } from '@/lib/eta/client'
import { render } from '@/lib/test-utils'

const capturedDialog = vi.hoisted(() => ({
  variants: undefined as unknown,
}))

vi.mock('@/components/eta/route-details-dialog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/eta/route-details-dialog')>()
  return {
    ...actual,
    RouteDetailsDialog: (props: { variants?: unknown }) => {
      capturedDialog.variants = props.variants
      return null
    },
  }
})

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

function renderRow({
  hasFare,
  provider = true,
  routeInfos = {},
}: {
  hasFare: boolean
  provider?: boolean
  routeInfos?: Record<string, KmbRouteInfoLite>
}) {
  const row = (
    <div data-expand-frame>
      <RouteDepartureRow
        variantKey="kmb|1A|O|1"
        baseKey="kmb|1A|O|1"
        items={[entry]}
        hasEta
        hasFare={hasFare}
        isArrivingLeg={false}
        routeInfos={routeInfos}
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

  it('passes both bounds and variant keys from routeInfos to the details dialog', () => {
    const info = (
      bound: 'I' | 'O',
      serviceType: string,
      co: string,
      orig: string
    ): KmbRouteInfoLite => ({
      co: co as KmbRouteInfoLite['co'],
      route: '1A',
      bound,
      serviceType,
      gtfsId: '',
      region: '',
      operators: [co],
      origin: { en: orig, tc: orig, sc: orig },
      destination: { en: 'Dest', tc: 'Dest', sc: 'Dest' },
    })
    capturedDialog.variants = undefined
    renderRow({
      hasFare: false,
      routeInfos: {
        'kmb|1A|O|1': info('O', '1', 'kmb', 'Outbound Origin'),
        'kmb|1A|I|1': info('I', '1', 'kmb', 'Inbound Origin'),
        'kmb|1A|O|2': info('O', '2', 'kmb', 'Special Origin'),
        'ctb|1A|O|1': info('O', '1', 'ctb', 'Other Operator'),
        'kmb|99|O|1': { ...info('O', '1', 'kmb', 'Other Route'), route: '99' },
      },
    })
    expect(capturedDialog.variants).toEqual([
      expect.objectContaining({ key: 'kmb|1A|O|1', bound: 'O', serviceType: '1' }),
      expect.objectContaining({ key: 'kmb|1A|I|1', bound: 'I', serviceType: '1' }),
      expect.objectContaining({ key: 'kmb|1A|O|2', bound: 'O', serviceType: '2' }),
    ])
  })
})
