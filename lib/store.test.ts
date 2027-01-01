import { beforeEach, describe, expect, it } from 'vitest'

import { migratePersistedState, useAppStore, type BoardView, type ViewEntry } from './store'

const makeEntry = (id: string, stopId = 'S1'): ViewEntry => ({
  id,
  stopIds: [stopId],
  title: 'Stop',
})

const createEntry = (stopId: string, route: string): ViewEntry => ({
  id: `${stopId}:${route}`,
  stopIds: [stopId],
  route,
})

const makeView = (id: string, name: string, entries: ViewEntry[] = []): BoardView => ({
  id,
  name,
  entries,
})

describe('store views', () => {
  beforeEach(() => {
    useAppStore.setState({ views: [], activeViewId: null })
  })

  it('creates a trimmed view and makes it active', () => {
    const id = useAppStore.getState().createView('  Home  ')
    expect(id).toBeTruthy()
    const state = useAppStore.getState()
    expect(state.views).toHaveLength(1)
    expect(state.views[0]).toMatchObject({ id, name: 'Home', entries: [] })
    expect(state.activeViewId).toBe(id)
  })

  it('does not create a view for an empty name', () => {
    expect(useAppStore.getState().createView('   ')).toBeNull()
    expect(useAppStore.getState().views).toHaveLength(0)
  })

  it('renames a view and ignores blank names', () => {
    const id = useAppStore.getState().createView('Home')!
    useAppStore.getState().renameView(id, '  Work  ')
    expect(useAppStore.getState().views[0].name).toBe('Work')
    useAppStore.getState().renameView(id, '   ')
    expect(useAppStore.getState().views[0].name).toBe('Work')
  })

  it('adds, dedupes and updates route-stop entries', () => {
    const id = useAppStore.getState().createView('Home')!
    useAppStore.getState().addViewEntry(id, makeEntry('S1:__all__'))
    expect(useAppStore.getState().views[0].entries).toHaveLength(1)

    useAppStore.getState().addViewEntry(id, {
      id: 'S1:__all__',
      stopIds: ['S1'],
      title: 'Updated title',
    })
    const entries = useAppStore.getState().views[0].entries
    expect(entries).toHaveLength(1)
    expect(entries[0].title).toBe('Updated title')
  })

  it('removes entries from one view only', () => {
    const home = useAppStore.getState().createView('Home')!
    const work = useAppStore.getState().createView('Work')!
    useAppStore.getState().addViewEntry(home, makeEntry('S1:__all__'))
    useAppStore.getState().addViewEntry(work, makeEntry('S1:__all__'))
    useAppStore.getState().removeViewEntry(home, 'S1:__all__')
    expect(useAppStore.getState().views.find((v) => v.id === home)?.entries).toEqual([])
    expect(useAppStore.getState().views.find((v) => v.id === work)?.entries).toHaveLength(1)
  })

  it('switches the active view after deleting the current one', () => {
    const home = useAppStore.getState().createView('Home')!
    const work = useAppStore.getState().createView('Work')!
    expect(useAppStore.getState().activeViewId).toBe(work)
    useAppStore.getState().deleteView(work)
    expect(useAppStore.getState().activeViewId).toBe(home)
    useAppStore.getState().deleteView(home)
    expect(useAppStore.getState().activeViewId).toBeNull()
  })

  it('only activates an existing view', () => {
    const id = useAppStore.getState().createView('Home')!
    useAppStore.getState().setActiveViewId('missing')
    expect(useAppStore.getState().activeViewId).toBeNull()
    useAppStore.getState().setActiveViewId(id)
    expect(useAppStore.getState().activeViewId).toBe(id)
  })

  it('clears every view and the active id', () => {
    useAppStore.getState().createView('Home')
    useAppStore.getState().clearViews()
    expect(useAppStore.getState().views).toEqual([])
    expect(useAppStore.getState().activeViewId).toBeNull()
  })

  it('reorders entries and derives stop order from the new list', () => {
    const id = useAppStore.getState().createView('Home')!
    const firstS1 = createEntry('S1', '2B')
    const s2 = createEntry('S2', '1A')
    const secondS1 = createEntry('S1', '9')
    useAppStore.getState().addViewEntry(id, firstS1)
    useAppStore.getState().addViewEntry(id, s2)
    useAppStore.getState().addViewEntry(id, secondS1)

    useAppStore.getState().reorderViewEntries(id, [s2.id, secondS1.id, firstS1.id])
    expect(useAppStore.getState().views[0].entries.map((e) => e.id)).toEqual([
      s2.id,
      secondS1.id,
      firstS1.id,
    ])
    expect(useAppStore.getState().views[0].stopOrder).toEqual(['S2', 'S1'])
  })

  it('updates display mode and custom stop order', () => {
    const id = useAppStore.getState().createView('Home')!
    useAppStore.getState().updateViewSettings(id, {
      displayMode: 'flat',
      stopOrder: ['S2', 'S1', 'S2'],
    })
    expect(useAppStore.getState().views[0]).toMatchObject({
      displayMode: 'flat',
      stopOrder: ['S2', 'S1'],
    })

    useAppStore.getState().updateViewSettings(id, { stopOrder: null })
    expect(useAppStore.getState().views[0].stopOrder).toBeUndefined()
  })

  it('replaceViews keeps valid boards and drops broken entries', () => {
    useAppStore
      .getState()
      .replaceViews([
        makeView('v1', 'Home', [makeEntry('S1:__all__')]),
        { id: 'bad', name: 'Bad', entries: 'nope' },
        { id: 'no-name', entries: [] },
        null,
      ])
    const views = useAppStore.getState().views
    expect(views).toHaveLength(1)
    expect(views[0]).toMatchObject({ id: 'v1', name: 'Home' })
    expect(views[0].entries).toHaveLength(1)
  })

  it('replaceViews keeps duplicate view IDs unique when suffixes collide', () => {
    useAppStore
      .getState()
      .replaceViews([makeView('a', 'One'), makeView('a-2', 'Two'), makeView('a', 'Three')])
    expect(useAppStore.getState().views.map((view) => view.id)).toEqual(['a', 'a-2', 'a-3'])
  })

  it('replaceViews rejects non-arrays without touching existing views', () => {
    useAppStore.getState().createView('Home')
    useAppStore.getState().replaceViews({ views: [] })
    expect(useAppStore.getState().views).toHaveLength(1)
  })
})

