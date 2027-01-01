'use client'

import * as React from 'react'

import { LrtStationSearch } from '@/components/eta/lrt-stop-search'
import { StationPane } from '@/components/eta/station-pane'
import type { LrtStationSearchItem, UiLanguage } from '@/lib/eta/types'
import { useLrtSchedule } from '@/lib/eta/use-lrt-schedule'
import type { StopSelectionItem } from '@/lib/eta/stop-selection'
import { setLrtPaneState } from '@/lib/eta/pane-store'

export type LrtPaneState = {
  title: string
  lang: UiLanguage
  stationId?: string
  schedule: ReturnType<typeof useLrtSchedule>['schedule']
  error?: string | null
  stale?: boolean
  lastUpdatedAt?: number | null
  onRefresh: () => void
  loading: boolean
}

type Props = {
  lang: UiLanguage
  stations: LrtStationSearchItem[]
  onRegisterRefresh: (refresh: () => Promise<void>) => void
  selectedItem?: StopSelectionItem | null
}

export function LrtPane({ lang, stations, onRegisterRefresh, selectedItem }: Props) {
  const {
    stationId,
    setStationId,
    schedule,
    loading,
    refresh,
    title,
    error,
    stale,
    lastUpdatedAt,
  } = useLrtSchedule({
    stations,
    lang,
  })

  const refreshRef = React.useRef(refresh)
  React.useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])
  const stableOnRefresh = React.useCallback(() => {
    void refreshRef.current({ toastOnError: true })
  }, [])

  React.useEffect(() => {
    onRegisterRefresh(() => refreshRef.current({ toastOnError: false }))
  }, [onRegisterRefresh])

  const paneState = React.useMemo<LrtPaneState>(
    () => ({
      title,
      lang,
      stationId,
      schedule,
      loading,
      error,
      stale,
      lastUpdatedAt,
      onRefresh: stableOnRefresh,
    }),
    [error, lang, lastUpdatedAt, loading, stableOnRefresh, schedule, stale, stationId, title]
  )

  React.useEffect(() => {
    setLrtPaneState(paneState)
  }, [paneState])

  React.useEffect(() => {
    if (!selectedItem || selectedItem.mode !== 'lrt') return
    setStationId(selectedItem.stationId)
  }, [selectedItem, setStationId])

  return (
    <StationPane
      search={
        <LrtStationSearch
          lang={lang}
          stations={stations}
          selectedStationId={stationId}
          onSelect={(station) => {
            // When the station changes, the useLrtSchedule effect fires the
            // fetch. Only refresh explicitly when reselecting the same
            // station, which would not trigger the effect.
            if (station.stationId === stationId) {
              void refresh({ toastOnError: false, stationId: station.stationId })
            } else {
              setStationId(station.stationId)
            }
          }}
        />
      }
    />
  )
}
