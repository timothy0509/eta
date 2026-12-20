import { describe, expect, it, beforeEach } from 'vitest'
import { create } from 'zustand'
import type { FavoritesItem, FavoritesGroup } from './store'
import {
  capFavorites,
  FAVORITES_LIMIT,
  migratePersistedState,
  normalizeFavoriteId,
  useAppStore,
} from './store'

// Create a test store without persist middleware
type AppState = {
  mode: 'kmb' | 'mtr' | 'lrt'
  lang: 'en' | 'tc' | 'sc'
  favorites: FavoritesItem[]
  favoritesGroups: FavoritesGroup[]
  recents: Array<FavoritesItem & { at: number }>
  addFavorite: (item: FavoritesItem) => void
  removeFavorite: (id: string) => void
  toggleFavoritePin: (id: string) => void
  moveFavorite: (id: string, direction: 'up' | 'down') => void
  reorderFavorites: (newOrder: FavoritesItem[]) => void
  addFavoriteGroup: (name: string) => void
  renameFavoriteGroup: (id: string, name: string) => void
  deleteFavoriteGroup: (id: string) => void
  assignFavoriteGroup: (favoriteId: string, groupId: string | null) => void
  clearRecents: () => void
}

const createId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).slice(2, 10)
}

const withFavoriteMeta = (item: FavoritesItem): FavoritesItem => ({
  ...item,
  pinned: item.pinned ?? false,
  groupId: item.groupId ?? null,
})

const createTestStore = () =>
  create<AppState>((set) => ({
    mode: 'kmb',
    lang: 'tc',
    favorites: [],
    favoritesGroups: [],
    recents: [],

    addFavorite: (item) =>
      set((state) => {
        if (state.favorites.some((f) => f.id === item.id)) return state
        return { favorites: [withFavoriteMeta(item), ...state.favorites] }
      }),

    removeFavorite: (id) =>
      set((state) => ({
        favorites: state.favorites.filter((f) => f.id !== id),
      })),

    toggleFavoritePin: (id) =>
      set((state) => {
        const favorites = [...state.favorites]
        const index = favorites.findIndex((f) => f.id === id)
        if (index === -1) return state

        const current = favorites[index]
        const nextPinned = !current.pinned
        const updated = { ...current, pinned: nextPinned }
        favorites.splice(index, 1)

        if (nextPinned) {
          favorites.unshift(updated)
        } else {
          let insertIndex = 0
          while (insertIndex < favorites.length && favorites[insertIndex].pinned) {
            insertIndex += 1
          }
          favorites.splice(insertIndex, 0, updated)
        }

        return { favorites }
      }),

    moveFavorite: (id, direction) =>
      set((state) => {
        const favorites = [...state.favorites]
        const index = favorites.findIndex((f) => f.id === id)
        if (index === -1) return state

        const targetIndex = direction === 'up' ? index - 1 : index + 1
        if (targetIndex < 0 || targetIndex >= favorites.length) return state
        if (Boolean(favorites[index].pinned) !== Boolean(favorites[targetIndex].pinned)) {
          return state
        }

        const [moved] = favorites.splice(index, 1)
        favorites.splice(targetIndex, 0, moved)
        return { favorites }
      }),

    reorderFavorites: (newOrder) =>
      set(() => {
        const pinned = newOrder.filter((f) => f.pinned)
        const unpinned = newOrder.filter((f) => !f.pinned)
        return { favorites: [...pinned, ...unpinned] }
      }),

    addFavoriteGroup: (name) =>
      set((state) => {
        const trimmed = name.trim()
        if (!trimmed) return state
        const group: FavoritesGroup = { id: createId(), name: trimmed }
        return { favoritesGroups: [...state.favoritesGroups, group] }
      }),

    renameFavoriteGroup: (id, name) =>
      set((state) => {
        const trimmed = name.trim()
        if (!trimmed) return state
        return {
          favoritesGroups: state.favoritesGroups.map((group) =>
            group.id === id ? { ...group, name: trimmed } : group
          ),
        }
      }),

    deleteFavoriteGroup: (id) =>
      set((state) => ({
        favorites: state.favorites.map((favorite) =>
          favorite.groupId === id ? { ...favorite, groupId: null } : favorite
        ),
        favoritesGroups: state.favoritesGroups.filter((group) => group.id !== id),
      })),

    assignFavoriteGroup: (favoriteId, groupId) =>
      set((state) => ({
        favorites: state.favorites.map((favorite) =>
          favorite.id === favoriteId ? { ...favorite, groupId: groupId ?? null } : favorite
        ),
      })),

    clearRecents: () => set({ recents: [] }),
  }))

