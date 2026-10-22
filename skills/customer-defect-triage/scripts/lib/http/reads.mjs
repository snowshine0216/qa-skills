import { createReminderSnapshot, noProgressSection } from '../snapshot/reminder.mjs'
import { buildHumanReviewView } from '../view/humanReview.mjs'
import { createNoProgressSnapshot } from '../snapshot/schema.mjs'
import { buildNoProgressView } from '../view/noProgress.mjs'
import { validateOperatorDirectory } from '../operator/directory.mjs'
import { parseJournalQuery, buildJournalViewModel } from '../view/journal.mjs'
import { parseTriageQuery } from '../view/query.mjs'
import { buildSummaryViewModel } from '../view/summary.mjs'
import { isSummaryDate, listSummaryDates, readSummaryDate } from '../view/summaryArchive.mjs'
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

export const createReadHandlers = (readProjection, { snapshotStore } = {}) => {
  if (typeof readProjection !== 'function') {
    throw new Error('Read handlers require a projection reader')
  }
  const load = () => readProjection()
  return Object.freeze({
    health: async () => healthOf(await load()),
    operators: async () => operatorsOf(await load()),
    triage: async (filters) => {
      if (!['no-progress', 'human-review'].includes(filters?.view)) return buildTriageViewModel({ projection: await load(), filters })
      try {
        const snapshot = filters.snapshot
          ? await snapshotStore?.read(filters.snapshot)
          : filters.view === 'human-review' ? createReminderSnapshot({ projection: await load(), kind: 'hourly' })
            : createNoProgressSnapshot({ projection: await load() })
        if (!snapshot) return { error: 'snapshot_unavailable', snapshot: { id: filters.snapshot } }
        if (!filters.snapshot) await snapshotStore?.write(snapshot)
        if (filters.view === 'human-review') return snapshot.humanReview
          ? buildHumanReviewView(snapshot, filters)
          : { error: 'snapshot_unavailable', snapshot: { id: filters.snapshot } }
        return { ...buildNoProgressView(noProgressSection(snapshot), filters),
          humanReviewHref: snapshot.humanReview ? `/?view=human-review&snapshot=${snapshot.id}` : null }
      } catch {
        return { error: 'snapshot_unavailable', snapshot: { id: filters.snapshot ?? null } }
      }
    },
    summary: async (filters) => {
      const snap = await load()
      const today = primaryWindow(filters?.now).date
      if (filters?.date) {
        if (!isSummaryDate(filters.date)) return { error: 'not_found', date: filters.date }
        const archived = readSummaryDate(snap.summaryArchive, filters.date, today)
        if (archived?.cards != null && Array.isArray(archived.processingGrid)) return archived
        return buildSummaryViewModel({ projection: snap, now: filters?.now, date: filters.date })
      }
      return buildSummaryViewModel({
        projection: snap, now: filters?.now, quarter: filters?.quarter,
      })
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
