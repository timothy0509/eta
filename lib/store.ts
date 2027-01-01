'use client'

import type { JointRouteInfoOperator, SubView, TransportMode, UiLanguage } from '@/lib/eta/types'
import {
  DEFAULT_STOP_ORDER_COMPANY,
  normalizeStopOrderCompany,
  type StopOrderCompany,
} from '@/lib/eta/companies'
import { clampNearbyRadiusKm, NEARBY_RADIUS_DEFAULT_KM } from '@/lib/eta/nearby-radius'
import { clampTimetableDetail, TIMETABLE_DETAIL_DEFAULT } from '@/lib/eta/timetable-detail'
import {
  collectViewStopIds,
  createViewEntry,
  type BoardView,
  type ViewDisplayMode,
  type ViewEntry,
} from '@/lib/eta/views'
import { create } from 'zustand'
import type { StateCreator } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

export type { BoardView, ViewEntry }

// Ephemeral nav slice: current mode plus subView. Never persisted, so a
// shared link can only reach it through URL hydrate, never through storage.
type NavSlice = {
  mode: TransportMode
  subView: SubView

  setMode: (mode: TransportMode) => void
  setSubView: (subView: SubView) => void
}

// Persisted prefs slice: language, refresh interval and nearby radius,
// plus the user's Views boards. Field names stay backward compatible.
type PrefsSlice = {
  lang: UiLanguage
  autoRefreshSeconds: number
  nearbyRadiusKm: number
  timetableDetail: number
  /** Route details shown for jointly operated KMB+CTB routes. */
  jointRouteInfoOperator: JointRouteInfoOperator
  /** Company whose stops sort first in the stop search list. Null means no preference. */
  preferredStopCompany: StopOrderCompany | null

  views: BoardView[]
  activeViewId: string | null

  setLang: (lang: UiLanguage) => void
  setAutoRefreshSeconds: (seconds: number) => void
  setNearbyRadiusKm: (km: number) => void
  setTimetableDetail: (detail: number) => void
  setJointRouteInfoOperator: (operator: JointRouteInfoOperator) => void
  setPreferredStopCompany: (company: StopOrderCompany | null) => void
  /** Restore display and update prefs to defaults. Saved data is untouched. */
  resetPrefs: () => void

  createView: (name: string) => string | null
  renameView: (id: string, name: string) => void
  deleteView: (id: string) => void
  setActiveViewId: (id: string | null) => void
  updateViewSettings: (
    id: string,
    settings: {
      displayMode?: ViewDisplayMode
      /** Null clears the saved stop order. */
      stopOrder?: string[] | null
    }
  ) => void
  addViewEntry: (viewId: string, entry: ViewEntry) => void
  removeViewEntry: (viewId: string, entryId: string) => void
  reorderViewEntries: (viewId: string, entryIds: string[]) => void
  clearViews: () => void
  /**
   * Replace the whole Views list, used by file import. Entries that fail
   * validation are dropped.
   */
  replaceViews: (items: unknown) => void
}

type AppState = NavSlice & PrefsSlice

const createId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).slice(2, 10)
}

function isImportableViewEntry(item: unknown): item is ViewEntry {
  if (typeof item !== 'object' || item === null) return false
  const candidate = item as Record<string, unknown>
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) return false
  if (
    !Array.isArray(candidate.stopIds) ||
    candidate.stopIds.length === 0 ||
    !candidate.stopIds.every((stopId) => typeof stopId === 'string' && stopId.trim())
  ) {
    return false
  }
  if (candidate.title !== undefined && typeof candidate.title !== 'string') return false
  if (candidate.route !== undefined && typeof candidate.route !== 'string') return false
  if (candidate.entries !== undefined) {
    if (!Array.isArray(candidate.entries)) return false
    for (const entry of candidate.entries) {
      if (typeof entry !== 'object' || entry === null) return false
      const variantKey = (entry as Record<string, unknown>).variantKey
      if (typeof variantKey !== 'string' || !variantKey.trim()) return false
    }
  }
  return true
}

function isImportableView(
  item: unknown
): item is Omit<BoardView, 'entries'> & { entries: unknown[] } {
  if (typeof item !== 'object' || item === null) return false
  const candidate = item as Record<string, unknown>
  return (
    typeof candidate.id === 'string' &&
    candidate.id.trim().length > 0 &&
    typeof candidate.name === 'string' &&
    candidate.name.trim().length > 0 &&
    Array.isArray(candidate.entries)
  )
}

