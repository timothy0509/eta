import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { GET } from './route'

function request(query: string): NextRequest {
  return {
    nextUrl: new URL(`http://localhost/route-notices${query}`),
    signal: new AbortController().signal,
  } as NextRequest
}

describe('GET /route-notices', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('rejects missing or malformed route numbers without calling upstream', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    for (const query of ['', '?route=', '?route=1A%2F..%2F', '?route=1A%3Fx']) {
      const response = await GET(request(query))
      expect(response.status).toBe(400)
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('rejects unsupported companies', async () => {
    const response = await GET(request('?company=ctb&route=1'))
    expect(response.status).toBe(400)
  })

  it('proxies and parses KMB-family notices with cache headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          list: [
            {
              index: 'LCK2611-006',
              en: 'Bus Stop Temporary Relocation',
              tc: '巴士站暫時遷移',
              sc: '巴士站暂时迁移',
              url: 'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )

    const response = await GET(request('?company=lwb&route=a31'))

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://app.kmb.hk/app1933/init_notice.php?route=A31',
      expect.anything()
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('max-age=300')
    await expect(response.json()).resolves.toEqual({
      notices: [
        {
          id: 'LCK2611-006',
          title: {
            en: 'Bus Stop Temporary Relocation',
            tc: '巴士站暫時遷移',
            sc: '巴士站暂时迁移',
          },
          url: 'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf',
        },
      ],
    })
  })

  it('caches repeated requests for the same route', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify({ list: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
    )

    const first = await GET(request('?company=kmb&route=N216'))
    const second = await GET(request('?company=kmb&route=N216'))

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('returns 502 when the upstream notice feed fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('upstream down'))
    const response = await GET(request('?company=kmb&route=1A'))
    expect(response.status).toBe(502)
  })
})
