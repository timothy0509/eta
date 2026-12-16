// Stop-search web worker: runs the pure pipeline from
// `./stop-search-pipeline` off the main thread so typing stays
// responsive. Ranking and results are byte-identical to the
// main-thread fallback because both call the same functions.

import type {
  StopGroup,
  StopSearchDoc,
  StopSearchWorkerEvent,
  StopSearchWorkerInit,
  StopSearchWorkerQuery,
} from './stop-search-pipeline'
import { createStopSearchSession, searchStopGroups } from './stop-search-pipeline'

const scope = self as unknown as {
  postMessage: (msg: StopSearchWorkerEvent) => void
  onmessage: ((event: MessageEvent<StopSearchWorkerInit | StopSearchWorkerQuery>) => void) | null
}

let activeSession = 0
let search: ((rawQuery: string, preferredCompany?: string | null) => StopGroup[]) | null = null
/** Docs of the active session, backing the prefix-only fallback. */
let activeDocs: StopSearchDoc[] = []
let activePreferredCompany: string | null | undefined
/** Collapsed to the newest entry: only the latest query matters. */
const pending: StopSearchWorkerQuery[] = []
let running = false

function pump(): void {
  if (running || !search) return
  const next = pending.pop()
  pending.length = 0
  if (!next || next.session !== activeSession) return
  running = true
  try {
    // A throwing search must still answer so the UI never waits forever;
    // the prefix-only fallback matches the old `fuse === null` branch.
    let groups: StopGroup[]
    try {
      groups = search(next.query, next.preferredCompany)
    } catch {
      groups = searchStopGroups(activeDocs, null, next.query, next.preferredCompany)
    }
    if (next.session === activeSession) {
      scope.postMessage({
        type: 'results',
        session: next.session,
        id: next.id,
        query: next.query,
        preferredCompany: next.preferredCompany,
        groups,
      })
    }
  } finally {
    running = false
    // A newer query may have landed while this one ran; answer only it.
    if (pending.length > 0) pump()
  }
}

scope.onmessage = (event: MessageEvent<StopSearchWorkerInit | StopSearchWorkerQuery>) => {
  const msg = event.data
  if (msg.type === 'init') {
    activeSession = msg.session
    search = null
    pending.length = 0
    const docs = msg.docs
    activeDocs = docs
    activePreferredCompany = msg.preferredCompany
    const session = msg.session
    void createStopSearchSession(docs, msg.preferredCompany).then(
      (created) => {
        if (session !== activeSession) return
        search = created.search
        pump()
      },
      () => {
        // Fuse chunk failed to load: install the prefix-only fallback so
        // queued and future queries are still answered, exactly like the
        // old `fuse === null` branch.
        if (session !== activeSession) return
        search = (rawQuery: string, preferredCompany?: string | null) =>
          searchStopGroups(
            docs,
            null,
            rawQuery,
            preferredCompany === undefined ? activePreferredCompany : preferredCompany
          )
        pump()
      }
    )
    return
  }
  if (msg.session !== activeSession) return
  // Collapse the backlog: intermediate keystrokes are superseded.
  pending.length = 0
  pending.push(msg)
  pump()
}
