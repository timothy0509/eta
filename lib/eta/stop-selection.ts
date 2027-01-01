type SelectionBase = {
  id: string
  title: string
  route?: string
  entries?: { variantKey: string }[]
}

type KmbStopFields = SelectionBase & {
  mode: 'kmb'
}

/**
 * Transient selection passed from URL hydration or a View entry into the
 * stop panes. It is not persisted: the store only persists Views.
 */
export type StopSelectionItem =
  | (KmbStopFields & {
      stopId: string
      serviceType?: string
    })
  | (KmbStopFields & {
      stopIds: string[]
    })
  | (KmbStopFields & {
      query: string
      serviceType?: string
    })
  | (SelectionBase & {
      mode: 'mtr'
      line: string
      sta: string
    })
  | (SelectionBase & {
      mode: 'lrt'
      stationId: string
    })
