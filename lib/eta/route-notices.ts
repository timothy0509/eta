import { fetchJson } from '@/lib/eta/http'

/**
 * Route-level passenger notices published by bus companies.
 *
 * KMB and LWB share one upstream notice feed. It returns JSON but omits CORS
 * headers, so browsers cannot call it directly; the app's `/route-notices`
 * route handler proxies it on the same origin. Only KMB-family routes have a
 * provider today, so other operators render no notice section.
 */
export type RouteNoticeCompany = 'kmb' | 'lwb'

export type RouteNoticeText = {
  en: string
  tc: string
  sc: string
}

export type RouteNotice = {
  id: string
  title: RouteNoticeText
  url: string
}

const KMB_ROUTE_NOTICES_UPSTREAM = 'https://app.kmb.hk/app1933/init_notice.php?route='

// Notice links come from the KMB/LWB notice feed. Keep them on company hosts
// so a malformed or tampered upstream row cannot present an off-site link as
// an official notice.
const ALLOWED_NOTICE_HOSTS = new Set(['app.kmb.hk', 'kmb.hk', 'www.kmb.hk', 'lwb.hk', 'www.lwb.hk'])

export function normalizeRouteNoticeCompany(value: unknown): RouteNoticeCompany | null {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase()
  return normalized === 'kmb' || normalized === 'lwb' ? normalized : null
}

/**
 * Pick the first operator on a route that publishes route notices. Joint
 * KMB/LWB/CTB routes still show KMB-family notices; CTB/NLB/GMB-only routes
 * return null until those operators get a provider.
 */
export function pickRouteNoticeCompany(entry: {
  co?: unknown
  operators?: readonly unknown[]
}): RouteNoticeCompany | null {
  const candidates = [entry.co, ...(entry.operators ?? [])]
  for (const candidate of candidates) {
    const company = normalizeRouteNoticeCompany(candidate)
    if (company) return company
  }
  return null
}

export function normalizeRouteNumber(route: unknown): string {
  return String(route ?? '')
    .trim()
    .toUpperCase()
}

/** Same-origin proxy URL used by the browser. */
export function buildRouteNoticesProxyUrl(params: {
  company: RouteNoticeCompany
  route: string
}): string {
  const query = new URLSearchParams({
    company: params.company,
    route: normalizeRouteNumber(params.route),
  })
  return `/route-notices?${query.toString()}`
}

/** Upstream KMB/LWB JSON endpoint; server-side only. */
export function buildKmbRouteNoticesUpstreamUrl(route: string): string {
  return `${KMB_ROUTE_NOTICES_UPSTREAM}${encodeURIComponent(normalizeRouteNumber(route))}`
}

export function isValidRouteNoticeRoute(route: string): boolean {
  const normalized = normalizeRouteNumber(route)
  return (
    normalized.length > 0 && normalized.length <= 16 && /^[A-Z0-9][A-Z0-9 -]*$/.test(normalized)
  )
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function sanitizeNoticeUrl(value: unknown): string {
  const raw = cleanText(value)
  if (!raw) return ''
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || !ALLOWED_NOTICE_HOSTS.has(url.hostname.toLowerCase())) {
      return ''
    }
    return url.toString()
  } catch {
    return ''
  }
}

function mapLocalizedTitle(raw: {
  en?: unknown
  tc?: unknown
  sc?: unknown
}): RouteNoticeText | null {
  const en = cleanText(raw.en)
  const tc = cleanText(raw.tc)
  const sc = cleanText(raw.sc)
  if (!en && !tc && !sc) return null
  return {
    en: en || tc || sc,
    tc: tc || en || sc,
    sc: sc || tc || en,
  }
}

/**
 * Validate a normalized notice list (the proxy response shape) so malformed
 * or unsafe entries never reach the UI.
 */
export function parseRouteNoticesPayload(payload: unknown): RouteNotice[] {
  if (typeof payload !== 'object' || payload === null) return []
  const rawNotices = (payload as { notices?: unknown }).notices
  if (!Array.isArray(rawNotices)) return []

  const notices: RouteNotice[] = []
  const seen = new Set<string>()
  for (let index = 0; index < rawNotices.length; index += 1) {
    const raw = rawNotices[index]
    if (typeof raw !== 'object' || raw === null) continue
    const candidate = raw as {
      id?: unknown
      title?: { en?: unknown; tc?: unknown; sc?: unknown }
      url?: unknown
    }
    const title = mapLocalizedTitle(candidate.title ?? {})
    if (!title) continue
    const url = sanitizeNoticeUrl(candidate.url)
    const id = cleanText(candidate.id) || url || `${title.en}:${index}`
    if (seen.has(id)) continue
    seen.add(id)
    notices.push({ id, title, url })
  }
  return notices
}

/**
 * Parse the raw KMB/LWB notice feed:
 *   { list: [{ index, tc, en, sc, url, imp }] }
 */
export function parseKmbRouteNoticesPayload(payload: unknown): RouteNotice[] {
  if (typeof payload !== 'object' || payload === null) return []
  const rawList = (payload as { list?: unknown }).list
  if (!Array.isArray(rawList)) return []

  const notices: RouteNotice[] = []
  const seen = new Set<string>()
  for (let index = 0; index < rawList.length; index += 1) {
    const raw = rawList[index]
    if (typeof raw !== 'object' || raw === null) continue
    const candidate = raw as {
      index?: unknown
      en?: unknown
      tc?: unknown
      sc?: unknown
      url?: unknown
    }
    const title = mapLocalizedTitle(candidate)
    if (!title) continue
    const url = sanitizeNoticeUrl(candidate.url)
    const id = cleanText(candidate.index) || url || `${title.en}:${index}`
    if (seen.has(id)) continue
    seen.add(id)
    notices.push({ id, title, url })
  }
  return notices
}

export async function fetchRouteNotices(
  params: { company: RouteNoticeCompany; route: string },
  options?: { signal?: AbortSignal }
): Promise<RouteNotice[]> {
  const route = normalizeRouteNumber(params.route)
  if (!route) return []
  const payload = await fetchJson<unknown>(
    buildRouteNoticesProxyUrl({ company: params.company, route }),
    {
      signal: options?.signal,
      timeoutMs: 9_000,
      retries: 0,
    }
  )
  return parseRouteNoticesPayload(payload)
}
