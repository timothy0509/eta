'use client'

import { CalendarDays, ChevronRight } from 'lucide-react'
import * as React from 'react'

import { BandLabel, FullTimetable } from '@/components/eta/route-details-dialog'
import type { TimetableVariantInfo } from '@/lib/eta/headway/route-timetable'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { buildTimetableBands } from '@/lib/eta/headway/bands'
import { getDayType, resolveVariantKey } from '@/lib/eta/headway/lookup'
import { useHeadwayIndex } from '@/lib/eta/headway/use-headway-schedule'
import { useTranslations } from '@/lib/eta/i18n'
import type { UiLanguage } from '@/lib/eta/types'
import { cn } from '@/lib/utils'

/**
 * Timetable popup for the route view. The trigger looks like the old
 * collapsed row (title plus today's day type) and the dialog reuses the
 * stop-mode FullTimetable with day tabs, so alternate days work the same
 * way in both places. Renders null while the index loads (or fails) and
 * when the variant is unknown; in bar mode a disabled placeholder holds
 * the slot instead so the control row never shifts.
 */
export function RouteScheduleSection({
  variantKey,
  lang,
  className,
  bar = false,
  labelClassName,
  variants,
  currentKey,
}: {
  variantKey: string
  lang: UiLanguage
  className?: string
  /**
   * Compact pill trigger for the route control bar (icon plus a short
   * label, no chevron) instead of the full-width details row.
   */
  bar?: boolean
  /** Extra classes for the trigger label, e.g. hiding it for icon-only. */
  labelClassName?: string
  /** Route variants for labeling directions and special timetables. */
  variants?: TimetableVariantInfo[]
  /** Currently selected variant key in the route controls. */
  currentKey?: string | null
}) {
  const index = useHeadwayIndex()
  const { t } = useTranslations(lang)

  const band = React.useMemo(() => {
    if (!index) return null
    const resolved = resolveVariantKey(index.variants, variantKey)
    if (!resolved) return null
    const schedule = index.variants[resolved]
    if (!schedule) return null
    // The button stays visible whenever any day has timetable data, but
    // the label names the band the dialog will actually open on (mirroring
    // FullTimetable's default tab) instead of always claiming today.
    const bands = buildTimetableBands(schedule, null)
    if (bands.length === 0) return null
    // Recomputed when timetable inputs change; reading the current day here is intentional.
    // oxlint-disable-next-line react/purity
    const today = getDayType(new Date(), index.holidays)
    return bands.find((entry) => entry.days.includes(today)) ?? bands[0]!
  }, [index, variantKey])

  if (!band) {
    // In the control bar the timetable holds a fixed 1-share slot, so a
    // missing timetable renders as a disabled placeholder instead of null:
    // vanishing would stretch the save button and shift the row every time
    // the variant changes. The full-width row keeps the old null behavior.
    if (!bar) return null
    return (
      <button
        type="button"
        disabled
        data-collapsible-button
        aria-disabled="true"
        aria-label={t('kmb.scheduleTitle')}
        title={t('kmb.scheduleNoData')}
        className={cn(
          'bg-primary-container text-on-primary-container m3-label-lg inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-full px-3 opacity-40 focus-visible:outline-none',
          className
        )}
      >
        <CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
        <span className={cn('whitespace-nowrap', labelClassName)}>{t('kmb.scheduleTitle')}</span>
      </button>
    )
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        {bar ? (
          <button
            type="button"
            data-collapsible-button
            aria-label={t('kmb.scheduleTitle')}
            className={cn(
              'bg-primary-container text-on-primary-container m3-label-lg ui-press inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-full px-3 transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none',
              className
            )}
          >
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
            <span className={cn('whitespace-nowrap', labelClassName)}>
              {t('kmb.scheduleTitle')}
            </span>
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              'card-m3 text-on-surface m3-title-md ui-press inline-flex min-h-[48px] w-full items-center gap-2 px-4 py-3 text-left transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none',
              className
            )}
          >
            <CalendarDays className="text-on-surface-variant h-4 w-4 shrink-0" aria-hidden />
            {t('kmb.scheduleTitle')}
            <span className="text-on-surface-variant m3-label-md font-normal">
              <BandLabel band={band} lang={lang} />
            </span>
            <ChevronRight
              className="text-on-surface-variant ml-auto h-4 w-4 shrink-0"
              aria-hidden
            />
          </button>
        )}
      </DialogTrigger>
      <DialogContent className="bg-surface-container-low max-h-[85dvh] gap-0 overflow-x-hidden overflow-y-auto rounded-3xl border-0 p-0 sm:max-w-xl">
        <div className="min-w-0 space-y-4 p-5 sm:p-6">
          <DialogHeader className="text-left">
            <DialogTitle className="text-on-surface m3-title-lg">
              {t('kmb.scheduleFullTitle')}
            </DialogTitle>
            <DialogDescription className="text-on-surface-variant m3-body-md">
              {t('kmb.scheduleTitle')}
            </DialogDescription>
          </DialogHeader>
          <FullTimetable
            baseKey={variantKey}
            lang={lang}
            variants={variants}
            currentKey={currentKey ?? undefined}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