function sanitizeViews(items: unknown): BoardView[] {
  if (!Array.isArray(items)) return []
  const seenViewIds = new Set<string>()
  const views: BoardView[] = []
  for (const item of items) {
    if (!isImportableView(item)) continue
    const baseId = item.id.trim()
    let viewId = baseId
    let suffix = 2
    while (seenViewIds.has(viewId)) {
      viewId = `${baseId}-${suffix}`
      suffix += 1
    }
    seenViewIds.add(viewId)

    const seenEntryIds = new Set<string>()
    const entries: ViewEntry[] = []
    for (const rawEntry of item.entries) {
      if (!isImportableViewEntry(rawEntry)) continue
      const entry = createViewEntry(rawEntry)
      if (!entry || seenEntryIds.has(entry.id)) continue
      seenEntryIds.add(entry.id)
      entries.push(entry)
    }
    const displayMode: ViewDisplayMode | undefined =
      item.displayMode === 'flat' ? 'flat' : item.displayMode === 'grouped' ? 'grouped' : undefined
    const stopOrder = Array.isArray(item.stopOrder)
      ? item.stopOrder.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : undefined
    views.push({
      id: viewId,
      name: item.name.trim(),
      entries,
      ...(displayMode ? { displayMode } : {}),
      ...(stopOrder ? { stopOrder } : {}),
    })
  }
  return views
}

function migrateLegacyFavoritesToViews(state: Record<string, unknown> | undefined): BoardView[] {
  const favorites = Array.isArray(state?.favorites) ? state.favorites : []
  const groups = Array.isArray(state?.favoritesGroups) ? state.favoritesGroups : []
  const groupNames = new Map<string, string>()
  for (const rawGroup of groups) {
    if (typeof rawGroup !== 'object' || rawGroup === null) continue
    const group = rawGroup as Record<string, unknown>
    if (typeof group.id !== 'string' || typeof group.name !== 'string') continue
    const name = group.name.trim()
    if (name) groupNames.set(group.id, name)
  }

  const entriesByGroup = new Map<string | null, ViewEntry[]>()
  const pushEntry = (groupId: string | null, entry: ViewEntry) => {
    const list = entriesByGroup.get(groupId) ?? []
    if (!list.some((existing) => existing.id === entry.id)) list.push(entry)
    entriesByGroup.set(groupId, list)
  }

  for (const rawFavorite of favorites) {
    if (typeof rawFavorite !== 'object' || rawFavorite === null) continue
    const favorite = rawFavorite as Record<string, unknown>
    if (favorite.mode !== 'kmb') continue
    if (favorite.type === 'route' || typeof favorite.query === 'string') continue

    const rawStopIds =
      typeof favorite.stopId === 'string'
        ? [favorite.stopId]
        : Array.isArray(favorite.stopIds)
          ? favorite.stopIds.filter((id): id is string => typeof id === 'string')
          : []
    const entries = Array.isArray(favorite.entries)
      ? favorite.entries
          .map((entry) =>
            typeof entry === 'object' &&
            entry !== null &&
            typeof (entry as Record<string, unknown>).variantKey === 'string'
              ? { variantKey: String((entry as Record<string, unknown>).variantKey) }
              : null
          )
          .filter((entry): entry is { variantKey: string } => entry !== null)
      : undefined

    const entry = createViewEntry({
      stopIds: rawStopIds,
      title: typeof favorite.title === 'string' ? favorite.title : undefined,
      route: typeof favorite.route === 'string' ? favorite.route : undefined,
      entries,
    })
    if (!entry) continue

    const rawGroupId = typeof favorite.groupId === 'string' ? favorite.groupId : null
    const groupId = rawGroupId && groupNames.has(rawGroupId) ? rawGroupId : null
    pushEntry(groupId, entry)
  }

  const views: BoardView[] = []
  for (const [groupId, name] of groupNames) {
    const entries = entriesByGroup.get(groupId)
    if (!entries?.length) continue
    views.push({ id: `migrated-${groupId}`, name, entries })
  }
  const ungrouped = entriesByGroup.get(null)
  if (ungrouped?.length) {
    views.push({ id: 'migrated-saved-stops', name: 'Saved stops', entries: ungrouped })
  }
  return views
}