describe('normalizeFavoriteId', () => {
  it('maps old kmb route favorite ids for LWB routes to lwb', () => {
    expect(normalizeFavoriteId('kmb:route:kmb:A31:O:1:1473')).toBe('kmb:route:lwb:A31:O:1:1473')
    expect(normalizeFavoriteId('kmb:route:kmb:1:O:1')).toBe('kmb:route:kmb:1:O:1')
  })

  it('normalizes embedded variant keys in stop filter ids', () => {
    expect(normalizeFavoriteId('kmb:S1:adv:kmb|A31|O|1|1473:1')).toBe(
      'kmb:S1:adv:lwb|A31|O|1|1473:1'
    )
    expect(normalizeFavoriteId('kmb:S1:adv:kmb|1|O|1|~kmb|A31|O|1|:1')).toBe(
      'kmb:S1:adv:kmb|1|O|1|~lwb|A31|O|1|:1'
    )
  })
})

describe('store favorites', () => {
  let store: ReturnType<typeof createTestStore>

  beforeEach(() => {
    store = createTestStore()
  })

  describe('toggleFavoritePin', () => {
    it('pins an unpinned favorite and moves it to the top', () => {
      // Add two unpinned favorites
      const item1: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
        pinned: false,
      }
      const item2: FavoritesItem = {
        id: 'fav-2',
        mode: 'mtr',
        title: 'Admiralty',
        line: 'TWL',
        sta: 'ADM',
        pinned: false,
      }

      store.getState().addFavorite(item1)
      store.getState().addFavorite(item2)

      // addFavorite prepends items, so order is [item2, item1]
      expect(store.getState().favorites[0].id).toBe('fav-2')
      expect(store.getState().favorites[1].id).toBe('fav-1')

      // Pin fav-1 (which is at index 1)
      store.getState().toggleFavoritePin('fav-1')

      const favorites = store.getState().favorites
      // After pinning fav-1, it should move to front
      expect(favorites[0].id).toBe('fav-1')
      expect(favorites[0].pinned).toBe(true)
      expect(favorites[1].id).toBe('fav-2')
      expect(favorites[1].pinned).toBe(false)
    })

    it('unpins a pinned favorite and moves it after pinned items', () => {
      // Create one pinned item
      const pinnedItem: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
        pinned: true,
      }
      store.getState().addFavorite(pinnedItem)
      expect(store.getState().favorites[0].pinned).toBe(true)

      // Unpin it
      store.getState().toggleFavoritePin('fav-1')

      // Should now be unpinned
      expect(store.getState().favorites[0].pinned).toBe(false)
    })

    it('does nothing for non-existent favorite id', () => {
      const item: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      }

      store.getState().addFavorite(item)
      store.getState().toggleFavoritePin('non-existent')

      const favorites = store.getState().favorites
      expect(favorites).toHaveLength(1)
      expect(favorites[0].id).toBe('fav-1')
    })
  })

  describe('moveFavorite', () => {
    it("moves a favorite up when direction is 'up'", () => {
      const item1: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      }
      const item2: FavoritesItem = {
        id: 'fav-2',
        mode: 'mtr',
        title: 'Admiralty',
        line: 'TWL',
        sta: 'ADM',
      }

      store.getState().addFavorite(item1)
      store.getState().addFavorite(item2)

      store.getState().moveFavorite('fav-2', 'up')

      const favorites = store.getState().favorites
      expect(favorites[0].id).toBe('fav-2')
      expect(favorites[1].id).toBe('fav-1')
    })

    it("moves a favorite down when direction is 'down'", () => {
      const item1: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      }
      const item2: FavoritesItem = {
        id: 'fav-2',
        mode: 'mtr',
        title: 'Admiralty',
        line: 'TWL',
        sta: 'ADM',
      }

      store.getState().addFavorite(item1)
      store.getState().addFavorite(item2)

      store.getState().moveFavorite('fav-1', 'down')

      const favorites = store.getState().favorites
      expect(favorites[0].id).toBe('fav-2')
      expect(favorites[1].id).toBe('fav-1')
    })

    it('does not move up when already at the top', () => {
      const item: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      }

      store.getState().addFavorite(item)
      store.getState().moveFavorite('fav-1', 'up')

      const favorites = store.getState().favorites
      expect(favorites).toHaveLength(1)
      expect(favorites[0].id).toBe('fav-1')
    })

    it('does not move down when already at the bottom', () => {
      const item: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      }

      store.getState().addFavorite(item)
      store.getState().moveFavorite('fav-1', 'down')

      const favorites = store.getState().favorites
      expect(favorites).toHaveLength(1)
      expect(favorites[0].id).toBe('fav-1')
    })

    it('does not move between pinned and unpinned items', () => {
      const pinnedItem: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
        pinned: true,
      }
      const unpinnedItem: FavoritesItem = {
        id: 'fav-2',
        mode: 'mtr',
        title: 'Admiralty',
        line: 'TWL',
        sta: 'ADM',
        pinned: false,
      }

      // addFavorite prepends, so order is: unpinnedItem, pinnedItem
      store.getState().addFavorite(pinnedItem)
      store.getState().addFavorite(unpinnedItem)

      // Try to move unpinned item (fav-2) up to pinned position
      store.getState().moveFavorite('fav-2', 'up')

      const favorites = store.getState().favorites
      // Order should remain unchanged since pinned status differs
      expect(favorites[0].id).toBe('fav-2')
      expect(favorites[1].id).toBe('fav-1')
    })

    it('does nothing for non-existent favorite id', () => {
      const item: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
      }

      store.getState().addFavorite(item)
      store.getState().moveFavorite('non-existent', 'up')

      const favorites = store.getState().favorites
      expect(favorites).toHaveLength(1)
      expect(favorites[0].id).toBe('fav-1')
    })
  })

  describe('reorderFavorites', () => {
    it('reorders favorites and keeps pinned items at the top', () => {
      const item1: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
        pinned: false,
      }
      const item2: FavoritesItem = {
        id: 'fav-2',
        mode: 'mtr',
        title: 'Admiralty',
        line: 'TWL',
        sta: 'ADM',
        pinned: true,
      }
      const item3: FavoritesItem = {
        id: 'fav-3',
        mode: 'mtr',
        title: 'Tsim Sha Tsui',
        line: 'TWL',
        sta: 'TST',
        pinned: false,
      }

      store.getState().addFavorite(item1)
      store.getState().addFavorite(item2)
      store.getState().addFavorite(item3)

      // Reorder to [item3, item2, item1] - pinned item2 should still be first
      store.getState().reorderFavorites([item3, item2, item1])

      const favorites = store.getState().favorites
      expect(favorites[0].id).toBe('fav-2')
      expect(favorites[0].pinned).toBe(true)
      expect(favorites[1].id).toBe('fav-3')
      expect(favorites[2].id).toBe('fav-1')
    })

    it('preserves the order of provided items within each pin section', () => {
      const item1: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
        pinned: true,
      }
      const item2: FavoritesItem = {
        id: 'fav-2',
        mode: 'mtr',
        title: 'Admiralty',
        line: 'TWL',
        sta: 'ADM',
        pinned: true,
      }

      store.getState().addFavorite(item1)
      store.getState().addFavorite(item2)

      // Reverse pinned order
      store.getState().reorderFavorites([item2, item1])

      const favorites = store.getState().favorites
      expect(favorites[0].id).toBe('fav-2')
      expect(favorites[1].id).toBe('fav-1')
    })
  })

  describe('addFavoriteGroup', () => {
    it('adds a new group with trimmed name', () => {
      store.getState().addFavoriteGroup('  My Group  ')

      const groups = store.getState().favoritesGroups
      expect(groups).toHaveLength(1)
      expect(groups[0].name).toBe('My Group')
      expect(groups[0].id).toBeDefined()
    })

    it('does not add group with empty name', () => {
      store.getState().addFavoriteGroup('   ')

      const groups = store.getState().favoritesGroups
      expect(groups).toHaveLength(0)
    })

    it('does not add group with empty string', () => {
      store.getState().addFavoriteGroup('')

      const groups = store.getState().favoritesGroups
      expect(groups).toHaveLength(0)
    })
  })

  describe('deleteFavoriteGroup', () => {
    it('removes the group from favoritesGroups', () => {
      store.getState().addFavoriteGroup('Group 1')
      const groupId = store.getState().favoritesGroups[0].id

      store.getState().deleteFavoriteGroup(groupId)

      const groups = store.getState().favoritesGroups
      expect(groups).toHaveLength(0)
    })

    it('removes groupId from favorites assigned to that group', () => {
      store.getState().addFavoriteGroup('My Group')
      const groupId = store.getState().favoritesGroups[0].id

      const item: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
        groupId,
      }

      store.getState().addFavorite(item)
      store.getState().deleteFavoriteGroup(groupId)

      const favorites = store.getState().favorites
      expect(favorites[0].groupId).toBeNull()
    })

    it('does not affect favorites in other groups', () => {
      store.getState().addFavoriteGroup('Group 1')
      store.getState().addFavoriteGroup('Group 2')
      const groups = store.getState().favoritesGroups
      const group1Id = groups[0].id
      const group2Id = groups[1].id

      const item: FavoritesItem = {
        id: 'fav-1',
        mode: 'mtr',
        title: 'Central',
        line: 'TWL',
        sta: 'CEN',
        groupId: group2Id,
      }

      store.getState().addFavorite(item)
      store.getState().deleteFavoriteGroup(group1Id)

      const favorites = store.getState().favorites
      expect(favorites[0].groupId).toBe(group2Id)
    })
  })
})