describe('migratePersistedState', () => {
  it('migrates legacy KMB stop favorites into a view and drops other saves', () => {
    const migrated = migratePersistedState({
      mode: 'kmb',
      lang: 'en',
      autoRefreshSeconds: 30,
      favorites: [
        {
          id: 'kmb:S1:__all__:1',
          mode: 'kmb',
          title: 'Kai Yip Estate',
          stopId: 'S1',
          groupId: 'work',
        },
        {
          id: 'kmb:route:kmb:1A:O:1',
          mode: 'kmb',
          type: 'route',
          title: '1A',
          route: '1A',
          bound: 'O',
          serviceType: '1',
          groupId: 'work',
        },
        {
          id: 'mtr:CEN',
          mode: 'mtr',
          title: 'Central',
          line: 'TWL',
          sta: 'CEN',
          groupId: 'work',
        },
        {
          id: 'lrt:1',
          mode: 'lrt',
          title: 'Siu Hong',
          stationId: '1',
        },
        {
          id: 'kmb:contains:foo',
          mode: 'kmb',
          title: 'Contains: foo',
          query: 'foo',
        },
      ],
      favoritesGroups: [{ id: 'work', name: 'Work' }],
      recents: [{ id: 'mtr:CEN', mode: 'mtr', title: 'Central', at: 1 }],
    })

    expect(migrated).not.toHaveProperty('favorites')
    expect(migrated).not.toHaveProperty('favoritesGroups')
    expect(migrated).not.toHaveProperty('recents')
    expect(migrated.views).toHaveLength(1)
    expect(migrated.views[0].name).toBe('Work')
    expect(migrated.views[0].entries).toHaveLength(1)
    expect(migrated.views[0].entries[0]).toMatchObject({
      stopIds: ['S1'],
      title: 'Kai Yip Estate',
    })
    expect(migrated.activeViewId).toBe(migrated.views[0].id)
    expect(migrated.lang).toBe('en')
    expect(migrated.autoRefreshSeconds).toBe(30)
  })

  it('keeps existing views untouched and sanitizes them', () => {
    const migrated = migratePersistedState({
      views: [
        {
          id: 'home',
          name: 'Home',
          entries: [
            { id: 'S1:__all__', stopIds: ['S1'], route: '1A' },
            { id: 'broken', stopIds: [] },
          ],
        },
      ],
      activeViewId: 'home',
    })
    expect(migrated.views).toHaveLength(1)
    expect(migrated.views[0].entries).toHaveLength(1)
    expect(migrated.views[0].entries[0].route).toBe('1A')
    expect(migrated.activeViewId).toBe('home')
  })

  it('maps the legacy saved subView to views', () => {
    expect(migratePersistedState({ subView: 'saved' }).subView).toBe('views')
  })

  it('handles undefined persisted state with defaults', () => {
    const migrated = migratePersistedState(undefined)
    expect(migrated.mode).toBe('kmb')
    expect(migrated.subView).toBe('stops')
    expect(migrated.lang).toBe('tc')
    expect(migrated.autoRefreshSeconds).toBe(60)
    expect(migrated.nearbyRadiusKm).toBe(2)
    expect(migrated.timetableDetail).toBe(3)
    expect(migrated.jointRouteInfoOperator).toBe('kmb')
    expect(migrated.preferredStopCompany).toBe('kmb')
    expect(migrated.views).toEqual([])
    expect(migrated.activeViewId).toBeNull()
  })

  it('clamps out-of-range radii and rejects non-numbers', () => {
    expect(migratePersistedState({ nearbyRadiusKm: 99 }).nearbyRadiusKm).toBe(5)
    expect(migratePersistedState({ nearbyRadiusKm: -1 }).nearbyRadiusKm).toBe(0.5)
    expect(migratePersistedState({ nearbyRadiusKm: Number.NaN }).nearbyRadiusKm).toBe(2)
    expect(migratePersistedState({ nearbyRadiusKm: '3' }).nearbyRadiusKm).toBe(2)
    expect(migratePersistedState({ nearbyRadiusKm: 3.5 }).nearbyRadiusKm).toBe(3.5)
  })

  it('clamps out-of-range timetable detail levels', () => {
    expect(migratePersistedState({ timetableDetail: 99 }).timetableDetail).toBe(5)
    expect(migratePersistedState({ timetableDetail: -1 }).timetableDetail).toBe(1)
    expect(migratePersistedState({ timetableDetail: '4' }).timetableDetail).toBe(3)
    expect(migratePersistedState({ timetableDetail: 3 }).timetableDetail).toBe(3)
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
})

describe('settings prefs', () => {
  beforeEach(() => {
    useAppStore.setState({
      lang: 'tc',
      autoRefreshSeconds: 60,
      nearbyRadiusKm: 2,
      timetableDetail: 3,
      jointRouteInfoOperator: 'kmb',
      preferredStopCompany: 'kmb',
      views: [],
      activeViewId: null,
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

  it('persists views and the nearby radius at version 11', () => {
    useAppStore.getState().setNearbyRadiusKm(3)
    useAppStore.getState().createView('Home')
    const raw = localStorage.getItem('hk-eta')
    expect(raw).not.toBeNull()
    const parsed = JSON.parse(raw as string) as {
      version: number
      state: { nearbyRadiusKm: number; views: BoardView[] }
    }
    expect(parsed.version).toBe(11)
    expect(parsed.state.nearbyRadiusKm).toBe(3)
    expect(parsed.state.views).toHaveLength(1)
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
    parsed = JSON.parse(raw as string)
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

  it('resetPrefs restores defaults but keeps views', () => {
    useAppStore.setState({
      lang: 'en',
      autoRefreshSeconds: 30,
      nearbyRadiusKm: 4,
      timetableDetail: 1,
      jointRouteInfoOperator: 'ctb',
      views: [makeView('v1', 'Home')],
      activeViewId: 'v1',
    })
    useAppStore.getState().resetPrefs()
    const state = useAppStore.getState()
    expect(state.lang).toBe('tc')
    expect(state.autoRefreshSeconds).toBe(60)
    expect(state.nearbyRadiusKm).toBe(2)
    expect(state.timetableDetail).toBe(3)
    expect(state.jointRouteInfoOperator).toBe('kmb')
    expect(state.preferredStopCompany).toBe('kmb')
    expect(state.views).toHaveLength(1)
  })
})
