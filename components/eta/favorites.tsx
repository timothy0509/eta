'use client'

import {
  Bus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  FolderPlus,
  GripVertical,
  Heart,
  History,
  MapPin,
  MoreVertical,
  Pin,
  PinOff,
  Pencil,
  Search,
  TrainFront,
  TramFront,
  Trash2,
  X,
} from 'lucide-react'
import { Reorder, useDragControls } from 'framer-motion'
import * as React from 'react'
import { useShallow } from 'zustand/shallow'

import { GroupResultsKmb } from '@/components/eta/group-results-kmb'
import { useNavTabActive } from '@/components/eta/keep-alive-panel'
import { RouteBadge } from '@/components/eta/route-badge'
import { StaggerList, staggerClassForIndex } from '@/components/eta/stagger-list'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { LRT_STATIONS, type LrtStation } from '@/lib/data/lrt-stations'
import { MTR_STATIONS, type MtrStation } from '@/lib/data/mtr-stations'
import { getEtaDbIndexes } from '@/lib/eta/direct/eta-db'
import type { StopRouteEntry } from '@/lib/eta/eta-db-index'
import {
  getFavoriteFilterRoutes,
  getFavoriteStopIds,
  getFavoriteSubtitleRoutes,
  stripLegacyFavoriteTitleSuffix,
} from '@/lib/eta/favorite-routes'
import { getLineColor, getMtrLineName } from '@/lib/eta/line-colors'
import { collectKmbGroupMembers, buildGroupStopsItem } from '@/lib/eta/group-view'
import { useTranslations } from '@/lib/eta/i18n'
import { formatKmbRouteEndpointName, parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { pickLang, pickLangZh } from '@/lib/eta/pick-lang'
import { sliceStopRoutesForDisplay } from '@/lib/eta/stop-routes'
import { isKmbStop } from '@/lib/eta/types'
import type { KmbStopSearchItem, UiLanguage } from '@/lib/eta/types'
import { getReadableForeground } from '@/lib/ui/color'
import { cn } from '@/lib/utils'
import { type FavoritesGroup, type FavoritesItem, type RecentItem, useAppStore } from '@/lib/store'
import { usePaneStore } from '@/lib/eta/pane-store'

type Props = {
  lang: UiLanguage
  onSelect: (item: FavoritesItem) => void
  onOpenInStops?: (item: FavoritesItem) => void
}

function pickKmbStopTitle(stop: KmbStopSearchItem, lang: UiLanguage) {
  return pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
}

type DisplayMaps = {
  kmbStopsById: Map<string, KmbStopSearchItem>
  kmbStopIndexById: Map<string, number>
  mtrStationsBySta: Map<string, MtrStation>
  lrtStationsById: Map<string, LrtStation>
  stopRoutesIndex: ReadonlyMap<string, ReadonlyArray<StopRouteEntry>> | null
}

/**
 * Generate display content for a favorite item based on current language.
 */
const FavoriteItemDisplay = React.memo(function FavoriteItemDisplay({
  item,
  lang,
  maps,
  t,
}: {
  item: FavoritesItem
  lang: UiLanguage
  maps: DisplayMaps
  t: (key: string) => string
}) {
  const { kmbStopsById, kmbStopIndexById, mtrStationsBySta, lrtStationsById } = maps

  if (item.mode === 'mtr') {
    const station = mtrStationsBySta.get(item.sta)
    if (!station) return <span>{item.title}</span>

    const name = pickLangZh({ en: station.nameEn, zh: station.nameTc }, lang)
    return (
      <span className="flex items-center gap-1.5">
        <span className="truncate">{name}</span>
        <span className="flex shrink-0 items-center gap-0.5">
          {station.lines.map((line) => (
            <span
              key={line}
              className={cn(
                'inline-flex h-4 items-center rounded px-1 text-[10px] font-semibold ring-1 ring-black/10',
                getReadableForeground(getLineColor(line))
              )}
              style={{ backgroundColor: getLineColor(line) }}
            >
              {getMtrLineName(line, lang)}
            </span>
          ))}
        </span>
      </span>
    )
  }

  if (item.mode === 'lrt') {
    const station = lrtStationsById.get(item.stationId)
    if (!station) return <span>{item.title}</span>

    const name = pickLangZh({ en: station.nameEn, zh: station.nameZh }, lang)
    return <span className="truncate">{name}</span>
  }

  // KMB mode - regenerate title based on current language
  if (item.mode === 'kmb') {
    // Saved KMB route
    if ('type' in item && item.type === 'route') {
      const destination = item.destination
        ? formatKmbRouteEndpointName(pickLang(item.destination, lang), {
            co: item.co,
            lang,
          })
        : item.title

      return (
        <span className="flex items-center gap-2">
          <RouteBadge route={item.route} company={item.co} size="sm" />
          <span className="truncate">{destination}</span>
        </span>
      )
    }

    // Contains queries regenerate the title so old saves drop the route suffix.
    if ('query' in item) {
      return <span className="truncate">{`${t('common.searchContainsPrefix')}${item.query}`}</span>
    }

    // Single stop
    if ('stopId' in item) {
      const stop = kmbStopsById.get(item.stopId)
      if (stop) {
        const fullName = pickKmbStopTitle(stop, lang)
        const { name } = parseKmbStopNameCached(fullName, {
          isKmb: isKmbStop(stop),
          lang,
        })

        return <span className="truncate">{name}</span>
      }
    }

    // Grouped stops
    if ('stopIds' in item) {
      let firstStop: KmbStopSearchItem | undefined
      let firstStopIndex = Number.POSITIVE_INFINITY
      for (const stopId of item.stopIds) {
        const index = kmbStopIndexById.get(stopId)
        if (index !== undefined && index < firstStopIndex) {
          const candidate = kmbStopsById.get(stopId)
          if (candidate) {
            firstStop = candidate
            firstStopIndex = index
          }
        }
      }
      if (firstStop) {
        const fullName = pickKmbStopTitle(firstStop, lang)
        const { name } = parseKmbStopNameCached(fullName, {
          isKmb: isKmbStop(firstStop),
          lang,
        })

        return <span className="truncate">{name}</span>
      }
    }
  }

  // Fallback to stored title without the legacy route suffix
  return <span className="truncate">{stripLegacyFavoriteTitleSuffix(item)}</span>
})

function ModeIcon({ mode, className }: { mode: FavoritesItem['mode']; className?: string }) {
  if (mode === 'kmb') return <Bus className={className} aria-hidden="true" />
  if (mode === 'mtr') return <TrainFront className={className} aria-hidden="true" />
  return <TramFront className={className} aria-hidden="true" />
}

function FavoriteActions({
  item,
  favoritesGroups,
  t,
  onTogglePin,
  onAssignGroup,
  onDelete,
}: {
  item: FavoritesItem
  favoritesGroups: FavoritesGroup[]
  t: (key: string) => string
  onTogglePin: (id: string) => void
  onAssignGroup: (favoriteId: string, groupId: string | null) => void
  onDelete: (id: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-on-surface-variant hover:text-on-surface h-8 w-8 rounded-full"
          aria-label={t('favorites.group')}
        >
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[10rem]">
        <DropdownMenuItem onClick={() => onTogglePin(item.id)}>
          {item.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
          {item.pinned ? t('favorites.unpin') : t('favorites.pin')}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <FolderPlus className="h-4 w-4" />
            {t('favorites.assignToGroup')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem onClick={() => onAssignGroup(item.id, null)}>
              {t('favorites.unassigned')}
            </DropdownMenuItem>
            {favoritesGroups.map((group) => (
              <DropdownMenuItem key={group.id} onClick={() => onAssignGroup(item.id, group.id)}>
                {group.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => onDelete(item.id)}>
          <Trash2 className="h-4 w-4" />
          {t('favorites.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type FavoriteRowProps = {
  item: FavoritesItem
  lang: UiLanguage
  maps: DisplayMaps
  favoritesGroups: FavoritesGroup[]
  t: (key: string) => string
  onSelect: (item: FavoritesItem) => void
  onTogglePin: (id: string) => void
  onAssignGroup: (favoriteId: string, groupId: string | null) => void
  onDelete: (id: string) => void
  draggable?: boolean
  /** False on long lists: plain row with Up/Down buttons, no motion runtime. */
  motionEnabled?: boolean
  staggerClass?: string
  onMoveUp?: () => void
  onMoveDown?: () => void
  disableMoveUp?: boolean
  disableMoveDown?: boolean
}

function FavoriteRow({
  item,
  lang,
  maps,
  favoritesGroups,
  t,
  onSelect,
  onTogglePin,
  onAssignGroup,
  onDelete,
  draggable = false,
  staggerClass,
  onMoveUp,
  onMoveDown,
  disableMoveUp,
  disableMoveDown,
  motionEnabled = true,
}: FavoriteRowProps) {
  const dragControls = useDragControls()
  const hintId = React.useId()
  const prevPinned = React.useRef(item.pinned)
  const [pinPopped, setPinPopped] = React.useState(false)
  React.useEffect(() => {
    if (item.pinned && !prevPinned.current) {
      setPinPopped(true)
      const id = setTimeout(() => setPinPopped(false), 350)
      prevPinned.current = item.pinned
      return () => clearTimeout(id)
    }
    prevPinned.current = item.pinned
  }, [item.pinned])

  const subtitleRoutes = getFavoriteSubtitleRoutes(item, maps.stopRoutesIndex)
  const { visible: visibleSubtitleRoutes, overflow: overflowSubtitleRoutes } =
    sliceStopRoutesForDisplay(subtitleRoutes)
  const hasSubtitle = Boolean(item.pinned || subtitleRoutes.length)

  const content = (
    <div className="flex items-center gap-3">
      {(draggable || !motionEnabled) &&
        (motionEnabled ? (
          <div
            className="text-on-surface-variant hover:text-on-surface flex min-h-[44px] min-w-[44px] cursor-grab items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing"
            aria-label={t('favorites.drag')}
            aria-describedby={hintId}
            aria-disabled={disableMoveUp && disableMoveDown}
            title={`${t('favorites.drag')} (${t('favorites.moveUp')} / ${t('favorites.moveDown')})`}
            onPointerDown={(event) => dragControls.start(event)}
            role="button"
            tabIndex={0}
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
          >
            <GripVertical className="h-4 w-4" aria-hidden />
            <span id={hintId} className="sr-only">
              {t('favorites.reorderHint')}
            </span>
          </div>
        ) : (
          <div className="flex flex-col">
            <button
              type="button"
              className="text-on-surface-variant hover:text-on-surface flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none disabled:opacity-30"
              aria-label={t('favorites.moveUp')}
              onClick={onMoveUp}
              disabled={disableMoveUp}
            >
              <ChevronUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="text-on-surface-variant hover:text-on-surface flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none disabled:opacity-30"
              aria-label={t('favorites.moveDown')}
              onClick={onMoveDown}
              disabled={disableMoveDown}
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        ))}
      <div className="bg-surface-container-high flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
        <ModeIcon mode={item.mode} className="text-on-surface-variant h-4 w-4" />
      </div>
      <button
        type="button"
        className="ui-press min-w-0 flex-1 text-left"
        onClick={() => onSelect(item)}
      >
        <div className="m3-body-md text-on-surface truncate font-medium">
          <FavoriteItemDisplay item={item} lang={lang} maps={maps} t={t} />
        </div>
        {hasSubtitle && (
          <div className="text-on-surface-variant m3-body-md mt-0.5 flex flex-wrap items-center gap-1">
            {item.pinned ? (
              <span
                className={cn('inline-flex shrink-0 items-center gap-1', pinPopped && 'ui-fav-pop')}
              >
                {t('favorites.pinned')}
                {visibleSubtitleRoutes.length > 0 ? <span aria-hidden="true">·</span> : null}
              </span>
            ) : null}
            {visibleSubtitleRoutes.map((badge) => (
              <RouteBadge
                key={`${badge.co}:${badge.route}`}
                route={badge.route}
                company={badge.co}
                size="sm"
              />
            ))}
            {overflowSubtitleRoutes > 0 ? (
              <span className="border-outline-variant/30 bg-surface-container text-on-surface-variant inline-flex shrink-0 items-center justify-center rounded-lg border px-2 py-0.5 text-xs font-semibold whitespace-nowrap">
                +{overflowSubtitleRoutes}
              </span>
            ) : null}
          </div>
        )}
      </button>
      <FavoriteActions
        item={item}
        favoritesGroups={favoritesGroups}
        t={t}
        onTogglePin={onTogglePin}
        onAssignGroup={onAssignGroup}
        onDelete={onDelete}
      />
    </div>
  )

  // Draggable rows skip the CSS entrance: its fill-mode transform would
  // override framer's drag transform. The stagger delay alone is a no-op there.
  // Long lists skip the motion runtime entirely (see motionEnabled).
  const rowClass = cn(
    'bg-surface-container-low border-outline-variant/50 rounded-2xl border px-3 py-2.5',
    !draggable && 'ui-animate-in ui-cv-row',
    // Long lists skip the motion runtime: rows keep the CSS entrance and
    // the Up/Down buttons still reorder.
    draggable && !motionEnabled && 'ui-animate-in ui-cv-row',
    staggerClass
  )

  if (draggable && motionEnabled) {
    return (
      <Reorder.Item
        value={item}
        dragListener={false}
        dragControls={dragControls}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
        whileDrag={{ scale: 1.02, boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}
        className={rowClass}
      >
        {content}
      </Reorder.Item>
    )
  }

  return <div className={rowClass}>{content}</div>
}

type RecentRowProps = {
  item: RecentItem
  lang: UiLanguage
  maps: DisplayMaps
  dateFormatter: Intl.DateTimeFormat
  onSelect: (item: FavoritesItem) => void
  staggerClass?: string
}

function modeLabel(mode: RecentItem['mode'], t: (key: string) => string) {
  if (mode === 'kmb') return t('common.modeBus')
  if (mode === 'mtr') return t('common.modeMtr')
  return t('common.modeLrt')
}

function RecentRow({ item, lang, maps, dateFormatter, onSelect, staggerClass }: RecentRowProps) {
  const { t } = useTranslations(lang)
  return (
    <button
      type="button"
      className={cn(
        'bg-surface-container-low hover:bg-surface-container border-outline-variant/50 ui-animate-in ui-press ui-cv-row flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors',
        staggerClass
      )}
      onClick={() => onSelect(item)}
    >
      <div className="bg-surface-container-high flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
        <ModeIcon mode={item.mode} className="text-on-surface-variant h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="m3-body-md text-on-surface truncate font-medium">
          <FavoriteItemDisplay item={item} lang={lang} maps={maps} t={t} />
        </div>
        <div className="text-on-surface-variant m3-body-md mt-0.5 flex items-center justify-between gap-2">
          <span>{modeLabel(item.mode, t)}</span>
          <span>{dateFormatter.format(new Date(item.at))}</span>
        </div>
      </div>
    </button>
  )
}

function GroupsEditor({
  favoritesGroups,
  favorites,
  t,
  onAdd,
  onRename,
  onDelete,
  onViewGroup,
  onOpenInStops,
}: {
  favoritesGroups: FavoritesGroup[]
  favorites: FavoritesItem[]
  t: (key: string) => string
  onAdd: (name: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  onViewGroup: (group: FavoritesGroup) => void
  onOpenInStops: (group: FavoritesGroup) => void
}) {
  const [open, setOpen] = React.useState(false)
  const [newGroupName, setNewGroupName] = React.useState('')
  const [editingGroupId, setEditingGroupId] = React.useState<string | null>(null)
  const [editingGroupName, setEditingGroupName] = React.useState('')

  const handleAdd = () => {
    const trimmed = newGroupName.trim()
    if (!trimmed) return
    onAdd(trimmed)
    setNewGroupName('')
  }

  const startEdit = (group: FavoritesGroup) => {
    setEditingGroupId(group.id)
    setEditingGroupName(group.name)
  }

  const cancelEdit = () => {
    setEditingGroupId(null)
    setEditingGroupName('')
  }

  const saveEdit = () => {
    if (!editingGroupId || !editingGroupName.trim()) return
    onRename(editingGroupId, editingGroupName)
    cancelEdit()
  }

  return (
    <div className="bg-surface-container border-outline-variant/50 rounded-2xl border p-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-xl p-1 text-left"
      >
        <span className="m3-title-md">{t('favorites.groups')}</span>
        <ChevronRight
          className={cn(
            'text-on-surface-variant h-4 w-4 transition-transform duration-200',
            open && 'rotate-90'
          )}
        />
      </button>
      {open && (
        <div className="ui-animate-fade space-y-3 overflow-hidden pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                handleAdd()
              }}
              placeholder={t('favorites.addGroup')}
              className="h-9 flex-1 rounded-xl text-sm"
            />
            <Button
              variant="secondary"
              size="sm"
              className="rounded-xl"
              onClick={handleAdd}
              disabled={!newGroupName.trim()}
            >
              <FolderPlus className="h-4 w-4" />
              <span className="ml-1.5">{t('favorites.addGroup')}</span>
            </Button>
          </div>
          {favoritesGroups.length > 0 && (
            <div className="space-y-1">
              {favoritesGroups.map((group) => (
                <div
                  key={group.id}
                  className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-sm"
                >
                  {editingGroupId === group.id ? (
                    <div className="flex w-full items-center gap-2">
                      <Input
                        value={editingGroupName}
                        onChange={(event) => setEditingGroupName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter') return
                          event.preventDefault()
                          saveEdit()
                        }}
                        className="h-8 flex-1 rounded-xl text-sm"
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-xl"
                        onClick={saveEdit}
                        disabled={!editingGroupName.trim()}
                      >
                        {t('favorites.rename')}
                      </Button>
                      <Button variant="ghost" size="sm" className="rounded-xl" onClick={cancelEdit}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <span className="m3-body-md truncate font-medium">{group.name}</span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="h-8 w-8 rounded-xl"
                          aria-label={t('favorites.viewGroup')}
                          title={t('favorites.viewGroup')}
                          onClick={() => onViewGroup(group)}
                          disabled={collectKmbGroupMembers(favorites, group.id).length === 0}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="h-8 w-8 rounded-xl"
                          aria-label={t('favorites.openInStops')}
                          title={t('favorites.openInStops')}
                          onClick={() => onOpenInStops(group)}
                          disabled={collectKmbGroupMembers(favorites, group.id).length === 0}
                        >
                          <MapPin className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="h-8 w-8 rounded-xl"
                          aria-label={t('favorites.rename')}
                          onClick={() => startEdit(group)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-destructive h-8 w-8 rounded-xl"
                          aria-label={t('favorites.delete')}
                          onClick={() => onDelete(group.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function FavoritesAndRecents({ lang, onSelect, onOpenInStops }: Props) {
  const tabActive = useNavTabActive()
  const kmbStops = usePaneStore((s) => s.kmbStops)
  const { favorites, favoritesGroups, recents } = useAppStore(
    useShallow((s) => ({
      favorites: s.favorites,
      favoritesGroups: s.favoritesGroups,
      recents: s.recents,
    }))
  )
  const removeFavorite = useAppStore((s) => s.removeFavorite)
  const toggleFavoritePin = useAppStore((s) => s.toggleFavoritePin)
  const moveFavorite = useAppStore((s) => s.moveFavorite)
  const reorderFavorites = useAppStore((s) => s.reorderFavorites)
  const addFavoriteGroup = useAppStore((s) => s.addFavoriteGroup)
  const renameFavoriteGroup = useAppStore((s) => s.renameFavoriteGroup)
  const deleteFavoriteGroup = useAppStore((s) => s.deleteFavoriteGroup)
  const assignFavoriteGroup = useAppStore((s) => s.assignFavoriteGroup)
  const clearRecents = useAppStore((s) => s.clearRecents)

  const [activeTab, setActiveTab] = React.useState<'favorites' | 'recent'>('favorites')
  const [searchQuery, setSearchQuery] = React.useState('')
  const [selectedGroup, setSelectedGroup] = React.useState<string>('all')
  const [kmbIndexData, setKmbIndexData] = React.useState<{
    kmbStops: KmbStopSearchItem[]
    stopRoutesIndex: ReadonlyMap<string, ReadonlyArray<StopRouteEntry>>
  } | null>(null)
  const [kmbIndexAttempt, setKmbIndexAttempt] = React.useState(0)

  const hasKmbStopFavorite = React.useMemo(
    () => favorites.some((item) => getFavoriteStopIds(item).length > 0),
    [favorites]
  )

  React.useEffect(() => {
    if (!tabActive || !hasKmbStopFavorite || kmbIndexData) return
    let cancelled = false
    let retryId: ReturnType<typeof setTimeout> | undefined
    getEtaDbIndexes()
      .then((indexes) => {
        if (cancelled) return
        setKmbIndexData({
          kmbStops: indexes.kmbStops,
          stopRoutesIndex: indexes.stopRoutesIndex,
        })
      })
      .catch(() => {
        if (cancelled) return
        retryId = setTimeout(() => setKmbIndexAttempt((attempt) => attempt + 1), 5000)
      })
    return () => {
      cancelled = true
      if (retryId !== undefined) clearTimeout(retryId)
    }
  }, [tabActive, hasKmbStopFavorite, kmbIndexData, kmbIndexAttempt])

  const dateFormatter = React.useMemo(
    () =>
      new Intl.DateTimeFormat(
        lang === 'en' ? 'en-HK' : lang === 'sc' ? 'zh-Hans-HK' : 'zh-Hant-HK',
        {
          dateStyle: 'medium',
          timeStyle: 'short',
        }
      ),
    [lang]
  )

  const maps = React.useMemo<DisplayMaps>(() => {
    const mtrStationsBySta = new Map(MTR_STATIONS.map((station) => [station.sta, station]))
    const lrtStationsById = new Map(LRT_STATIONS.map((station) => [station.stationId, station]))
    const kmbStopsSource =
      kmbStops.length > 0 ? kmbStops : (kmbIndexData?.kmbStops ?? ([] as KmbStopSearchItem[]))
    const kmbStopsById = new Map(kmbStopsSource.map((stop) => [stop.stopId, stop]))
    const kmbStopIndexById = new Map(kmbStopsSource.map((stop, index) => [stop.stopId, index]))
    return {
      kmbStopsById,
      kmbStopIndexById,
      mtrStationsBySta,
      lrtStationsById,
      stopRoutesIndex: kmbIndexData?.stopRoutesIndex ?? null,
    }
  }, [kmbStops, kmbIndexData])

  const { t } = useTranslations(lang)

  const groupNameById = React.useMemo(() => {
    return new Map(favoritesGroups.map((group) => [group.id, group.name]))
  }, [favoritesGroups])

  const normalizedSearch = searchQuery.trim().toLowerCase()
  const isFiltering = normalizedSearch.length > 0 || selectedGroup !== 'all'

  const filteredFavorites = React.useMemo(() => {
    return favorites.filter((f) => {
      const filterRoutes = getFavoriteFilterRoutes(f)
      const matchesSearch =
        !normalizedSearch ||
        f.title.toLowerCase().includes(normalizedSearch) ||
        f.mode.toLowerCase().includes(normalizedSearch) ||
        (filterRoutes?.some((badge) => badge.route.toLowerCase().includes(normalizedSearch)) ??
          false) ||
        (f.mode === 'kmb' && (f.route ?? '').toLowerCase().includes(normalizedSearch)) ||
        (groupNameById
          .get(f.groupId ?? '')
          ?.toLowerCase()
          .includes(normalizedSearch) ??
          false)
      const matchesGroup =
        selectedGroup === 'all' ||
        (selectedGroup === 'unassigned' ? !f.groupId : f.groupId === selectedGroup)
      return matchesSearch && matchesGroup
    })
  }, [favorites, normalizedSearch, selectedGroup, groupNameById])

  const pinnedItems = React.useMemo(() => favorites.filter((f) => f.pinned), [favorites])
  const unpinnedItems = React.useMemo(() => favorites.filter((f) => !f.pinned), [favorites])
  // Drag reorder mounts a framer-motion runtime per row. Past ~30 items per
  // group the plain rows with Up/Down buttons take over instead.
  const canDragPinned = pinnedItems.length <= 30
  const canDragUnpinned = unpinnedItems.length <= 30

  const handleReorderPinned = (next: FavoritesItem[]) => {
    reorderFavorites([...next, ...unpinnedItems])
  }

  const handleReorderUnpinned = (next: FavoritesItem[]) => {
    reorderFavorites([...pinnedItems, ...next])
  }

  const groupedRecents = React.useMemo(() => {
    // Recents are grouped into relative day buckets when the list changes.
    // oxlint-disable-next-line react/purity
    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000)
    const startOfWeek = new Date(startOfToday.getTime() - 7 * 24 * 60 * 60 * 1000)

    const groups: { label: string; items: RecentItem[] }[] = []
    const today: RecentItem[] = []
    const yesterday: RecentItem[] = []
    const thisWeek: RecentItem[] = []
    const earlier: RecentItem[] = []

    for (const r of recents) {
      const date = new Date(r.at)
      if (date >= startOfToday) today.push(r)
      else if (date >= startOfYesterday) yesterday.push(r)
      else if (date >= startOfWeek) thisWeek.push(r)
      else earlier.push(r)
    }

    if (today.length) groups.push({ label: t('favorites.today'), items: today })
    if (yesterday.length) groups.push({ label: t('favorites.yesterday'), items: yesterday })
    if (thisWeek.length) groups.push({ label: t('favorites.thisWeek'), items: thisWeek })
    if (earlier.length) groups.push({ label: t('favorites.earlier'), items: earlier })

    return groups
  }, [recents, t])

  const groupFilterOptions = React.useMemo(
    () => [
      { id: 'all', label: t('favorites.all') },
      ...favoritesGroups.map((group) => ({ id: group.id, label: group.name })),
      { id: 'unassigned', label: t('favorites.unassigned') },
    ],
    [favoritesGroups, t]
  )

  const [viewingGroupId, setViewingGroupId] = React.useState<string | null>(null)
  const viewingGroup = favoritesGroups.find((group) => group.id === viewingGroupId) ?? null
  // Memoized so member object identities stay stable across unrelated parent
  // re-renders; otherwise GroupMemberSection memos/effects refire and abort
  // in-flight ETA requests on every render.
  const viewingMembers = React.useMemo(
    () => (viewingGroup ? collectKmbGroupMembers(favorites, viewingGroup.id) : []),
    [favorites, viewingGroup]
  )

  const handleViewGroup = (group: FavoritesGroup) => {
    setViewingGroupId(group.id)
  }

  const handleOpenInStops = (group: FavoritesGroup) => {
    const members = collectKmbGroupMembers(favorites, group.id)
    const item = buildGroupStopsItem(members, group.name)
    if (item) onOpenInStops?.(item)
  }

  const activeGroup =
    selectedGroup !== 'all' && selectedGroup !== 'unassigned'
      ? (favoritesGroups.find((group) => group.id === selectedGroup) ?? null)
      : null
  const activeGroupStopCount = activeGroup
    ? collectKmbGroupMembers(favorites, activeGroup.id).length
    : 0

  return (
    <section data-expand-frame className="relative isolate p-4 sm:p-5 lg:p-6">
      <div
        data-expand-frame-bg
        aria-hidden
        className="card-m3 pointer-events-none absolute inset-0 -z-10"
      />
      <div className="flex flex-row items-center justify-between gap-3 border-b border-[var(--outline-variant)]/10 pb-4">
        <h2 className="m3-title-md text-on-surface">{t('favorites.saved')}</h2>
        <div className="bg-surface-container-high inline-flex items-center rounded-full p-1">
          <button
            type="button"
            onClick={() => setActiveTab('favorites')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
              activeTab === 'favorites'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-on-surface-variant hover:text-on-surface'
            )}
          >
            <Heart className="h-4 w-4" />
            {t('favorites.favorites')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recent')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
              activeTab === 'recent'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-on-surface-variant hover:text-on-surface'
            )}
          >
            <History className="h-4 w-4" />
            {t('favorites.recent')}
          </button>
        </div>
      </div>

      <div>
        {activeTab === 'favorites' ? (
          viewingGroup ? (
            <div className="pt-4">
              <GroupResultsKmb
                lang={lang}
                groupName={viewingGroup.name}
                members={viewingMembers}
                onBack={() => setViewingGroupId(null)}
                onOpenInStops={() => handleOpenInStops(viewingGroup)}
              />
            </div>
          ) : (
            <div className="grid items-start gap-4 pt-4 lg:grid-cols-[270px_minmax(0,1fr)] lg:gap-6">
              <div className="min-w-0 space-y-4 lg:sticky lg:top-[4.5rem]">
                <div className="relative">
                  <Search className="text-on-surface-variant absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder={t('favorites.searchPlaceholder')}
                    className="h-10 rounded-full pl-9 text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-on-surface-variant hover:text-on-surface absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1"
                      aria-label={t('favorites.clear')}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {favoritesGroups.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {groupFilterOptions.map((option) => (
                      <Button
                        key={option.id}
                        variant={selectedGroup === option.id ? 'default' : 'outline'}
                        size="sm"
                        className="rounded-full text-xs"
                        onClick={() => setSelectedGroup(option.id)}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </div>
                )}

                <GroupsEditor
                  favoritesGroups={favoritesGroups}
                  favorites={favorites}
                  t={t}
                  onAdd={addFavoriteGroup}
                  onRename={renameFavoriteGroup}
                  onDelete={deleteFavoriteGroup}
                  onViewGroup={handleViewGroup}
                  onOpenInStops={handleOpenInStops}
                />

                {activeGroup && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="rounded-full"
                      onClick={() => handleViewGroup(activeGroup)}
                      disabled={activeGroupStopCount === 0}
                    >
                      <Eye className="h-4 w-4" />
                      <span className="ml-1.5">{t('favorites.viewGroup')}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="rounded-full"
                      onClick={() => handleOpenInStops(activeGroup)}
                      disabled={activeGroupStopCount === 0}
                    >
                      <MapPin className="h-4 w-4" />
                      <span className="ml-1.5">{t('favorites.openInStops')}</span>
                    </Button>
                    {activeGroupStopCount === 0 && (
                      <span className="text-on-surface-variant m3-body-md">
                        {t('favorites.noStopsInGroup')}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                {favorites.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                    <Heart className="text-on-surface-variant h-10 w-10 opacity-40" />
                    <div className="m3-body-lg text-on-surface font-medium">
                      {t('favorites.noFavorites')}
                    </div>
                    <div className="text-on-surface-variant m3-body-md max-w-[16rem]">
                      {t('favorites.noFavoritesHint')}
                    </div>
                  </div>
                ) : filteredFavorites.length === 0 ? (
                  <div className="text-on-surface-variant m3-body-md py-8 text-center">
                    {t('errors.noResults')}
                  </div>
                ) : isFiltering ? (
                  <StaggerList>
                    {filteredFavorites.map((f, idx) => (
                      <FavoriteRow
                        key={f.id}
                        item={f}
                        lang={lang}
                        maps={maps}
                        favoritesGroups={favoritesGroups}
                        t={t}
                        onSelect={onSelect}
                        onTogglePin={toggleFavoritePin}
                        onAssignGroup={assignFavoriteGroup}
                        onDelete={removeFavorite}
                        staggerClass={staggerClassForIndex(idx)}
                      />
                    ))}
                  </StaggerList>
                ) : (
                  <div className="space-y-4">
                    {pinnedItems.length > 0 && (
                      <div className="ui-cv-auto space-y-2">
                        <div className="text-on-surface-variant m3-label-md px-1">
                          {t('favorites.pinned')}
                        </div>
                        {canDragPinned ? (
                          <Reorder.Group
                            axis="y"
                            values={pinnedItems}
                            onReorder={handleReorderPinned}
                            className="space-y-2"
                          >
                            {pinnedItems.map((f, idx) => (
                              <FavoriteRow
                                key={f.id}
                                item={f}
                                lang={lang}
                                maps={maps}
                                favoritesGroups={favoritesGroups}
                                t={t}
                                onSelect={onSelect}
                                onTogglePin={toggleFavoritePin}
                                onAssignGroup={assignFavoriteGroup}
                                onDelete={removeFavorite}
                                draggable
                                staggerClass={staggerClassForIndex(idx)}
                                onMoveUp={() => moveFavorite(f.id, 'up')}
                                onMoveDown={() => moveFavorite(f.id, 'down')}
                                disableMoveUp={idx === 0}
                                disableMoveDown={idx === pinnedItems.length - 1}
                              />
                            ))}
                          </Reorder.Group>
                        ) : (
                          <div className="space-y-2">
                            {pinnedItems.map((f, idx) => (
                              <FavoriteRow
                                key={f.id}
                                item={f}
                                lang={lang}
                                maps={maps}
                                favoritesGroups={favoritesGroups}
                                t={t}
                                onSelect={onSelect}
                                onTogglePin={toggleFavoritePin}
                                onAssignGroup={assignFavoriteGroup}
                                onDelete={removeFavorite}
                                motionEnabled={false}
                                staggerClass={staggerClassForIndex(idx)}
                                onMoveUp={() => moveFavorite(f.id, 'up')}
                                onMoveDown={() => moveFavorite(f.id, 'down')}
                                disableMoveUp={idx === 0}
                                disableMoveDown={idx === pinnedItems.length - 1}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {unpinnedItems.length > 0 && (
                      <div className="ui-cv-auto space-y-2">
                        <div className="text-on-surface-variant m3-label-md px-1">
                          {t('favorites.unpinned')}
                        </div>
                        {canDragUnpinned ? (
                          <Reorder.Group
                            axis="y"
                            values={unpinnedItems}
                            onReorder={handleReorderUnpinned}
                            className="space-y-2"
                          >
                            {unpinnedItems.map((f, idx) => (
                              <FavoriteRow
                                key={f.id}
                                item={f}
                                lang={lang}
                                maps={maps}
                                favoritesGroups={favoritesGroups}
                                t={t}
                                onSelect={onSelect}
                                onTogglePin={toggleFavoritePin}
                                onAssignGroup={assignFavoriteGroup}
                                onDelete={removeFavorite}
                                draggable
                                staggerClass={staggerClassForIndex(idx)}
                                onMoveUp={() => moveFavorite(f.id, 'up')}
                                onMoveDown={() => moveFavorite(f.id, 'down')}
                                disableMoveUp={idx === 0}
                                disableMoveDown={idx === unpinnedItems.length - 1}
                              />
                            ))}
                          </Reorder.Group>
                        ) : (
                          <div className="space-y-2">
                            {unpinnedItems.map((f, idx) => (
                              <FavoriteRow
                                key={f.id}
                                item={f}
                                lang={lang}
                                maps={maps}
                                favoritesGroups={favoritesGroups}
                                t={t}
                                onSelect={onSelect}
                                onTogglePin={toggleFavoritePin}
                                onAssignGroup={assignFavoriteGroup}
                                onDelete={removeFavorite}
                                motionEnabled={false}
                                staggerClass={staggerClassForIndex(idx)}
                                onMoveUp={() => moveFavorite(f.id, 'up')}
                                onMoveDown={() => moveFavorite(f.id, 'down')}
                                disableMoveUp={idx === 0}
                                disableMoveDown={idx === unpinnedItems.length - 1}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="space-y-4 pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-on-surface-variant m3-body-md">{t('favorites.tip')}</div>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearRecents}
                className="rounded-xl"
                disabled={!recents.length}
              >
                {t('favorites.clear')}
              </Button>
            </div>

            {recents.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                <History className="text-on-surface-variant h-10 w-10 opacity-40" />
                <div className="m3-body-lg text-on-surface font-medium">
                  {t('favorites.noRecent')}
                </div>
                <div className="text-on-surface-variant m3-body-md max-w-[16rem]">
                  {t('favorites.noRecentHint')}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {groupedRecents.map((group) => (
                  <div key={group.label} className="space-y-2">
                    <div className="text-on-surface-variant m3-label-md px-1">{group.label}</div>
                    <StaggerList>
                      {group.items.map((r, idx) => (
                        <RecentRow
                          key={`${r.id}-${r.at}`}
                          item={r}
                          lang={lang}
                          maps={maps}
                          dateFormatter={dateFormatter}
                          onSelect={onSelect}
                          staggerClass={staggerClassForIndex(idx)}
                        />
                      ))}
                    </StaggerList>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
