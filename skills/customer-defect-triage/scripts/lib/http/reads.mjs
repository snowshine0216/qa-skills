import { validateOperatorDirectory } from '../operator/directory.mjs'
import { parseJournalQuery, buildJournalViewModel } from '../view/journal.mjs'
import { parseTriageQuery } from '../view/query.mjs'
import { buildSummaryViewModel } from '../view/summary.mjs'
import { listSummaryDates, readSummaryDate } from '../view/summaryArchive.mjs'
import { buildTriageViewModel } from '../view/triage.mjs'
import { primaryWindow } from '../view/window.mjs'

const enabledOptions = (directory) => (directory?.operators ?? [])
  .filter((row) => row.enabled)
  .map(({ accountId, displayName }) => ({ accountId, displayName }))

const operatorsOf = (snapshot) => {
  const loaded = snapshot?.operators?.operators
    ? validateOperatorDirectory(snapshot.operators)
    : snapshot?.operators
  return {
    version: loaded?.version ?? snapshot?.operators?.version ?? null,
    operators: enabledOptions(loaded ?? snapshot?.operators),
  }
}

const healthOf = (snapshot) => ({
  status: snapshot?.health?.status ?? 'ok',
  freshness: snapshot?.health?.freshness ?? null,
  revision: snapshot?.revision ?? snapshot?.health?.revision ?? null,
  disk: snapshot?.health?.disk ?? null,
})

export const createReadHandlers = (readProjection) => {
  if (typeof readProjection !== 'function') {
    throw new Error('Read handlers require a projection reader')
  }
  const load = () => readProjection()
  return Object.freeze({
    health: async () => healthOf(await load()),
    operators: async () => operatorsOf(await load()),
    triage: async (filters) => buildTriageViewModel({ projection: await load(), filters }),
    summary: async (filters) => {
      const snap = await load()
      const today = primaryWindow(filters?.now).date
      if (filters?.date) {
        const archived = readSummaryDate(snap.summaryArchive, filters.date, today)
        if (archived) return archived
        if (filters.date === today) return buildSummaryViewModel({ projection: snap, now: filters?.now })
        return { error: 'not_found', date: filters.date }
      }
      return buildSummaryViewModel({ projection: snap, now: filters?.now })
    },
    summaries: async (filters) => {
      const snap = await load()
      return { dates: listSummaryDates(snap.summaryArchive, primaryWindow(filters?.now).date) }
    },
    journal: async (filters) => buildJournalViewModel({ projection: await load(), filters }),
    parseTriageQuery,
    parseJournalQuery,
  })
}
