'use client'

import { CalendarDays, Info, Megaphone } from 'lucide-react'
import * as React from 'react'

import { FavoriteSaveButton } from '@/components/eta/favorite-save-button'
import { FullTimetable } from '@/components/eta/route-details-dialog'
import { RouteNotices } from '@/components/eta/route-notices'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import type { TimetableVariantInfo } from '@/lib/eta/headway/route-timetable'
import { useHeadwayIndexState } from '@/lib/eta/headway/use-headway-schedule'
import { useTranslations } from '@/lib/eta/i18n'
import { pickRouteNoticeCompany } from '@/lib/eta/route-notices'
import type { UiLanguage } from '@/lib/eta/types'
import { useSlidingIndicator } from '@/lib/eta/use-sliding-indicator'
import { cn } from '@/lib/utils'

type RouteInfoTab = 'timetable' | 'notices'

const TABS: Array<{
  id: RouteInfoTab
  labelKey: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'timetable', labelKey: 'kmb.scheduleTitle', icon: CalendarDays },
  { id: 'notices', labelKey: 'kmb.notices', icon: Megaphone },
]

function RouteInfoTimetable({
  lang,
  options,
  currentKey,
  variantKey,
}: {
  lang: UiLanguage
  options: TimetableVariantInfo[]
  currentKey: string | null
  variantKey: string
}) {
  const { t } = useTranslations(lang)
  const { index, loaded } = useHeadwayIndexState()

  if (!loaded) {
    return <div className="bg-surface-container-high ui-shimmer h-24 rounded-xl" aria-hidden />
  }
  if (!index) {
    return <div className="text-on-surface-variant m3-body-md">{t('kmb.scheduleNoData')}</div>
  }
  return (
    <FullTimetable
      baseKey={variantKey}
      lang={lang}
      variants={options}
      currentKey={currentKey ?? undefined}
    />
  )
}

function RouteInfoTabs({
  lang,
  options,
  currentKey,
  variantKey,
  onSave,
  co,
  operators,
  route,
}: {
  lang: UiLanguage
  options: TimetableVariantInfo[]
  currentKey: string | null
  variantKey: string
  onSave: () => void
  co?: string | null
  operators?: readonly string[]
  route: string
}) {
  const { t } = useTranslations(lang)
  const [tab, setTab] = React.useState<RouteInfoTab>('timetable')
  const { containerRef, buttonRefs, indicator } = useSlidingIndicator<HTMLDivElement>(tab, lang)
  const activeIndex = TABS.findIndex((entry) => entry.id === tab)

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 items-center gap-2 pr-10">
        <div
          ref={containerRef}
          role="tablist"
          aria-label={t('common.routeDetails')}
          className="bg-surface-container-high/70 ring-outline-variant/20 relative flex min-w-0 flex-1 items-center rounded-full p-1 ring-1"
        >
          <span
            aria-hidden
            className="bg-primary ui-indicator-slide pointer-events-none absolute top-1 bottom-1 left-0 rounded-full shadow-sm"
            style={
              indicator.ready
                ? { transform: `translateX(${indicator.x}px)`, width: indicator.w }
                : {
                    left: `${(activeIndex / TABS.length) * 100}%`,
                    width: `${100 / TABS.length}%`,
                  }
            }
          />
          {TABS.map((entry) => {
            const Icon = entry.icon
            const active = tab === entry.id
            const nextTab: RouteInfoTab = entry.id === 'timetable' ? 'notices' : 'timetable'
            return (
              <button
                key={entry.id}
                ref={(el) => {
                  if (el) buttonRefs.current.set(entry.id, el)
                  else buttonRefs.current.delete(entry.id)
                }}
                type="button"
                role="tab"
                id={`route-info-tab-${entry.id}`}
                aria-selected={active}
                aria-controls={`route-info-panel-${entry.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(entry.id)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                  event.preventDefault()
                  setTab(nextTab)
                  requestAnimationFrame(() => buttonRefs.current.get(nextTab)?.focus())
                }}
                className={cn(
                  'ui-press m3-label-lg focus-visible:ring-primary/40 relative z-10 inline-flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1 leading-none transition-colors focus-visible:ring-2 focus-visible:outline-none sm:min-h-[36px]',
                  active ? 'text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className="leading-none">{t(entry.labelKey)}</span>
              </button>
            )
          })}
        </div>
        <FavoriteSaveButton onSave={onSave} label={t('common.save')} className="shrink-0 px-3.5" />
      </div>
      <div
        role="tabpanel"
        id={`route-info-panel-${tab}`}
        aria-labelledby={`route-info-tab-${tab}`}
        className="min-w-0 outline-none"
      >
        {tab === 'timetable' ? (
          <RouteInfoTimetable
            lang={lang}
            options={options}
            currentKey={currentKey}
            variantKey={variantKey}
          />
        ) : (
          <RouteNotices co={co} operators={operators} route={route} lang={lang} />
        )}
      </div>
    </div>
  )
}

/**
 * Route info button plus dialog. KMB/LWB routes get timetable and notice
 * tabs with the save button on the right of the tab bar; other operators skip
 * the tabs and show the timetable directly with the save button beside the
 * title.
 */
export function RouteInfoDialog({
  lang,
  options,
  currentKey,
  variantKey,
  onSave,
  co,
  operators,
  route,
  triggerClassName,
}: {
  lang: UiLanguage
  options: TimetableVariantInfo[]
  currentKey: string | null
  /** Base variant key for the timetable lookup: co|route|bound|serviceType. */
  variantKey: string
  onSave: () => void
  co?: string | null
  operators?: readonly string[]
  route: string
  triggerClassName?: string
}) {
  const { t } = useTranslations(lang)
  const hasNotices = pickRouteNoticeCompany({ co: co ?? undefined, operators }) !== null

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t('common.routeDetails')}
          title={t('common.routeDetails')}
          className={cn(
            'bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface ui-press focus-visible:ring-primary/40 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none',
            triggerClassName
          )}
        >
          <Info className="h-5 w-5" aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="bg-surface-container-low max-h-[85dvh] gap-0 overflow-x-hidden overflow-y-auto rounded-3xl border-0 p-0 sm:max-w-xl">
        {hasNotices ? (
          <div className="min-w-0 p-5 sm:p-6">
            <DialogHeader className="sr-only">
              <DialogTitle>{t('common.routeDetails')}</DialogTitle>
              <DialogDescription>{t('kmb.scheduleFullTitle')}</DialogDescription>
            </DialogHeader>
            <RouteInfoTabs
              lang={lang}
              options={options}
              currentKey={currentKey}
              variantKey={variantKey}
              onSave={onSave}
              co={co}
              operators={operators}
              route={route}
            />
          </div>
        ) : (
          <div className="min-w-0 space-y-4 p-5 sm:p-6">
            <DialogHeader className="flex-row items-center justify-between gap-3 pr-10 text-left">
              <div className="min-w-0">
                <DialogTitle className="text-on-surface m3-title-lg min-w-0">
                  {t('common.routeDetails')}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {t('kmb.scheduleFullTitle')}
                </DialogDescription>
              </div>
              <FavoriteSaveButton
                onSave={onSave}
                label={t('common.save')}
                className="shrink-0 px-3.5"
              />
            </DialogHeader>
            <RouteInfoTimetable
              lang={lang}
              options={options}
              currentKey={currentKey}
              variantKey={variantKey}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
