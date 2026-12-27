'use client'

import { Check, ChevronDown } from 'lucide-react'
import * as React from 'react'

import { RouteInfoDialog } from '@/components/eta/route-info-dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslations } from '@/lib/eta/i18n'
import { formatKmbRouteEndpointName } from '@/lib/eta/kmb-stop-name'
import { normalizeOperator } from '@/lib/eta/operator-colors'
import { pickLang } from '@/lib/eta/pick-lang'
import { formatRouteVariantStopNote, type RouteVariantStopNote } from '@/lib/eta/route-variant-note'
import type { UiLanguage } from '@/lib/eta/types'
import { cn } from '@/lib/utils'

/** Minimal variant shape the route control bar needs to label its options. */
export type RouteControlOption = {
  key: string
  co: string
  bound: string
  serviceType: string
  operators: string[]
  origin: { en: string; tc: string; sc: string }
  destination: { en: string; tc: string; sc: string }
  /** Concise stop difference for this special variant, shown as a subtitle. */
  stopNote?: RouteVariantStopNote
}

function directionLabel(bound: string, t: (key: string) => string): string | null {
  if (bound === 'I') return t('common.inbound')
  if (bound === 'O') return t('common.outbound')
  return bound.trim() || null
}

function destinationLabel(option: RouteControlOption, lang: UiLanguage): string {
  return formatKmbRouteEndpointName(pickLang(option.destination, lang), {
    co: option.co,
    lang,
  })
}

/** Operator and special-service suffix, mirroring the old variant pills. */
function suffixLabel(option: RouteControlOption, showOperator: boolean): string | null {
  const head = showOperator ? normalizeOperator(option.co).toUpperCase() : ''
  const tail = option.serviceType !== '1' ? `· ${option.serviceType}` : ''
  return `${head} ${tail}`.trim() || null
}

function optionTitle(
  option: RouteControlOption,
  lang: UiLanguage,
  t: (key: string) => string,
  showOperator: boolean
): string {
  return [directionLabel(option.bound, t), destinationLabel(option, lang)]
    .concat(suffixLabel(option, showOperator) ?? [])
    .filter(Boolean)
    .join(' ')
}

type SelectProps<T extends RouteControlOption> = {
  lang: UiLanguage
  options: T[]
  currentKey: string | null
  onSelect: (option: T) => void
  showOperator?: boolean
  className?: string
  /** Ref to the trigger's destination span, so the bar can detect truncation. */
  destinationRef?: React.Ref<HTMLSpanElement>
}

/**
 * Direction plus route-variant picker as a single dropdown button. The
 * trigger keeps the current direction and destination fully visible; the
 * menu lists every variant with the selected one checked.
 */
