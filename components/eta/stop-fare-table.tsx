'use client'

import * as React from 'react'

import { isHolidayFareDay } from '@/lib/eta/fare-day'
import { mapRouteStopsToFareIndices, resolveFareVariantForStop } from '@/lib/eta/fares/lookup'
import { formatFareHkd } from '@/lib/eta/format'
import { useFareIndex } from '@/lib/eta/fares/use-fare-index'
import { getEtaDbHolidays, getEtaDbIndexes } from '@/lib/eta/direct/eta-db'
import { findRouteEntryByFamily, parseVariantKey, routeVariantKey } from '@/lib/eta/eta-db-index'
import { getFaresBySeq } from '@/lib/eta/kmb-fare-sections'
import { fetchKmbRouteStops, fetchKmbStops, type KmbRouteStopLite } from '@/lib/eta/client'
import type { Company } from 'hk-bus-eta'
import { useTranslations } from '@/lib/eta/i18n'
import { parseKmbStopNameCached } from '@/lib/eta/kmb-stop-name'
import { pickLang } from '@/lib/eta/pick-lang'
import { isKmbStop } from '@/lib/eta/types'
import type { UiLanguage } from '@/lib/eta/types'
import { useTickingNow } from '@/lib/eta/use-ticking-now'

type FareRow = {
  stopName: string
  hkd: number
}

function matchesVariant(stop: KmbRouteStopLite, variant: ReturnType<typeof parseVariantKey>) {
  if (!variant) return false
  if (
    String(stop.co ?? '').toLowerCase() !== variant.co ||
    String(stop.route ?? '').toUpperCase() !== variant.route ||
    String(stop.bound ?? '') !== variant.bound ||
    String(stop.serviceType ?? '') !== variant.serviceType
  ) {
    return false
  }
  return !variant.gtfsId || String(stop.gtfsId ?? '') === variant.gtfsId
}

/**
 * Fares from one boarding stop to each alighting stage, using the TD GTFS
 * origin/destination matrix. Renders nothing only when the variant has no
 * compiled table or the boarding stop has no fare rows.
 */
