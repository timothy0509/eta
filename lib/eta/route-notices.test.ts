import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  buildKmbRouteNoticesUpstreamUrl,
  buildRouteNoticesProxyUrl,
  fetchRouteNotices,
  isValidRouteNoticeRoute,
  normalizeRouteNoticeCompany,
  normalizeRouteNumber,
  parseKmbRouteNoticesPayload,
  parseRouteNoticesPayload,
  pickRouteNoticeCompany,
} from './route-notices'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('route notice company selection', () => {
  it('normalizes only KMB-family companies', () => {
    expect(normalizeRouteNoticeCompany('KMB')).toBe('kmb')
    expect(normalizeRouteNoticeCompany(' lwb ')).toBe('lwb')
    expect(normalizeRouteNoticeCompany('ctb')).toBeNull()
    expect(normalizeRouteNoticeCompany(null)).toBeNull()
  })

  it('picks the first notice-capable operator on the route', () => {
    expect(pickRouteNoticeCompany({ co: 'kmb' })).toBe('kmb')
    expect(pickRouteNoticeCompany({ co: 'lwb', operators: ['lwb'] })).toBe('lwb')
    expect(pickRouteNoticeCompany({ co: 'ctb', operators: ['ctb', 'kmb'] })).toBe('kmb')
    expect(pickRouteNoticeCompany({ co: 'ctb', operators: ['ctb'] })).toBeNull()
    expect(pickRouteNoticeCompany({ co: 'nlb' })).toBeNull()
  })
})

describe('route notice URLs', () => {
  it('normalizes and validates route numbers', () => {
    expect(normalizeRouteNumber(' 1a ')).toBe('1A')
    expect(isValidRouteNoticeRoute('1A')).toBe(true)
    expect(isValidRouteNoticeRoute('A31')).toBe(true)
    expect(isValidRouteNoticeRoute('N216')).toBe(true)
    expect(isValidRouteNoticeRoute('')).toBe(false)
    expect(isValidRouteNoticeRoute('../1A')).toBe(false)
    expect(isValidRouteNoticeRoute('1A?x=1')).toBe(false)
    expect(isValidRouteNoticeRoute('12345678901234567')).toBe(false)
  })

  it('builds the same-origin proxy URL with encoded query values', () => {
    expect(buildRouteNoticesProxyUrl({ company: 'lwb', route: ' a31 ' })).toBe(
      '/route-notices?company=lwb&route=A31'
    )
  })

  it('builds the fixed upstream URL with the route encoded', () => {
    expect(buildKmbRouteNoticesUpstreamUrl('1A')).toBe(
      'https://app.kmb.hk/app1933/init_notice.php?route=1A'
    )
  })
})

describe('parseKmbRouteNoticesPayload', () => {
  it('maps localized titles, falls back between languages, and sanitizes URLs', () => {
    const notices = parseKmbRouteNoticesPayload({
      list: [
        {
          index: 'LCK2611-006',
          en: 'Bus Stop Temporary Relocation',
          tc: '巴士站暫時遷移',
          sc: '巴士站暂时迁移',
          url: 'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf',
          imp: '1',
        },
        {
          index: 'only-tc',
          tc: '只設中文',
          url: 'https://app.kmb.hk/notice.pdf',
        },
        {
          index: 'unsafe-url',
          en: 'Notice without safe link',
          url: 'javascript:alert(1)',
        },
        {
          index: 'off-domain',
          en: 'Off domain link',
          url: 'https://example.com/fake-notice.pdf',
        },
        {
          index: 'LCK2611-006',
          en: 'Duplicate index',
          url: 'https://app.kmb.hk/duplicate.pdf',
        },
        { index: 'blank', en: '   ', tc: '' },
      ],
    })

    expect(notices).toEqual([
      {
        id: 'LCK2611-006',
        title: {
          en: 'Bus Stop Temporary Relocation',
          tc: '巴士站暫時遷移',
          sc: '巴士站暂时迁移',
        },
        url: 'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf',
      },
      {
        id: 'only-tc',
        title: { en: '只設中文', tc: '只設中文', sc: '只設中文' },
        url: 'https://app.kmb.hk/notice.pdf',
      },
      {
        id: 'unsafe-url',
        title: {
          en: 'Notice without safe link',
          tc: 'Notice without safe link',
          sc: 'Notice without safe link',
        },
        url: '',
      },
      {
        id: 'off-domain',
        title: { en: 'Off domain link', tc: 'Off domain link', sc: 'Off domain link' },
        url: '',
      },
    ])
  })

  it('returns an empty list for malformed payloads', () => {
    expect(parseKmbRouteNoticesPayload(null)).toEqual([])
    expect(parseKmbRouteNoticesPayload({ list: 'nope' })).toEqual([])
    expect(parseKmbRouteNoticesPayload({ list: [null, 3, 'x'] })).toEqual([])
  })
})

describe('parseRouteNoticesPayload', () => {
  it('validates the proxy response shape and drops duplicates and unsafe links', () => {
    const notices = parseRouteNoticesPayload({
      notices: [
        {
          id: 'a',
          title: { en: 'Diversion', tc: '改道', sc: '' },
          url: 'https://app.kmb.hk/a.pdf',
        },
        { id: 'a', title: { en: 'Duplicate' }, url: 'https://app.kmb.hk/b.pdf' },
        { id: 'http', title: { en: 'HTTP' }, url: 'http://app.kmb.hk/c.pdf' },
      ],
    })
    expect(notices).toHaveLength(2)
    expect(notices[0]).toMatchObject({
      id: 'a',
      title: { en: 'Diversion', tc: '改道', sc: '改道' },
    })
    expect(notices[1]).toMatchObject({ id: 'http', url: '' })
  })
})

describe('fetchRouteNotices', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('fetches through the same-origin proxy and returns parsed notices', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({
        notices: [
          {
            id: 'n1',
            title: { en: 'Diversion', tc: '臨時改道', sc: '临时改道' },
            url: 'https://app.kmb.hk/a.pdf',
          },
        ],
      })
    )

    const notices = await fetchRouteNotices({ company: 'kmb', route: '1a' })

    expect(fetchSpy).toHaveBeenCalledWith(
      '/route-notices?company=kmb&route=1A',
      expect.objectContaining({ headers: expect.any(Headers) })
    )
    expect(notices).toEqual([
      {
        id: 'n1',
        title: { en: 'Diversion', tc: '臨時改道', sc: '临时改道' },
        url: 'https://app.kmb.hk/a.pdf',
      },
    ])
  })

  it('returns no notices without fetching for an empty route number', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    await expect(fetchRouteNotices({ company: 'kmb', route: '  ' })).resolves.toEqual([])
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
