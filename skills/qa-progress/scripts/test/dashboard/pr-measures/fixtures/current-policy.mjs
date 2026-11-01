import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../../../../../test-support/childTimeouts.mjs'
import { createSyncExecutor } from '../../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
import { createEvidenceStore } from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import { confirmationRecordId } from '../../../../lib/confirm/records.mjs'
import { ledger, ledgerBytes, github, providerRows, pull, settled } from '../fixtures.mjs'
export const calendar = evidence => projectCalendar({ ...evidence, range: calendarRange('2026-10-30', '2026-10-30') })
export const pr1 = value => value.pr.details.find(pr => pr.number === 1)
export function search(mode) {
  return Object.assign(async ({ page }) => {
    if (mode === 'outage') throw Object.assign(new Error('Synthetic outage'), { status: 503 })
    const items = mode === 'empty' ? [] : providerRows().filter(pr => mode !== 'omission' || pr.number !== 1)
    return { total_count: mode === 'omission' ? 5 : mode === 'partial' ? 6 : items.length, items: page === 1 ? items : [] }
  }, { pullDetail: async number => pull(number) })
}
export function reopen(dbPath) {
  const module = new URL('../../../../lib/dashboard/record-store.mjs', import.meta.url).href
  const result = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import {readCalendarEvidence} from ${JSON.stringify(module)};console.log(JSON.stringify(readCalendarEvidence({dbPath:${JSON.stringify(dbPath)}})))`],
  { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  if (result.status !== 0) throw new Error(result.stderr)
  return JSON.parse(result.stdout)
}
export async function scenario(run) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pr-current-policy-'))), sourceRoot = join(root, 'ledger')
  await ledger(sourceRoot)
  const transport = github(sourceRoot, []), dbPath = applicationPaths(root).dbPath
  const executor = createSyncExecutor({ root, appDbPath: dbPath, sync: { rtt: null, github: transport } })
  const evidence = () => readCalendarEvidence({ dbPath })
  const sync = async (mutationId, options = {}) => {
    executor.start({ mutationId, syncStart: '2026-10-30', syncEnd: '2026-10-30', sourceIds: ['github-automation-prs'], ...options })
    const attempt = await settled(executor)
    return { attempt, evidence: evidence(), calendar: calendar(evidence()) }
  }
  const retry = async (parent, mutationId) => {
    executor.start({ mutationId, parentAttemptId: parent.attemptId, expectedRevision: parent.revision }, true)
    await settled(executor)
    return calendar(evidence())
  }
  const append = async changes => {
    const store = createEvidenceStore({ fixtureRoot: sourceRoot }), previous = await store.read(confirmationRecordId(1))
    return store.append({ id: confirmationRecordId(1), kind: 'qa-progress-pr-confirmation', expectedRevision: previous.revisionId,
      sourceKey: JSON.stringify(changes), payload: { ...previous.snapshot, ...changes }, actor: 'synthetic-reporter', recordedAt: '2026-10-30T05:00:00Z' })
  }
  try { await run({ root, sourceRoot, dbPath, transport, sync, retry, append, evidence, bytes: () => ledgerBytes(sourceRoot) }) }
  finally { executor.close(); rmSync(root, { recursive: true, force: true }) }
}
