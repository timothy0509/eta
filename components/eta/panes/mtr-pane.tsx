'use client'

import * as React from 'react'

import { MtrStationSearch } from '@/components/eta/station-search'
import { StationPane } from '@/components/eta/station-pane'
import type { MtrStationSearchItem, UiLanguage } from '@/lib/eta/types'
import { useMtrSchedule } from '@/lib/eta/use-mtr-schedule'
import type { StopSelectionItem } from '@/lib/eta/stop-selection'
import { setMtrPaneState } from '@/lib/eta/pane-store'

export type MtrPaneState = {
  title: string
  lang: UiLanguage
  sta?: string
  schedule: ReturnType<typeof useMtrSchedule>['schedule']
  error?: string | null
  stale?: boolean
  lastUpdatedAt?: number | null
  onRefresh: () => void
  loading: boolean
}

type Props = {
  lang: UiLanguage
  stations: MtrStationSearchItem[]
  onRegisterRefresh: (refresh: () => Promise<void>) => void
  selectedItem?: StopSelectionItem | null
}

export function MtrPane({ lang, stations, onRegisterRefresh, selectedItem }: Props) {
  const { sta, setSta, schedule, loading, refresh, title, error, stale, lastUpdatedAt } =
    useMtrSchedule({
      lang,
      stations,
    })

  React.useEffect(() => {
    if (!selectedItem || selectedItem.mode !== 'mtr') return
    setSta(selectedItem.sta)
  }, [selectedItem, setSta])

  const refreshRef = React.useRef(refresh)
  React.useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])
  const stableOnRefresh = React.useCallback(() => {
    void refreshRef.current({ toastOnError: true })
  }, [])

  const paneState = React.useMemo<MtrPaneState>(
    () => ({
      title,
      lang,
      sta,
      schedule,
      loading,
      error,
      stale,
      lastUpdatedAt,
      onRefresh: stableOnRefresh,
    }),
    [error, lang, lastUpdatedAt, loading, stableOnRefresh, schedule, sta, stale, title]
  )

  React.useEffect(() => {
    onRegisterRefresh(() => refreshRef.current({ toastOnError: false }))
  }, [onRegisterRefresh])

  React.useEffect(() => {
    setMtrPaneState(paneState)
  }, [paneState])

  return (
    <StationPane
      search={
        <MtrStationSearch
          lang={lang}
          stations={stations}
          selectedSta={sta}
          onSelect={(station) => {
            // New station: setSta fires the fetch via the schedule effect.
            // Same station: setSta bails out so the effect never fires,
            // refresh explicitly with the id instead.
            if (station.sta === sta) {
              void refresh({ toastOnError: false, sta: station.sta })
            } else {
              setSta(station.sta)
            }
          }}
        />
      }
    />
  )
}
