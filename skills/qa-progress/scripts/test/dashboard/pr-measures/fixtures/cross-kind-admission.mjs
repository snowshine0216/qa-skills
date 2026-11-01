import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncExecutor } from '../../../../lib/dashboard/sync/executor.mjs'
import { applicationPaths, readCalendarEvidence } from '../../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../../lib/dashboard/calendar/dates.mjs'
import { sha256 } from '../../../../lib/dashboard/source.mjs'
import { ledger, ledgerBytes, github, settled } from '../fixtures.mjs'
export const id = 'pr:["mstr-kiai/web-dossier",1]'
export const range = () => calendarRange('2026-10-30', '2026-10-30')
export const calendar = evidence => projectCalendar({ ...evidence, range: range() })
export function supplied(root, { kind = 'job-outcome', clock = '2026-10-30T09:00:00Z',
  items, name = 'collision' } = {}) {
  const data = { schema: 'qa-progress-review-items/v1', sourceRef: 'chat:synthetic/collision',
    observedAt: '2026-10-30T09:00:00Z', items: items ?? [{ id, key: 'synthetic-collision', kind, stream: 'script-fix',
      eventTime: '2026-10-30T04:00:00Z', observedAt: clock, outcome: 'blocked' }] }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, name + '.json'), bytes)
  return { id: name, type: 'item-snapshot', path: name + '.json', sha256: sha256(bytes) }
}
export async function scenario(run) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pr-cross-kind-')))
  const sourceRoot = join(root, 'ledger')
  await ledger(sourceRoot)
  const requests = [], transport = github(sourceRoot, requests), before = ledgerBytes(sourceRoot)
  const dbPath = applicationPaths(root).dbPath
  const executor = createSyncExecutor({ root, appDbPath: dbPath, sync: { rtt: null, github: transport } })
  const evidence = () => readCalendarEvidence({ dbPath })
  const sync = async (mutationId, sourceIds = ['github-automation-prs']) => {
    executor.start({ mutationId, syncStart: '2026-10-30', syncEnd: '2026-10-30', sourceIds })
    return settled(executor)
  }
  try { await run({ root, dbPath, evidence, sync, requests, transport,
    ledgerBefore: before, ledgerNow: () => ledgerBytes(sourceRoot) }) }
  finally { executor.close(); rmSync(root, { recursive: true, force: true }) }
}
