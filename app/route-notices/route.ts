import { NextRequest } from 'next/server'

import { fetchJson } from '@/lib/eta/http'
import {
  buildKmbRouteNoticesUpstreamUrl,
  isValidRouteNoticeRoute,
  normalizeRouteNoticeCompany,
  parseKmbRouteNoticesPayload,
} from '@/lib/eta/route-notices'

/**
 * Same-origin proxy for bus-company route notices.
 *
 * The KMB/LWB notice endpoint (app.kmb.hk/app1933/init_notice.php?route=)
 * returns JSON without Access-Control-Allow-Origin, so a direct browser fetch
 * is blocked by CORS. Proxying it here keeps the client direct-fetch shaped
 * without adding a third-party browser host or leaking the request across
 * origins. The route input is validated and only ever appended to the fixed
 * upstream URL, so this cannot be used as an open proxy.
 */

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const route = params.get('route') ?? ''
  if (!isValidRouteNoticeRoute(route)) {
    return Response.json({ error: 'Invalid route' }, { status: 400 })
  }
  const rawCompany = params.get('company')
  const company = rawCompany === null ? 'kmb' : normalizeRouteNoticeCompany(rawCompany)
  if (!company) {
    return Response.json({ error: 'Unsupported company' }, { status: 400 })
  }

  try {
    const payload = await fetchJson<unknown>(buildKmbRouteNoticesUpstreamUrl(route), {
      timeoutMs: 10_000,
      cache: 'no-store',
      signal: request.signal,
    })
    const notices = parseKmbRouteNoticesPayload(payload)
    return Response.json(
      { notices },
      {
        headers: {
          'cache-control': 'public, max-age=300, stale-while-revalidate=600',
        },
      }
    )
  } catch {
    return Response.json({ error: 'Unable to load route notices' }, { status: 502 })
  }
}