const createNavSlice: StateCreator<AppState, [], [], NavSlice> = (set) => ({
  mode: 'kmb',
  subView: 'stops',

  setMode: (mode) => set({ mode }),
  setSubView: (subView) => set({ subView }),
})

const createPrefsSlice: StateCreator<AppState, [], [], PrefsSlice> = (set) => ({
  lang: 'tc',
  autoRefreshSeconds: 60,
  nearbyRadiusKm: NEARBY_RADIUS_DEFAULT_KM,
  timetableDetail: TIMETABLE_DETAIL_DEFAULT,
  jointRouteInfoOperator: 'kmb',
  preferredStopCompany: DEFAULT_STOP_ORDER_COMPANY,

  views: [],
  activeViewId: null,

  setLang: (lang) => set({ lang }),
  setAutoRefreshSeconds: (seconds) => set({ autoRefreshSeconds: seconds }),
  setNearbyRadiusKm: (km) => set({ nearbyRadiusKm: clampNearbyRadiusKm(km) }),
  setTimetableDetail: (detail) => set({ timetableDetail: clampTimetableDetail(detail) }),
  setJointRouteInfoOperator: (operator) => set({ jointRouteInfoOperator: operator }),
  setPreferredStopCompany: (company) =>
    set({
      preferredStopCompany: company === null ? null : normalizeStopOrderCompany(company),
    }),
  resetPrefs: () =>
    set({
      lang: 'tc',
      autoRefreshSeconds: 60,
      nearbyRadiusKm: NEARBY_RADIUS_DEFAULT_KM,
      timetableDetail: TIMETABLE_DETAIL_DEFAULT,
      jointRouteInfoOperator: 'kmb',
      preferredStopCompany: DEFAULT_STOP_ORDER_COMPANY,
    }),

  createView: (name) => {
    const trimmed = name.trim()
    if (!trimmed) return null
    const id = createId()
    set((state) => ({
      views: [...state.views, { id, name: trimmed, entries: [] }],
      activeViewId: id,
    }))
    return id
  },

  renameView: (id, name) =>
    set((state) => {
      const trimmed = name.trim()
      if (!trimmed) return state
      return {
        views: state.views.map((view) => (view.id === id ? { ...view, name: trimmed } : view)),
      }
    }),

  deleteView: (id) =>
    set((state) => {
      const index = state.views.findIndex((view) => view.id === id)
      if (index === -1) return state
      const views = state.views.filter((view) => view.id !== id)
      const activeViewId =
        state.activeViewId === id
          ? (views[Math.min(index, views.length - 1)]?.id ?? null)
          : state.activeViewId
      return { views, activeViewId }
    }),

  setActiveViewId: (id) =>
    set((state) => ({
      activeViewId: id !== null && state.views.some((view) => view.id === id) ? id : null,
    })),

  updateViewSettings: (id, settings) =>
    set((state) => ({
      views: state.views.map((view) => {
        if (view.id !== id) return view
        const next: BoardView = { ...view }
        if (settings.displayMode) next.displayMode = settings.displayMode
        if (settings.stopOrder !== undefined) {
          if (settings.stopOrder === null) {
            delete next.stopOrder
          } else {
            const seen = new Set<string>()
            const order: string[] = []
            for (const raw of settings.stopOrder) {
              const stopId = String(raw ?? '').trim()
              if (!stopId || seen.has(stopId)) continue
              seen.add(stopId)
              order.push(stopId)
            }
            next.stopOrder = order
          }
        }
        return next
      }),
    })),

  addViewEntry: (viewId, entry) =>
    set((state) => {
      const normalized = createViewEntry(entry)
      if (!normalized) return state
      return {
        views: state.views.map((view) => {
          if (view.id !== viewId) return view
          const existingIndex = view.entries.findIndex((item) => item.id === normalized.id)
          const entries =
            existingIndex === -1
              ? [...view.entries, normalized]
              : view.entries.map((item, index) => (index === existingIndex ? normalized : item))
          return { ...view, entries }
        }),
      }
    }),

  removeViewEntry: (viewId, entryId) =>
    set((state) => ({
      views: state.views.map((view) =>
        view.id === viewId
          ? { ...view, entries: view.entries.filter((entry) => entry.id !== entryId) }
          : view
      ),
    })),

  reorderViewEntries: (viewId, entryIds) =>
    set((state) => ({
      views: state.views.map((view) => {
        if (view.id !== viewId) return view
        const order = new Map<string, number>()
        entryIds.forEach((id, index) => {
          if (!order.has(id)) order.set(id, index)
        })
        const entries = [...view.entries].sort((a, b) => {
          const aIndex = order.get(a.id) ?? entryIds.length
          const bIndex = order.get(b.id) ?? entryIds.length
          return aIndex - bIndex
        })
        return { ...view, entries, stopOrder: collectViewStopIds(entries) }
      }),
    })),

  clearViews: () => set({ views: [], activeViewId: null }),

  replaceViews: (items) =>
    set((state) => {
      if (!Array.isArray(items)) return state
      const views = sanitizeViews(items)
      const activeViewId = views.some((view) => view.id === state.activeViewId)
        ? state.activeViewId
        : (views[0]?.id ?? null)
      return { views, activeViewId }
    }),
})