export function RouteVariantSelect<T extends RouteControlOption>({
  lang,
  options,
  currentKey,
  onSelect,
  showOperator = false,
  className,
  destinationRef,
}: SelectProps<T>) {
  const { t, tWithParams } = useTranslations(lang)
  const [open, setOpen] = React.useState(false)
  const current = options.find((option) => option.key === currentKey) ?? options[0]
  if (!current) return null
  const single = options.length < 2
  const direction = directionLabel(current.bound, t)
  const destination = destinationLabel(current, lang)
  const suffix = suffixLabel(current, showOperator)
  const normalOptions = options.filter((option) => String(option.serviceType ?? '').trim() === '1')
  const specialOptions = options.filter((option) => String(option.serviceType ?? '').trim() !== '1')
  const groups = [
    { key: 'normal', label: t('kmb.scheduleNormal'), options: normalOptions },
    { key: 'special', label: t('kmb.scheduleSpecial'), options: specialOptions },
  ].filter((group) => group.options.length > 0)
  const showGroupHeadings = groups.length > 1 || specialOptions.length > 0

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={single}
          aria-haspopup="listbox"
          aria-expanded={open}
          title={optionTitle(current, lang, t, showOperator)}
          className={cn(
            'bg-primary text-on-primary m3-label-lg ui-press inline-flex min-h-[44px] min-w-0 items-center gap-1 rounded-full px-3.5 transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none disabled:cursor-default disabled:hover:opacity-100',
            className
          )}
        >
          {direction ? <span className="shrink-0 font-semibold">{direction}</span> : null}{' '}
          <span ref={destinationRef} className="min-w-0 flex-1 truncate text-left">
            {destination}
          </span>
          {suffix ? <span className="m3-label-md shrink-0 opacity-80">{suffix}</span> : null}
          {single ? null : <ChevronDown className="h-4 w-4 shrink-0 opacity-80" aria-hidden />}
        </button>
      </PopoverTrigger>
      {single ? null : (
        <PopoverContent
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="bg-surface-container-low text-on-surface w-max max-w-[min(28rem,calc(100vw-1.5rem))] min-w-52 rounded-2xl border border-[var(--outline-variant)]/20 p-1.5 shadow-xl"
        >
          <div role="listbox" aria-label={t('common.route')} className="max-h-80 overflow-y-auto">
            {groups.map((group, groupIndex) => (
              <div
                key={group.key}
                role="group"
                aria-label={group.label}
                className={cn(
                  groupIndex > 0 && 'mt-1.5 border-t border-[var(--outline-variant)]/20 pt-1.5'
                )}
              >
                {showGroupHeadings ? (
                  <div
                    aria-hidden="true"
                    className="text-on-surface-variant m3-label-md px-3 pt-1.5 pb-1 font-semibold"
                  >
                    {group.label}
                  </div>
                ) : null}
                {group.options.map((option) => {
                  const selected = option.key === current.key
                  const suffix = suffixLabel(option, showOperator)
                  const via = formatRouteVariantStopNote(option.stopNote, lang, tWithParams)
                  return (
                    <button
                      key={option.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      title={optionTitle(option, lang, t, showOperator)}
                      onClick={() => {
                        onSelect(option)
                        setOpen(false)
                      }}
                      className={cn(
                        'ui-press flex min-h-[44px] w-full items-center gap-1.5 rounded-xl px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
                        selected
                          ? 'bg-primary-container text-on-primary-container'
                          : 'hover:bg-[var(--surface-container)]'
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="m3-label-lg block break-words">
                          {directionLabel(option.bound, t)}{' '}
                          <span className="font-normal">{destinationLabel(option, lang)}</span>
                          {suffix ? (
                            <span className="m3-label-md opacity-80"> {suffix}</span>
                          ) : null}
                        </span>
                        {via ? (
                          <span className="m3-label-md mt-0.5 block break-words opacity-75">
                            {via}
                          </span>
                        ) : null}
                      </span>
                      {selected ? <Check className="h-4 w-4 shrink-0" aria-hidden /> : null}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </PopoverContent>
      )}
    </Popover>
  )
}

type BarProps<T extends RouteControlOption> = SelectProps<T> & {
  /** Base variant key for the timetable lookup: co|route|bound|serviceType. */
  variantKey: string
  onSave: () => void
  /** Company/route identity used to decide whether notices are available. */
  co?: string | null
  operators?: readonly string[]
  route: string
}

/**
 * Route-view top controls: the route selector followed by the info button
 * that opens the timetable and notices dialog.
 */
export function RouteControlBar<T extends RouteControlOption>({
  lang,
  options,
  currentKey,
  onSelect,
  showOperator = false,
  variantKey,
  onSave,
  co,
  operators,
  route,
  className,
}: BarProps<T>) {
  const current = options.find((option) => option.key === currentKey) ?? options[0]

  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      <RouteVariantSelect
        lang={lang}
        options={options}
        currentKey={currentKey}
        onSelect={onSelect}
        showOperator={showOperator}
        className="min-w-0 flex-1"
      />
      <RouteInfoDialog
        lang={lang}
        options={options}
        currentKey={currentKey}
        variantKey={variantKey}
        onSave={onSave}
        co={co ?? current?.co}
        operators={operators ?? current?.operators}
        route={route}
      />
    </div>
  )
}
