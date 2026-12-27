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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { TimetableVariantInfo } from '@/lib/eta/headway/route-timetable'
import { useTranslations } from '@/lib/eta/i18n'
import { pickRouteNoticeCompany } from '@/lib/eta/route-notices'
import type { UiLanguage } from '@/lib/eta/types'
import { cn } from '@/lib/utils'

type RouteInfoTab = 'timetable' | 'notices'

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
  const [tab, setTab] = React.useState<RouteInfoTab>('timetable')
  const hasNotices = pickRouteNoticeCompany({ co: co ?? undefined, operators }) !== null
  const saveButton = (
    <FavoriteSaveButton onSave={onSave} label={t('common.save')} className="shrink-0 px-3.5" />
  )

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
          <div className="min-w-0 space-y-4 p-5 sm:p-6">
            <DialogHeader className="sr-only">
              <DialogTitle>{t('common.routeDetails')}</DialogTitle>
              <DialogDescription>{t('kmb.scheduleFullTitle')}</DialogDescription>
            </DialogHeader>
            <Tabs
              value={tab}
              onValueChange={(value) => setTab(value as RouteInfoTab)}
              className="min-w-0 gap-4"
            >
              <div className="flex min-w-0 items-center gap-2 pr-10">
                <TabsList className="bg-surface-container-high text-on-surface-variant m3-label-lg h-11 w-full min-w-0 flex-1 rounded-full p-1">
                  <TabsTrigger
                    value="timetable"
                    className="m3-label-lg data-[state=active]:bg-surface-container-lowest data-[state=active]:text-on-surface h-full flex-1 rounded-full px-3 data-[state=active]:shadow-sm"
                  >
                    <CalendarDays className="h-4 w-4" aria-hidden />
                    {t('kmb.scheduleTitle')}
                  </TabsTrigger>
                  <TabsTrigger
                    value="notices"
                    className="m3-label-lg data-[state=active]:bg-surface-container-lowest data-[state=active]:text-on-surface h-full flex-1 rounded-full px-3 data-[state=active]:shadow-sm"
                  >
                    <Megaphone className="h-4 w-4" aria-hidden />
                    {t('kmb.notices')}
                  </TabsTrigger>
                </TabsList>
                {saveButton}
              </div>
              <TabsContent value="timetable" className="min-w-0">
                <FullTimetable
                  baseKey={variantKey}
                  lang={lang}
                  variants={options}
                  currentKey={currentKey ?? undefined}
                />
              </TabsContent>
              <TabsContent value="notices" className="min-w-0">
                <RouteNotices co={co} operators={operators} route={route} lang={lang} />
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <div className="min-w-0 space-y-4 p-5 sm:p-6">
            <DialogHeader className="flex-row items-center justify-between gap-3 pr-10 text-left">
              <DialogTitle className="text-on-surface m3-title-lg min-w-0">
                {t('common.routeDetails')}
              </DialogTitle>
              {saveButton}
            </DialogHeader>
            <FullTimetable
              baseKey={variantKey}
              lang={lang}
              variants={options}
              currentKey={currentKey ?? undefined}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