describe('store migration', () => {
  it('migrates v1 favorites without meta to v2 with default pinned and groupId', () => {
    const v1State = {
      favorites: [
        {
          id: 'fav-1',
          mode: 'mtr' as const,
          title: 'Central',
          line: 'TWL',
          sta: 'CEN',
          // No pinned or groupId
        },
      ],
    }

    const migrated = migratePersistedState(v1State)

    expect(migrated.favorites[0].pinned).toBe(false)
    expect(migrated.favorites[0].groupId).toBeNull()
  })

  it('preserves existing pinned and groupId values during migration', () => {
    const v1State = {
      favorites: [
        {
          id: 'fav-1',
          mode: 'mtr' as const,
          title: 'Central',
          line: 'TWL',
          sta: 'CEN',
          pinned: true,
          groupId: 'group-1',
        },
      ],
      favoritesGroups: [{ id: 'group-1', name: 'Work' }],
    }

    const migrated = migratePersistedState(v1State)

    expect(migrated.favorites[0].pinned).toBe(true)
    expect(migrated.favorites[0].groupId).toBe('group-1')
    expect(migrated.favoritesGroups).toEqual([{ id: 'group-1', name: 'Work' }])
  })

  it('preserves other state fields during migration', () => {
    const v1State = {
      mode: 'mtr' as const,
      lang: 'en' as const,
      autoRefreshSeconds: 30,
      favorites: [],
    }

    const migrated = migratePersistedState(v1State)

    expect(migrated.mode).toBe('mtr')
    expect(migrated.lang).toBe('en')
    expect(migrated.autoRefreshSeconds).toBe(30)
  })

  it('drops the removed route filter mode during migration', () => {
    const migrated = migratePersistedState({
      mode: 'kmb',
      routeFilterMode: 'advanced',
      favorites: [],
    })

    expect(migrated).not.toHaveProperty('routeFilterMode')
  })

  it('handles undefined persisted state with defaults', () => {
    const migrated = migratePersistedState(undefined)

    expect(migrated.mode).toBe('kmb')
    expect(migrated.lang).toBe('tc')
    expect(migrated.autoRefreshSeconds).toBe(60)
    expect(migrated.nearbyRadiusKm).toBe(2)
    expect(migrated.favorites).toEqual([])
    expect(migrated.favoritesGroups).toEqual([])
    expect(migrated.recents).toEqual([])
  })
})