// v4 persisted nav (mode, subView) alongside prefs. Carry those forward
// once so the upgrade keeps the current view, then v5 writes omit nav
// through partialize below. v6 adds the persisted nearby radius; older
// entries fall back to the default and out-of-range values are clamped
// back into the slider band. v7 drops the route filter mode: the
// simple/advanced split is gone, one filter covers both. v8 adds the
// timetable detail level. v9 adds the joint route-info operator preference.
// v10 adds the preferred stop-order company. v11 replaces Favorites and
// Recents with Views: old KMB stop favorites become route-stop entries in
// a migrated View, while saved bus routes, MTR and LRT favorites are dropped.
export function migratePersistedState(persistedState: unknown) {
  const state = persistedState as Partial<AppState> | undefined
  const rawState = persistedState as Record<string, unknown> | undefined
  const storedStopCompany = state?.preferredStopCompany
  const preferredStopCompany =
    storedStopCompany === null
      ? null
      : (normalizeStopOrderCompany(storedStopCompany) ?? DEFAULT_STOP_ORDER_COMPANY)

  const views = Array.isArray(rawState?.views)
    ? sanitizeViews(rawState.views)
    : migrateLegacyFavoritesToViews(rawState)
  const storedActiveViewId =
    typeof rawState?.activeViewId === 'string' ? rawState.activeViewId : null
  const activeViewId = views.some((view) => view.id === storedActiveViewId)
    ? storedActiveViewId
    : (views[0]?.id ?? null)

  const storedSubView = state?.subView as string | undefined
  const subView: SubView =
    storedSubView === 'saved' ? 'views' : ((storedSubView ?? 'stops') as SubView)

  return {
    mode: state?.mode ?? 'kmb',
    subView,
    lang: state?.lang ?? 'tc',
    autoRefreshSeconds: state?.autoRefreshSeconds ?? 60,
    nearbyRadiusKm:
      typeof state?.nearbyRadiusKm === 'number'
        ? clampNearbyRadiusKm(state.nearbyRadiusKm)
        : NEARBY_RADIUS_DEFAULT_KM,
    timetableDetail:
      typeof state?.timetableDetail === 'number'
        ? clampTimetableDetail(state.timetableDetail)
        : TIMETABLE_DETAIL_DEFAULT,
    jointRouteInfoOperator: state?.jointRouteInfoOperator === 'ctb' ? 'ctb' : 'kmb',
    preferredStopCompany,
    views,
    activeViewId,
  }
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get, api) => ({
      ...createNavSlice(set, get, api),
      ...createPrefsSlice(set, get, api),
    }),
    {
      name: 'hk-eta',
      version: 11,
      // Direct persist write. The previous 300 ms debounced localStorage
      // wrapper plus beforeunload flush could lose the last write on
      // mobile, where beforeunload often never fires. Zustand now writes
      // synchronously on every set, which mobile browsers persist
      // reliably without a flush hook.
      storage: createJSONStorage(() => localStorage),
      migrate: (persistedState) => migratePersistedState(persistedState),
      partialize: (state) => ({
        lang: state.lang,
        autoRefreshSeconds: state.autoRefreshSeconds,
        nearbyRadiusKm: state.nearbyRadiusKm,
        timetableDetail: state.timetableDetail,
        jointRouteInfoOperator: state.jointRouteInfoOperator,
        preferredStopCompany: state.preferredStopCompany,
        views: state.views,
        activeViewId: state.activeViewId,
      }),
    }
  )
)
