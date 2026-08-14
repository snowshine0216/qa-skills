import { validateOperatorDirectory } from '../operator/directory.mjs'
import { parseJournalQuery, buildJournalViewModel } from '../view/journal.mjs'
import { parseTriageQuery } from '../view/query.mjs'
import { buildSummaryViewModel } from '../view/summary.mjs'
import { buildTriageViewModel } from '../view/triage.mjs'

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
    summary: async (filters) => buildSummaryViewModel({
      projection: await load(), now: filters?.now,
    }),
    journal: async (filters) => buildJournalViewModel({ projection: await load(), filters }),
    parseTriageQuery,
    parseJournalQuery,
  })
}