describe('capFavorites', () => {
  const makeItem = (id: string, pinned = false): FavoritesItem => ({
    id,
    mode: 'mtr',
    title: `Station ${id}`,
    line: 'TWL',
    sta: id.toUpperCase(),
    pinned,
  })

  it('keeps lists under the limit untouched', () => {
    const favorites = [makeItem('fav-1'), makeItem('fav-2')]
    expect(capFavorites(favorites)).toBe(favorites)
  })

  it('drops oldest unpinned entries first', () => {
    const favorites: FavoritesItem[] = [makeItem('pinned-1', true)]
    for (let i = 0; i < FAVORITES_LIMIT; i += 1) {
      favorites.push(makeItem(`fav-${i}`))
    }

    const capped = capFavorites(favorites)
    expect(capped).toHaveLength(FAVORITES_LIMIT)
    // Pinned entry is newest-first at index 0, so it survives.
    expect(capped.some((f) => f.id === 'pinned-1')).toBe(true)
    // The oldest unpinned entry (last in the list) falls off.
    expect(capped.some((f) => f.id === `fav-${FAVORITES_LIMIT - 1}`)).toBe(false)
    expect(capped[0].id).toBe('pinned-1')
  })

  it('never exceeds the limit even when everything is pinned', () => {
    const favorites: FavoritesItem[] = []
    for (let i = 0; i < FAVORITES_LIMIT + 10; i += 1) {
      favorites.push(makeItem(`pinned-${i}`, true))
    }

    const capped = capFavorites(favorites)
    expect(capped).toHaveLength(FAVORITES_LIMIT)
  })

  it('preserves input order when trimming interleaved pins', () => {
    const favorites: FavoritesItem[] = [
      makeItem('new-unpinned'),
      makeItem('old-pinned', true),
      makeItem('mid-unpinned'),
    ]
    for (let i = 0; i < FAVORITES_LIMIT; i += 1) {
      favorites.push(makeItem(`tail-${i}`))
    }

    const capped = capFavorites(favorites)
    expect(capped).toHaveLength(FAVORITES_LIMIT)
    // Order is untouched: the pinned entry stays where the user put it.
    expect(capped[0].id).toBe('new-unpinned')
    expect(capped[1].id).toBe('old-pinned')
    expect(capped[1].pinned).toBe(true)
    expect(capped[2].id).toBe('mid-unpinned')
    // Oldest unpinned entries fall off first; the pinned one survives.
    expect(capped.some((f) => f.id === 'old-pinned')).toBe(true)
  })
})

