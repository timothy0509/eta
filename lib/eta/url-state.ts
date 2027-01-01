import type { SubView, TransportMode, UiLanguage } from '@/lib/eta/types'
import type { StopSelectionItem } from '@/lib/eta/stop-selection'

const SUB_VIEWS = new Set<SubView>(['routes', 'stops', 'nearby', 'views', 'settings'])

export type KmbQuerySummary =
  | {
      mode: 'stop'
      stopId: string
    }
  | {
      mode: 'stops'
      stopIds: string[]
    }
  | {
      mode: 'contains'
      query: string
    }

export type UrlEncodeInput = {
  mode: TransportMode
  subView: SubView
  lang: UiLanguage
  autoRefreshSeconds: number
  // Prefs (lang, autoRefreshSeconds) are nav-only by default: encode omits
  // them unless an explicit Share passes includePrefs. Hydrate must apply
  // nav without writing into prefs so a shared link never overwrites saved
  // lang or refresh.
  includePrefs?: boolean
  kmb?: {
    query: KmbQuerySummary | null
    routeFilter?: {
      routes?: string
      entries?: { variantKey: string }[]
    } | null
  } | null
  mtr?: {
    sta: string | null
  } | null
  lrt?: {
    stationId: string | null
  } | null
}

export type UrlDecodeResult = {
  state: {
    mode?: TransportMode
    subView?: SubView
    // Legacy prefs fields stay on the type so existing consumers compile
    // unchanged, but decode never populates them: hydrate applies nav only
    // so a shared link never overwrites saved lang or refresh.
    lang?: UiLanguage
    autoRefreshSeconds?: number
  }
  selectedItem: StopSelectionItem | null
}

const DEFAULTS = {
  mode: 'kmb' as TransportMode,
  subView: 'stops' as SubView,
  lang: 'tc' as UiLanguage,
  autoRefreshSeconds: 60,
}

function parseTransportMode(value: string | null): TransportMode | null {
  if (value === 'kmb' || value === 'mtr' || value === 'lrt') return value
  return null
}

function parseSubView(value: string | null): SubView | null {
  // Old shared links used `saved` for the tab that is now Views.
  if (value === 'saved') return 'views'
  if (value && SUB_VIEWS.has(value as SubView)) return value as SubView
  return null
}

