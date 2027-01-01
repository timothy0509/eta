'use client'

import { Check, Plus } from 'lucide-react'
import * as React from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/shallow'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslations } from '@/lib/eta/i18n'
import type { UiLanguage } from '@/lib/eta/types'
import { cn } from '@/lib/utils'
import type { ViewEntry } from '@/lib/eta/views'
import { useAppStore } from '@/lib/store'

type Props = {
  lang: UiLanguage
  entry: ViewEntry | null
}

export function AddToViewButton({ lang, entry }: Props) {
  const { t, tWithParams } = useTranslations(lang)
  const { views } = useAppStore(useShallow((s) => ({ views: s.views })))
  const addViewEntry = useAppStore((s) => s.addViewEntry)
  const createView = useAppStore((s) => s.createView)
  const setActiveViewId = useAppStore((s) => s.setActiveViewId)
  const [open, setOpen] = React.useState(false)
  const [newName, setNewName] = React.useState('')

  const resetAndClose = () => {
    setNewName('')
    setOpen(false)
  }

  const handleAdd = (viewId: string, viewName: string) => {
    if (!entry) return
    const view = views.find((item) => item.id === viewId)
    const already = Boolean(view?.entries.some((item) => item.id === entry.id))
    addViewEntry(viewId, entry)
    setActiveViewId(viewId)
    toast.success(
      already
        ? tWithParams('views.alreadyInView', { view: viewName })
        : tWithParams('views.addedTo', { view: viewName })
    )
    resetAndClose()
  }

  const handleCreate = () => {
    if (!entry) return
    const name = newName.trim()
    if (!name) return
    const id = createView(name)
    if (!id) return
    addViewEntry(id, entry)
    toast.success(tWithParams('views.addedTo', { view: name }))
    resetAndClose()
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="secondary"
          aria-label={t('views.addToView')}
          title={entry ? t('views.addToView') : t('views.cannotAddQuery')}
          disabled={!entry}
          className="ui-press min-h-[44px] rounded-full shadow-sm"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden />
          <span>{t('views.addToView')}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="bg-surface-container-low text-on-surface w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-[var(--outline-variant)]/20 p-3 shadow-xl"
      >
        <div className="mb-2">
          <h3 className="m3-title-md">{t('views.addToViewTitle')}</h3>
          <p className="text-on-surface-variant m3-label-md mt-0.5">{t('views.addToViewHint')}</p>
        </div>

        {views.length > 0 ? (
          <div className="max-h-56 space-y-1 overflow-y-auto">
            {views.map((view) => {
              const already = Boolean(entry && view.entries.some((item) => item.id === entry.id))
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => handleAdd(view.id, view.name)}
                  className={cn(
                    'ui-press flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors',
                    already
                      ? 'bg-primary-container text-on-primary-container'
                      : 'text-on-surface hover:bg-surface-container'
                  )}
                >
                  <span className="m3-label-lg min-w-0 flex-1 truncate">{view.name}</span>
                  <span className="m3-label-md shrink-0 opacity-70">
                    {tWithParams('views.combosCount', { count: view.entries.length })}
                  </span>
                  {already ? <Check className="h-4 w-4 shrink-0" aria-hidden /> : null}
                </button>
              )
            })}
          </div>
        ) : (
          <p className="text-on-surface-variant m3-body-md py-2">{t('views.noViews')}</p>
        )}

        <div className="border-outline-variant/20 mt-3 space-y-2 border-t pt-3">
          <label className="m3-label-md text-on-surface-variant block" htmlFor="new-view-name">
            {t('views.createFirstView')}
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="new-view-name"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                handleCreate()
              }}
              placeholder={t('views.newViewPlaceholder')}
              className="h-9 min-w-0 flex-1 rounded-xl text-sm"
            />
            <Button
              size="sm"
              className="h-9 shrink-0 rounded-xl"
              disabled={!newName.trim()}
              onClick={handleCreate}
            >
              {t('views.createView')}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