describe('settings prefs', () => {
  const mtrFavorite = (id: string): FavoritesItem => ({
    id,
    mode: 'mtr',
    title: `Station ${id}`,
    line: 'TWL',
    sta: id.toUpperCase(),
  })

  beforeEach(() => {
    useAppStore.setState({
      lang: 'tc',
      autoRefreshSeconds: 60,
      nearbyRadiusKm: 2,
      timetableDetail: 3,
      jointRouteInfoOperator: 'kmb',
      preferredStopCompany: 'kmb',
      favorites: [],
      favoritesGroups: [],
      recents: [],
    })
  })

  it('clamps the nearby radius into the slider band', () => {
    useAppStore.getState().setNearbyRadiusKm(99)
    expect(useAppStore.getState().nearbyRadiusKm).toBe(5)
    useAppStore.getState().setNearbyRadiusKm(-1)
    expect(useAppStore.getState().nearbyRadiusKm).toBe(0.5)
    useAppStore.getState().setNearbyRadiusKm(1.26)
    expect(useAppStore.getState().nearbyRadiusKm).toBe(1.25)
  })

  it('persists the nearby radius alongside the other prefs', () => {
    useAppStore.getState().setNearbyRadiusKm(3)
    const raw = localStorage.getItem('hk-eta')
    expect(raw).not.toBeNull()
    const parsed = JSON.parse(raw as string) as {
      version: number
      state: { nearbyRadiusKm: number }
    }
    expect(parsed.version).toBe(10)
    expect(parsed.state.nearbyRadiusKm).toBe(3)
  })

  it('persists the preferred stop company including no preference', () => {
    useAppStore.getState().setPreferredStopCompany('nlb')
    let raw = localStorage.getItem('hk-eta')
    let parsed = JSON.parse(raw as string) as {
      state: { preferredStopCompany: string | null }
    }
    expect(parsed.state.preferredStopCompany).toBe('nlb')

    useAppStore.getState().setPreferredStopCompany(null)
    raw = localStorage.getItem('hk-eta')
    parsed = JSON.parse(raw as string) as {
      state: { preferredStopCompany: string | null }
    }
    expect(parsed.state.preferredStopCompany).toBeNull()
  })

  it('persists the joint route-info operator preference', () => {
    useAppStore.getState().setJointRouteInfoOperator('ctb')
    const raw = localStorage.getItem('hk-eta')
    const parsed = JSON.parse(raw as string) as {
      state: { jointRouteInfoOperator: string }
    }
    expect(parsed.state.jointRouteInfoOperator).toBe('ctb')
  })

  it('clamps the timetable detail into the 1-5 slider band', () => {
    useAppStore.getState().setTimetableDetail(99)
    expect(useAppStore.getState().timetableDetail).toBe(5)
    useAppStore.getState().setTimetableDetail(-1)
    expect(useAppStore.getState().timetableDetail).toBe(1)
  })

  it('resetPrefs restores defaults but keeps saved data', () => {
    useAppStore.setState({
      lang: 'en',
      autoRefreshSeconds: 30,
      nearbyRadiusKm: 4,
      timetableDetail: 1,
      jointRouteInfoOperator: 'ctb',
      favorites: [mtrFavorite('fav-1')],
    })
    useAppStore.getState().resetPrefs()
    const state = useAppStore.getState()
    expect(state.lang).toBe('tc')
    expect(state.autoRefreshSeconds).toBe(60)
    expect(state.nearbyRadiusKm).toBe(2)
    expect(state.timetableDetail).toBe(3)
    expect(state.jointRouteInfoOperator).toBe('kmb')
    expect(state.preferredStopCompany).toBe('kmb')
    expect(state.favorites).toHaveLength(1)
  })

  it('clearFavorites empties the list', () => {
    useAppStore.setState({ favorites: [mtrFavorite('fav-1'), mtrFavorite('fav-2')] })
    useAppStore.getState().clearFavorites()
    expect(useAppStore.getState().favorites).toEqual([])
  })

  it('replaceFavorites keeps valid entries and drops the rest', () => {
    useAppStore.getState().replaceFavorites([
      mtrFavorite('good-1'),
      { id: 'kmb-stop', mode: 'kmb', title: 'Stop', stopId: 'ABC123' },
      {
        id: 'kmb-route',
        mode: 'kmb',
        type: 'route',
        title: 'Route 1',
        route: '1',
        bound: 'outbound',
        serviceType: '1',
      },
      { id: 'no-mode', title: 'Broken' },
      { id: 'no-title', mode: 'mtr', line: 'TWL', sta: 'CEN' },
      { id: 'route-no-bound', mode: 'kmb', type: 'route', title: 'R', route: '1' },
      { id: 'empty-group', mode: 'kmb', title: 'G', stopIds: [] },
      { id: 'blank-stop', mode: 'kmb', title: 'G', stopIds: [''] },
      { id: 'mtr-no-line', mode: 'mtr', title: 'Central', sta: 'CEN' },
      { id: 'mtr-blank-sta', mode: 'mtr', title: 'Central', line: 'TWL', sta: '' },
      { id: 'lrt-blank', mode: 'lrt', title: 'Stop', stationId: '' },
      { mode: 'mtr', sta: 'CEN' },
      { id: 'bad-mode', mode: 'ferry' },
      null,
      'just a string',
    ])
    const favorites = useAppStore.getState().favorites
    expect(favorites.map((f) => f.id).sort()).toEqual(['good-1', 'kmb-route', 'kmb-stop'])
    expect(favorites.every((f) => f.pinned === false && f.groupId === null)).toBe(true)
  })

  it('replaceFavorites caps oversized imports and rejects non-arrays', () => {
    const oversized = Array.from({ length: FAVORITES_LIMIT + 10 }, (_, i) =>
      mtrFavorite(`fav-${i}`)
    )
    useAppStore.getState().replaceFavorites(oversized)
    expect(useAppStore.getState().favorites).toHaveLength(FAVORITES_LIMIT)

    useAppStore.getState().replaceFavorites({ favorites: [] })
    expect(useAppStore.getState().favorites).toHaveLength(FAVORITES_LIMIT)
  })

  it('accepts an empty array import as a clear', () => {
    useAppStore.setState({ favorites: [mtrFavorite('fav-1')] })
    useAppStore.getState().replaceFavorites([])
    expect(useAppStore.getState().favorites).toEqual([])
  })
})

