'use client'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { RouteNotices } from '@/components/eta/route-notices'
import { fetchRouteNotices } from '@/lib/eta/route-notices'
import { render, screen, waitFor } from '@/lib/test-utils'

vi.mock('@/lib/eta/route-notices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/route-notices')>()
  return {
    ...actual,
    fetchRouteNotices: vi.fn(),
  }
})

const mockFetchRouteNotices = vi.mocked(fetchRouteNotices)

const NOTICE = {
  id: 'LCK2611-006',
  title: {
    en: 'Bus Stop Temporary Relocation',
    tc: '巴士站暫時遷移',
    sc: '巴士站暂时迁移',
  },
  url: 'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf',
}

describe('RouteNotices', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('shows localized route notices as external links for a KMB route', async () => {
    mockFetchRouteNotices.mockResolvedValue([NOTICE])
    render(<RouteNotices co="kmb" operators={['kmb']} route="1A" lang="en" />)

    const link = await screen.findByRole('link', { name: /Bus Stop Temporary Relocation/ })
    expect(link.getAttribute('href')).toBe(NOTICE.url)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(mockFetchRouteNotices).toHaveBeenCalledWith(
      { company: 'kmb', route: '1A' },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
  })

  it('uses the current UI language for the title', async () => {
    mockFetchRouteNotices.mockResolvedValue([NOTICE])
    render(<RouteNotices co="kmb" route="1A" lang="tc" />)
    expect(await screen.findByText('巴士站暫時遷移')).not.toBeNull()
  })

  it('does not fetch or render for companies without a notice provider', () => {
    const { container } = render(
      <RouteNotices co="ctb" operators={['ctb']} route="720" lang="en" />
    )
    expect(container.firstChild).toBeNull()
    expect(mockFetchRouteNotices).not.toHaveBeenCalled()
  })

  it('shows an empty state when the route has no notices or the request fails', async () => {
    mockFetchRouteNotices.mockResolvedValueOnce([])
    const first = render(<RouteNotices co="kmb" route="1A" lang="en" />)
    expect(await screen.findByText('No route notices')).not.toBeNull()
    first.unmount()

    mockFetchRouteNotices.mockRejectedValueOnce(new Error('offline'))
    render(<RouteNotices co="kmb" route="1A" lang="en" />)
    expect(await screen.findByText('No route notices')).not.toBeNull()
  })

  it('shows a loading placeholder while fetching, then hides the previous route notices', async () => {
    let resolveFirst!: (value: (typeof NOTICE)[]) => void
    mockFetchRouteNotices.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve
      })
    )
    const { container, rerender } = render(<RouteNotices co="kmb" route="1A" lang="en" />)
    expect(container.querySelector('.ui-shimmer')).not.toBeNull()

    resolveFirst([NOTICE])
    expect(await screen.findByText('Bus Stop Temporary Relocation')).not.toBeNull()

    let resolveSecond!: (value: (typeof NOTICE)[]) => void
    mockFetchRouteNotices.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSecond = resolve
      })
    )
    rerender(<RouteNotices co="kmb" route="1" lang="en" />)
    expect(screen.queryByText('Bus Stop Temporary Relocation')).toBeNull()
    expect(container.querySelector('.ui-shimmer')).not.toBeNull()

    resolveSecond([])
    await waitFor(() => expect(screen.getByText('No route notices')).not.toBeNull())
  })
})