function parseCommaList(value: string | null): string[] {
  if (!value) return []
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function normalizeVariantKeys(entries: string[]): string[] {
  return entries
    .map((entry) => {
      if (!entry) return ''
      const parts = entry.split('|')
      // 3-part legacy (route|bound|st, assumed kmb), 4-part family
      // (co|route|bound|st, any region), or 5-part with gtfsId region scope.
      if (parts.length === 3) return `kmb|${entry}`
      if (parts.length === 4 || parts.length === 5) return entry
      // Invalid format: ensure this entry is filtered out
      return ''
    })
    .filter(Boolean)
}

function buildKmbSelectedItem(input: {
  query: KmbQuerySummary
  route?: string | null
  entries?: { variantKey: string }[] | null
}): StopSelectionItem {
  const queryToken =
    input.query.mode === 'stop'
      ? input.query.stopId
      : input.query.mode === 'stops'
        ? input.query.stopIds.join(',')
        : input.query.query

  const entries = (input.entries ?? []).filter((entry) => entry.variantKey)
  const routeToken = entries.length
    ? entries.map((entry) => entry.variantKey).join(',')
    : (input.route ?? '')

  const idSuffix = routeToken ? `:${routeToken}` : ':all'
  const id = `url:kmb:${input.query.mode}:${queryToken}${idSuffix}`

  const base = {
    id,
    mode: 'kmb' as const,
    title: 'Shared search',
    entries,
    route: input.route ?? undefined,
  }

  if (input.query.mode === 'stop') {
    return {
      ...base,
      stopId: input.query.stopId,
    }
  }

  if (input.query.mode === 'stops') {
    return {
      ...base,
      stopIds: input.query.stopIds,
    }
  }

  return {
    ...base,
    query: input.query.query,
  }
}

export function decodeUrlState(search: string): UrlDecodeResult {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)

  const explicitMode = parseTransportMode(params.get('m'))
  const subView = parseSubView(params.get('v'))
  // Legacy prefs keys (l, ar, and the removed rfm mode flag) are
  // intentionally not applied: hydrate applies nav only so a shared link
  // never overwrites saved lang or refresh. Unknown keys are ignored, gaps
  // fall back to defaults at the call site.

  const kmbMode = params.get('km')
  const kmbRoute = params.get('kr')
  const kmbEntries = normalizeVariantKeys(parseCommaList(params.get('ke'))).map((variantKey) => ({
    variantKey,
  }))

  let kmbQuery: KmbQuerySummary | null = null
  if (kmbMode === 'stop') {
    const stopId = params.get('ks')
    if (stopId) kmbQuery = { mode: 'stop', stopId }
  } else if (kmbMode === 'stops') {
    const stopIds = parseCommaList(params.get('kss'))
    if (stopIds.length) kmbQuery = { mode: 'stops', stopIds }
  } else if (kmbMode === 'contains') {
    const query = params.get('kq')
    if (query) kmbQuery = { mode: 'contains', query }
  }

  const mtrSta = params.get('ms')
  const lrtStationId = params.get('ls')

  const inferredMode: TransportMode | null =
    explicitMode ?? (mtrSta ? 'mtr' : lrtStationId ? 'lrt' : kmbQuery ? 'kmb' : null)

  const state: UrlDecodeResult['state'] = {}
  if (inferredMode) state.mode = inferredMode
  if (subView) state.subView = subView

  let selectedItem: StopSelectionItem | null = null

  if (inferredMode === 'kmb' && kmbQuery) {
    selectedItem = buildKmbSelectedItem({
      query: kmbQuery,
      route: kmbRoute,
      entries: kmbEntries,
    })
  } else if (inferredMode === 'mtr' && mtrSta) {
    selectedItem = {
      id: `url:mtr:${mtrSta}`,
      mode: 'mtr',
      title: 'Shared search',
      line: '',
      sta: mtrSta,
    }
  } else if (inferredMode === 'lrt' && lrtStationId) {
    selectedItem = {
      id: `url:lrt:${lrtStationId}`,
      mode: 'lrt',
      title: 'Shared search',
      stationId: lrtStationId,
    }
  }

  return { state, selectedItem }
}

export function encodeUrlState(input: UrlEncodeInput): string {
  const params = new URLSearchParams()

  if (input.mode !== DEFAULTS.mode) params.set('m', input.mode)
  if (input.subView !== DEFAULTS.subView) params.set('v', input.subView)
  // Nav-only by default. Prefs travel only on explicit Share so a shared
  // link never overwrites the recipient's saved lang or refresh.
  // Legacy l, ar and rfm keys are ignored on decode.
  if (input.includePrefs) {
    if (input.lang !== DEFAULTS.lang) params.set('l', input.lang)
    if (input.autoRefreshSeconds !== DEFAULTS.autoRefreshSeconds) {
      params.set('ar', String(input.autoRefreshSeconds))
    }
  }

  if (input.mode === 'kmb' && input.kmb?.query) {
    const { query, routeFilter } = input.kmb
    params.set('km', query.mode)
    if (query.mode === 'stop') {
      params.set('ks', query.stopId)
    } else if (query.mode === 'stops') {
      if (query.stopIds.length) params.set('kss', query.stopIds.join(','))
    } else if (query.mode === 'contains') {
      if (query.query) params.set('kq', query.query)
    }

    const entries = routeFilter?.entries ?? []
    if (entries.length) {
      const normalized = entries.map((entry) => {
        const key = entry.variantKey
        if (!key) return ''
        const parts = key.split('|')
        // Compact 5-part scoped keys to 4-part family only when the scope
        // is empty (legacy shape); scoped keys keep their gtfsId segment
        // so the shared link selects the same region.
        if (parts.length === 5 && !parts[4]) return parts.slice(0, 4).join('|')
        return key
      })
      const compact = normalized.filter(Boolean).join(',')
      if (compact) params.set('ke', compact)
    }
    const routes = routeFilter?.routes?.trim()
    if (routes) params.set('kr', routes)
  }

  if (input.mode === 'mtr' && input.mtr?.sta) {
    params.set('ms', input.mtr.sta)
  }

  if (input.mode === 'lrt' && input.lrt?.stationId) {
    params.set('ls', input.lrt.stationId)
  }

  return params.toString()
}