describe('migratePersistedState', () => {
  it('falls back to the default radius for v6 payloads without one', () => {
    const migrated = migratePersistedState({
      lang: 'en',
      routeFilterMode: 'advanced',
      autoRefreshSeconds: 30,
      favorites: [],
      favoritesGroups: [],
      recents: [],
    })
    expect(migrated.nearbyRadiusKm).toBe(2)
    expect(migrated.timetableDetail).toBe(3)
    expect(migrated.jointRouteInfoOperator).toBe('kmb')
    expect(migrated.preferredStopCompany).toBe('kmb')
    expect(migrated.lang).toBe('en')
    expect(migrated).not.toHaveProperty('routeFilterMode')
  })

  it('migrates the preferred stop company and rejects unknown values', () => {
    expect(migratePersistedState({ preferredStopCompany: 'nlb' }).preferredStopCompany).toBe('nlb')
    expect(migratePersistedState({ preferredStopCompany: ' KMB ' }).preferredStopCompany).toBe(
      'kmb'
    )
    expect(migratePersistedState({ preferredStopCompany: null }).preferredStopCompany).toBeNull()
    expect(migratePersistedState({ preferredStopCompany: 'unknown' }).preferredStopCompany).toBe(
      'kmb'
    )
    expect(migratePersistedState(undefined).preferredStopCompany).toBe('kmb')
  })

  it('keeps a stored Citybus route-info preference', () => {
    expect(migratePersistedState({ jointRouteInfoOperator: 'ctb' }).jointRouteInfoOperator).toBe(
      'ctb'
    )
    expect(migratePersistedState({ jointRouteInfoOperator: 'nlb' }).jointRouteInfoOperator).toBe(
      'kmb'
    )
  })

  it('clamps out-of-range radii and rejects non-numbers', () => {
    expect(migratePersistedState({ nearbyRadiusKm: 99 }).nearbyRadiusKm).toBe(5)
    expect(migratePersistedState({ nearbyRadiusKm: -1 }).nearbyRadiusKm).toBe(0.5)
    expect(migratePersistedState({ nearbyRadiusKm: Number.NaN }).nearbyRadiusKm).toBe(2)
    expect(migratePersistedState({ nearbyRadiusKm: '3' }).nearbyRadiusKm).toBe(2)
    expect(migratePersistedState({ nearbyRadiusKm: null }).nearbyRadiusKm).toBe(2)
  })

  it('keeps a valid radius untouched', () => {
    expect(migratePersistedState({ nearbyRadiusKm: 3.5 }).nearbyRadiusKm).toBe(3.5)
  })

  it('handles undefined state with full defaults', () => {
    const migrated = migratePersistedState(undefined)
    expect(migrated.nearbyRadiusKm).toBe(2)
    expect(migrated.timetableDetail).toBe(3)
    expect(migrated.favorites).toEqual([])
    expect(migrated.recents).toEqual([])
  })

  it('clamps out-of-range timetable detail levels', () => {
    expect(migratePersistedState({ timetableDetail: 99 }).timetableDetail).toBe(5)
    expect(migratePersistedState({ timetableDetail: -1 }).timetableDetail).toBe(1)
    expect(migratePersistedState({ timetableDetail: '4' }).timetableDetail).toBe(3)
    expect(migratePersistedState({ timetableDetail: 3 }).timetableDetail).toBe(3)
  })
})
