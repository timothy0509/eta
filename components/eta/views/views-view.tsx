'use client'

import * as React from 'react'
import {
  Check,
  GripVertical,
  LayoutGrid,
  List,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { Reorder, useDragControls, type DragControls } from 'framer-motion'
import { useShallow } from 'zustand/shallow'

import { EmptyState } from '@/components/eta/empty-state'
import { StopsLayout } from '@/components/eta/home-layout'
import { RouteBadge } from '@/components/eta/route-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslations } from '@/lib/eta/i18n'
import { parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { usePaneStore } from '@/lib/eta/pane-store'
import { pickLang } from '@/lib/eta/pick-lang'
import { sliceStopRoutesForDisplay } from '@/lib/eta/stop-routes'
import { isKmbStop } from '@/lib/eta/types'
import type { KmbStopSearchItem, UiLanguage } from '@/lib/eta/types'
import {
  getViewEntryRouteBadges,
  viewDisplayMode,
  type BoardView,
  type ViewEntry,
} from '@/lib/eta/views'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ViewsBoard } from '@/components/eta/views/views-board'

type Props = {
  lang: UiLanguage
  onOpenInStops?: (entry: ViewEntry) => void
}

type StopsById = Map<string, KmbStopSearchItem>

function stopNameForId(
  stopId: string,
  stopsById: StopsById,
  lang: UiLanguage,
  entries: readonly ViewEntry[]
): string {
  const stop = stopsById.get(stopId)
  if (stop) {
    const fullName = pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
    return parseKmbStopNameCached(fullName, { isKmb: isKmbStop(stop), lang }).name
  }
  const fallback = entries.find((entry) => entry.stopIds[0] === stopId)?.title
  return fallback || stopId
}

function entryStopTitle(entry: ViewEntry, stopsById: StopsById, lang: UiLanguage): string {
  const firstStopId = entry.stopIds[0]
  if (firstStopId) return stopNameForId(firstStopId, stopsById, lang, [entry])
  return entry.title || '—'
}

function EntryRow({
  entry,
  lang,
  stopsById,
  onRemove,
  onOpenInStops,
  dragControls,
  onMoveUp,
  onMoveDown,
  disableMoveUp,
  disableMoveDown,
}: {
  entry: ViewEntry
  lang: UiLanguage
  stopsById: StopsById
  onRemove: () => void
  onOpenInStops?: () => void
  dragControls?: DragControls
  onMoveUp?: () => void
  onMoveDown?: () => void
  disableMoveUp?: boolean
  disableMoveDown?: boolean
}) {
  const { t } = useTranslations(lang)
  const hintId = React.useId()
  const title = entryStopTitle(entry, stopsById, lang)
  const badges = getViewEntryRouteBadges(entry)
  const { visible, overflow } = sliceStopRoutesForDisplay(badges)
  const extraStops = entry.stopIds.length - 1

  return (
    <div className="bg-surface-container-low border-outline-variant/50 flex items-start gap-2 rounded-2xl border px-3 py-2.5">
      {dragControls ? (
        <button
          type="button"
          aria-label={t('views.dragStop')}
          aria-describedby={hintId}
          aria-disabled={disableMoveUp && disableMoveDown}
          title={t('views.dragStop')}
          onPointerDown={(event) => dragControls.start(event)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              if (!disableMoveUp) onMoveUp?.()
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              if (!disableMoveDown) onMoveDown?.()
            } else if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
            }
          }}
          className="text-on-surface-variant hover:text-on-surface focus-visible:ring-primary/40 flex min-h-[44px] min-w-[28px] shrink-0 cursor-grab touch-none items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" aria-hidden />
          <span id={hintId} className="sr-only">
            {t('views.reorderHint')}
          </span>
        </button>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="m3-body-md text-on-surface flex min-w-0 items-center gap-1.5 font-medium">
          <span className="truncate">{title}</span>
          {extraStops > 0 ? (
            <span className="text-on-surface-variant m3-label-md shrink-0">+{extraStops}</span>
          ) : null}
        </div>
        <div className="text-on-surface-variant mt-1 flex flex-wrap items-center gap-1">
          {badges.length === 0 ? (
            <span className="m3-label-md">{t('views.noRouteFilter')}</span>
          ) : (
            <>
              {visible.map((badge) => (
                <RouteBadge
                  key={`${badge.co}:${badge.route}`}
                  route={badge.route}
                  company={badge.co}
                  size="sm"
                />
              ))}
              {overflow > 0 ? (
                <span className="border-outline-variant/30 bg-surface-container text-on-surface-variant inline-flex shrink-0 items-center justify-center rounded-lg border px-2 py-0.5 text-xs font-semibold whitespace-nowrap">
                  +{overflow}
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>
      {onOpenInStops ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="h-8 w-8 shrink-0 rounded-full"
          aria-label={`${t('views.openInStops')}: ${title}`}
          title={t('views.openInStops')}
          onClick={onOpenInStops}
        >
          <MapPin className="h-4 w-4" />
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon-sm"
        className="h-8 w-8 shrink-0 rounded-full"
        aria-label={`${t('views.removeCombo')}: ${title}`}
        title={t('views.removeCombo')}
        onClick={onRemove}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  )
}

function DraggableEntryRow(props: {
  entry: ViewEntry
  lang: UiLanguage
  stopsById: StopsById
  onRemove: () => void
  onOpenInStops?: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
  disableMoveUp?: boolean
  disableMoveDown?: boolean
}) {
  const dragControls = useDragControls()
  return (
    <Reorder.Item
      value={props.entry.id}
      dragListener={false}
      dragControls={dragControls}
      className="list-none"
    >
      <EntryRow {...props} dragControls={dragControls} />
    </Reorder.Item>
  )
}

function ViewsControls({
  lang,
  activeView,
  onOpenInStops,
}: {
  lang: UiLanguage
  activeView: BoardView | null
  onOpenInStops?: (entry: ViewEntry) => void
}) {
  const { t, tWithParams } = useTranslations(lang)
  const { views } = useAppStore(useShallow((s) => ({ views: s.views })))
  const createView = useAppStore((s) => s.createView)
  const renameView = useAppStore((s) => s.renameView)
  const deleteView = useAppStore((s) => s.deleteView)
  const setActiveViewId = useAppStore((s) => s.setActiveViewId)
  const removeViewEntry = useAppStore((s) => s.removeViewEntry)

  const kmbStops = usePaneStore((s) => s.kmbStops)
  const stopsById = React.useMemo(
    () => new Map(kmbStops.map((stop) => [stop.stopId, stop])),
    [kmbStops]
  )

  const [newViewName, setNewViewName] = React.useState('')
  const [editingViewId, setEditingViewId] = React.useState<string | null>(null)
  const [editingViewName, setEditingViewName] = React.useState('')
  const updateViewSettings = useAppStore((s) => s.updateViewSettings)
  const reorderViewEntries = useAppStore((s) => s.reorderViewEntries)
  const editingView = views.find((view) => view.id === editingViewId) ?? null
  const editingDisplayMode = editingView ? viewDisplayMode(editingView) : 'grouped'

  const handleCreate = () => {
    const name = newViewName.trim()
    if (!name) return
    createView(name)
    setNewViewName('')
  }

  const startRename = (view: BoardView) => {
    setActiveViewId(view.id)
    setEditingViewId(view.id)
    setEditingViewName(view.name)
  }

  const saveRename = () => {
    if (!editingViewId || !editingViewName.trim()) return
    renameView(editingViewId, editingViewName)
    setEditingViewId(null)
    setEditingViewName('')
  }

  const moveEntry = (index: number, delta: -1 | 1) => {
    if (!activeView) return
    const targetIndex = index + delta
    if (targetIndex < 0 || targetIndex >= activeView.entries.length) return
    const ids = activeView.entries.map((entry) => entry.id)
    const [moved] = ids.splice(index, 1)
    if (!moved) return
    ids.splice(targetIndex, 0, moved)
    reorderViewEntries(activeView.id, ids)
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="m3-title-md text-on-surface">{t('common.views')}</h2>
        <p className="text-on-surface-variant m3-label-md mt-1">{t('views.viewTip')}</p>
      </div>

      <div className="space-y-2">
        <label htmlFor="views-new-name" className="m3-label-md text-on-surface-variant block">
          {t('views.createFirstView')}
        </label>
        <div className="flex gap-2">
          <Input
            id="views-new-name"
            value={newViewName}
            onChange={(event) => setNewViewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              handleCreate()
            }}
            placeholder={t('views.newViewPlaceholder')}
            className="h-10 min-w-0 flex-1 rounded-xl text-sm"
          />
          <Button
            size="sm"
            className="h-10 shrink-0 rounded-xl"
            onClick={handleCreate}
            disabled={!newViewName.trim()}
          >
            <Plus className="h-4 w-4" />
            <span>{t('views.createView')}</span>
          </Button>
        </div>
      </div>

      {views.length === 0 ? (
        <p className="text-on-surface-variant m3-body-md">{t('views.noViews')}</p>
      ) : (
        <div className="space-y-2">
          <div className="text-on-surface-variant m3-label-md px-1">{t('views.allViews')}</div>
          <div className="space-y-1.5">
            {views.map((view) => {
              const active = activeView?.id === view.id
              const editing = editingViewId === view.id
              return (
                <div
                  key={view.id}
                  className={cn(
                    'rounded-2xl border transition-colors',
                    active
                      ? 'bg-primary-container text-on-primary-container border-transparent'
                      : 'bg-surface-container-low border-outline-variant/50 text-on-surface'
                  )}
                >
                  {editing ? (
                    <div className="flex items-center gap-1 p-1.5">
                      <Input
                        value={editingViewName}
                        onChange={(event) => setEditingViewName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            saveRename()
                          } else if (event.key === 'Escape') {
                            setEditingViewId(null)
                            setEditingViewName('')
                          }
                        }}
                        aria-label={t('views.viewName')}
                        className="h-9 min-w-0 flex-1 rounded-xl text-sm"
                      />
                      <Button
                        size="sm"
                        className="h-9 shrink-0 rounded-xl"
                        onClick={saveRename}
                        disabled={!editingViewName.trim()}
                      >
                        {t('views.saveName')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-9 w-9 shrink-0 rounded-xl"
                        aria-label={t('common.clear')}
                        onClick={() => {
                          setEditingViewId(null)
                          setEditingViewName('')
                        }}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 p-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveViewId(view.id)}
                        aria-current={active ? 'page' : undefined}
                        aria-label={view.name}
                        className="ui-press flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-xl px-2.5 py-1.5 text-left"
                      >
                        <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="m3-label-lg block truncate">{view.name}</span>
                          <span
                            className={cn(
                              'm3-label-md block',
                              active ? 'opacity-75' : 'text-on-surface-variant'
                            )}
                          >
                            {tWithParams('views.combosCount', { count: view.entries.length })}
                          </span>
                        </span>
                      </button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-8 w-8 shrink-0 rounded-full"
                        aria-label={`${t('views.renameView')}: ${view.name}`}
                        title={t('views.renameView')}
                        onClick={() => startRename(view)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-8 w-8 shrink-0 rounded-full"
                        aria-label={`${t('views.deleteView')}: ${view.name}`}
                        title={t('views.deleteView')}
                        onClick={() => deleteView(view.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {editingView ? (
        <div className="bg-surface-container border-outline-variant/50 space-y-4 rounded-2xl border p-3">
          <div className="m3-label-lg text-on-surface">{t('views.customizeView')}</div>

          <div className="space-y-2">
            <div className="text-on-surface-variant m3-label-md">{t('views.displayMode')}</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={editingDisplayMode === 'grouped'}
                onClick={() => updateViewSettings(editingView.id, { displayMode: 'grouped' })}
                className={cn(
                  'ui-press flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors',
                  editingDisplayMode === 'grouped'
                    ? 'bg-primary-container text-on-primary-container border-transparent'
                    : 'bg-surface-container-low border-outline-variant/50 text-on-surface hover:bg-surface-container'
                )}
              >
                <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden />
                <span className="m3-label-md min-w-0 flex-1">{t('views.groupedByStop')}</span>
                {editingDisplayMode === 'grouped' ? (
                  <Check className="h-4 w-4 shrink-0" aria-hidden />
                ) : null}
              </button>
              <button
                type="button"
                aria-pressed={editingDisplayMode === 'flat'}
                onClick={() => updateViewSettings(editingView.id, { displayMode: 'flat' })}
                className={cn(
                  'ui-press flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors',
                  editingDisplayMode === 'flat'
                    ? 'bg-primary-container text-on-primary-container border-transparent'
                    : 'bg-surface-container-low border-outline-variant/50 text-on-surface hover:bg-surface-container'
                )}
              >
                <List className="h-4 w-4 shrink-0" aria-hidden />
                <span className="m3-label-md min-w-0 flex-1">{t('views.allEtas')}</span>
                {editingDisplayMode === 'flat' ? (
                  <Check className="h-4 w-4 shrink-0" aria-hidden />
                ) : null}
              </button>
            </div>
          </div>

          {editingDisplayMode === 'grouped' ? (
            <div className="space-y-1">
              <div className="text-on-surface-variant m3-label-md">{t('views.stopOrder')}</div>
              <p className="text-on-surface-variant m3-label-sm">
                {t('views.stopOrderCustomHint')}
              </p>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              className="rounded-full"
              onClick={() => {
                setEditingViewId(null)
                setEditingViewName('')
              }}
            >
              {t('views.done')}
            </Button>
          </div>
        </div>
      ) : null}

      {activeView ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-on-surface-variant m3-label-md">{t('views.combos')}</span>
            <span className="text-on-surface-variant m3-label-md">{activeView.entries.length}</span>
          </div>
          {activeView.entries.length === 0 ? (
            <p className="text-on-surface-variant m3-body-md px-1">{t('views.noCombosHint')}</p>
          ) : editingView?.id === activeView.id && editingDisplayMode === 'grouped' ? (
            <Reorder.Group
              axis="y"
              values={activeView.entries.map((entry) => entry.id)}
              onReorder={(entryIds: string[]) => reorderViewEntries(activeView.id, entryIds)}
              className="space-y-2"
            >
              {activeView.entries.map((entry, index) => (
                <DraggableEntryRow
                  key={entry.id}
                  entry={entry}
                  lang={lang}
                  stopsById={stopsById}
                  onRemove={() => removeViewEntry(activeView.id, entry.id)}
                  onOpenInStops={onOpenInStops ? () => onOpenInStops(entry) : undefined}
                  onMoveUp={() => moveEntry(index, -1)}
                  onMoveDown={() => moveEntry(index, 1)}
                  disableMoveUp={index === 0}
                  disableMoveDown={index === activeView.entries.length - 1}
                />
              ))}
            </Reorder.Group>
          ) : (
            <div className="space-y-2">
              {activeView.entries.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  lang={lang}
                  stopsById={stopsById}
                  onRemove={() => removeViewEntry(activeView.id, entry.id)}
                  onOpenInStops={onOpenInStops ? () => onOpenInStops(entry) : undefined}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}

export function ViewsView({ lang, onOpenInStops }: Props) {
  const { t } = useTranslations(lang)
  const { views, activeViewId } = useAppStore(
    useShallow((s) => ({ views: s.views, activeViewId: s.activeViewId }))
  )
  const kmbStops = usePaneStore((s) => s.kmbStops)
  const setKmbStops = usePaneStore((s) => s.setKmbStops)

  React.useEffect(() => {
    if (kmbStops.length > 0) return
    let cancelled = false
    import('@/lib/eta/client')
      .then((mod) => mod.fetchKmbStops())
      .then((stops) => {
        if (!cancelled) setKmbStops(stops)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [kmbStops.length, setKmbStops])

  const activeView = views.find((view) => view.id === activeViewId) ?? views[0] ?? null

  const results = !activeView ? (
    <EmptyState icon={LayoutGrid} title={t('views.noViews')} hint={t('views.noViewsHint')} />
  ) : activeView.entries.length === 0 ? (
    <EmptyState icon={LayoutGrid} title={t('views.noCombos')} hint={t('views.noCombosHint')} />
  ) : (
    <ViewsBoard key={activeView.id} lang={lang} view={activeView} />
  )

  return (
    <StopsLayout
      controls={<ViewsControls lang={lang} activeView={activeView} onOpenInStops={onOpenInStops} />}
      results={results}
    />
  )
}
