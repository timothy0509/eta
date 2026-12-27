'use client'

import { ExternalLink, Megaphone } from 'lucide-react'
import * as React from 'react'

import { useTranslations } from '@/lib/eta/i18n'
import { pickLang } from '@/lib/eta/pick-lang'
import {
  fetchRouteNotices,
  normalizeRouteNumber,
  pickRouteNoticeCompany,
  type RouteNotice,
} from '@/lib/eta/route-notices'
import type { UiLanguage } from '@/lib/eta/types'
import { cn } from '@/lib/utils'

/**
 * Bus-company notices for the route currently open in route mode. Rendered
 * inside the route info dialog's notices tab, so it always shows a loading,
 * empty, or list state for notice-capable routes.
 */
export function RouteNotices({
  co,
  operators,
  route,
  lang,
  className,
}: {
  co?: string | null
  operators?: readonly string[]
  route: string
  lang: UiLanguage
  className?: string
}) {
  const { t } = useTranslations(lang)
  const company = pickRouteNoticeCompany({ co: co ?? undefined, operators })
  const routeNumber = normalizeRouteNumber(route)
  const requestKey = company && routeNumber ? `${company}:${routeNumber}` : ''
  const [state, setState] = React.useState<{ key: string; notices: RouteNotice[] } | null>(null)

  React.useEffect(() => {
    if (!company || !routeNumber) return
    const key = `${company}:${routeNumber}`
    const controller = new AbortController()
    let cancelled = false
    fetchRouteNotices({ company, route: routeNumber }, { signal: controller.signal })
      .then((notices) => {
        if (!cancelled) setState({ key, notices })
      })
      .catch(() => {
        if (!cancelled) setState({ key, notices: [] })
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [company, routeNumber])

  if (!company || !requestKey) return null

  const loading = state?.key !== requestKey

  if (loading) {
    return (
      <div
        className={cn('bg-surface-container-high ui-shimmer h-20 rounded-xl', className)}
        aria-hidden
      />
    )
  }

  const notices = state?.notices ?? []
  if (notices.length === 0) {
    return (
      <div className={cn('text-on-surface-variant m3-body-md py-2', className)} role="status">
        {t('kmb.noNotices')}
      </div>
    )
  }

  return (
    <ul className={cn('space-y-1.5', className)}>
      {notices.map((notice) => {
        const title = pickLang(notice.title, lang).trim() || notice.title.tc || notice.title.en
        if (!notice.url) {
          return (
            <li
              key={notice.id}
              className="text-on-surface bg-surface-container m3-body-md flex items-start gap-2.5 rounded-2xl px-3 py-2.5"
            >
              <Megaphone className="text-primary mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 break-words">{title}</span>
            </li>
          )
        }
        return (
          <li key={notice.id}>
            <a
              href={notice.url}
              target="_blank"
              rel="noopener noreferrer"
              title={title}
              className="text-on-surface bg-surface-container hover:bg-surface-container-high focus-visible:ring-primary/40 m3-body-md ui-press flex min-h-[48px] items-start gap-2.5 rounded-2xl px-3 py-2.5 transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              <Megaphone className="text-primary mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 break-words">{title}</span>
              <ExternalLink
                className="text-on-surface-variant mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden
              />
            </a>
          </li>
        )
      })}
    </ul>
  )
}