export function StopFareTable({
  variantKey,
  stopId,
  lang,
}: {
  variantKey: string
  stopId: string | null
  lang: UiLanguage
}) {
  const fareIndex = useFareIndex()
  const { t, tWithParams } = useTranslations(lang)
  const variant = React.useMemo(() => parseVariantKey(variantKey), [variantKey])
  const tick = useTickingNow(60_000)
  const nowMinute = Math.floor(tick / 60_000)
  const isHoliday = React.useMemo(() => {
    if (!fareIndex) return false
    return isHolidayFareDay(new Date(nowMinute * 60_000), fareIndex.holidays ?? [])
  }, [fareIndex, nowMinute])
  const resolvedFare = React.useMemo(
    () => resolveFareVariantForStop(fareIndex, variantKey, stopId),
    [fareIndex, variantKey, stopId]
  )
  // On holidays, use the compiled holiday matrix when present. Routes with
  // only a stop-to-terminus holiday table keep the single-row fallback below.
  const fare = React.useMemo(() => {
    if (!resolvedFare) return null
    if (isHoliday && resolvedFare.holidayFares) {
      return { stops: resolvedFare.stops, fares: resolvedFare.holidayFares }
    }
    return resolvedFare
  }, [resolvedFare, isHoliday])
  const useHolidayFallback = React.useMemo(
    () =>
      Boolean(
        resolvedFare && isHoliday && resolvedFare.hasHolidayFares && !resolvedFare.holidayFares
      ),
    [resolvedFare, isHoliday]
  )
  const inputKey = `${variantKey}|${stopId ?? ''}|${lang}`
  const [result, setResult] = React.useState<{ key: string; rows: FareRow[] } | null>(null)
  const rows = result?.key === inputKey ? result.rows : []

  React.useEffect(() => {
    if ((!fare && !useHolidayFallback) || !variant || !stopId) return
    let cancelled = false
    Promise.all([
      fetchKmbRouteStops(),
      fetchKmbStops(),
      useHolidayFallback ? Promise.all([getEtaDbIndexes(), getEtaDbHolidays()]) : null,
    ])
      .then(([routeStops, allStops, holidayData]) => {
        if (cancelled) return
        const variantStops = routeStops.filter((stop) => matchesVariant(stop, variant))
        const appIndex = variantStops.findIndex((stop) => stop.stopId === stopId)
        const stopById = new Map(allStops.map((stop) => [stop.stopId, stop]))
        const stopLabel = (destStopId: string) => {
          const stop = stopById.get(destStopId)
          const fullName = stop
            ? pickLang({ en: stop.nameEn, tc: stop.nameTc, sc: stop.nameSc }, lang)
            : destStopId
          const parsed = stop
            ? parseKmbStopNameCached(fullName, { isKmb: isKmbStop(stop), lang })
            : null
          return parsed?.name ?? fullName
        }

        if (useHolidayFallback && holidayData) {
          const [{ routeVariantIndex }, holidays] = holidayData
          const key = routeVariantKey({
            co: variant.co as Company,
            route: variant.route,
            bound: variant.bound,
            serviceType: variant.serviceType,
            gtfsId: variant.gtfsId,
          })
          const entry =
            routeVariantIndex.get(key) ??
            findRouteEntryByFamily(routeVariantIndex, {
              co: variant.co as Company,
              route: variant.route,
              bound: variant.bound,
              serviceType: variant.serviceType,
            })
          const faresBySeq = entry
            ? getFaresBySeq(entry, variant.co, {
                date: new Date(),
                holidays,
                entries: routeVariantIndex,
              })
            : {}
          const seq = appIndex >= 0 ? variantStops[appIndex]?.seq : undefined
          const price = seq !== undefined ? faresBySeq[seq] : undefined
          const terminusStopId = variantStops[variantStops.length - 1]?.stopId
          if (price === undefined || !terminusStopId) {
            setResult({ key: inputKey, rows: [] })
            return
          }
          setResult({
            key: inputKey,
            rows: [{ stopName: stopLabel(terminusStopId), hkd: price }],
          })
          return
        }

        if (!fare) {
          setResult({ key: inputKey, rows: [] })
          return
        }
        const mapping = mapRouteStopsToFareIndices(fare, variantStops)
        // Fall back to the fare table's own stop list when the route-stop
        // projection misses the variant or maps the stop to -1, so a valid
        // ETA row still gets fares.
        const mapped = appIndex >= 0 ? (mapping[appIndex] ?? -1) : -1
        const from = mapped >= 0 ? mapped : fare.stops.indexOf(stopId)
        const ranges = from >= 0 ? (fare.fares[from] ?? []) : []
        if (!ranges || ranges.length === 0) {
          setResult({ key: inputKey, rows: [] })
          return
        }

        const next: FareRow[] = []
        for (const [end, price] of ranges) {
          const destStopId = fare.stops[end]
          if (!destStopId) continue
          next.push({
            stopName: stopLabel(destStopId),
            hkd: price,
          })
        }
        setResult({ key: inputKey, rows: next })
      })
      .catch(() => {
        if (!cancelled) setResult({ key: inputKey, rows: [] })
      })
    return () => {
      cancelled = true
    }
  }, [fare, useHolidayFallback, variant, stopId, inputKey, lang])

  if (rows.length === 0) return null

  return (
    <section aria-label={t('kmb.faresFromStop')} className="min-w-0">
      <div className="text-on-surface-variant m3-label-md mb-2">{t('kmb.faresFromStop')}</div>
      <ul className="bg-surface-container-high divide-outline-variant/20 divide-y rounded-2xl px-3.5">
        {rows.map((row, index) => (
          <li key={`${row.hkd}:${index}`} className="flex items-center gap-3 py-2">
            <span className="text-on-surface m3-body-md min-w-0 flex-1 truncate">
              {tWithParams('kmb.fareUpTo', { stop: row.stopName })}
            </span>
            <span className="text-on-surface font-tabular m3-body-md shrink-0 font-medium">
              {formatFareHkd(row.hkd)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
