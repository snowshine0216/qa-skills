import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { scenario as equalClockScenario } from './equal-clock.mjs'
import { appendFamily } from './history-cases.mjs'
import { rebindLatest } from './actual-read-scope.mjs'
export { calendar, reopen } from './current-policy.mjs'
export { ledgerBytes } from '../fixtures.mjs'
export const detail = value => value.pr.details.find(pr => pr.number === 1)
export const rows = record => record.sourceRevisions.map(revision => ({ source_revision: revision.revision,
  source_id: revision.sourceId, source_path: revision.sourcePath, source_sha256: revision.sourceSha256,
  item_json: JSON.stringify(revision.item) }))
// Keep retained references bound too; these are pure descriptor controls, not stale-reference damage cases.
export function rebindHistory(value, change) {
  const input = rebindLatest(value, change)
  return { ...input, records: input.records.map(record => ({ ...record, selection: { ...record.selection,
    candidates: record.selection.candidates.map(candidate => {
      const row = record.sourceRevisions.find(row => row.revision === candidate.revision)
      return { ...candidate, sourceId: row.sourceId, sourcePath: row.sourcePath, sourceSha256: row.sourceSha256 }
    }) } })) }
}
export async function scenario(scope, run, { family = 'confirmation', number = 1, changes } = {}) {
  await equalClockScenario(async context => {
    const initial = await context.sync('initial-a'), initialEvidence = context.evidence()
    if (scope === 'root') {
      context.transport.sourceRoot = join(context.root, 'ledger-b')
      cpSync(context.sourceRoot, context.transport.sourceRoot, { recursive: true })
    }
    if (scope === 'reader') context.transport.readerId = 'another-real-reader'
    const original = detail(initial).confirmation.answer.confirmed
    const appended = await appendFamily(context.transport.sourceRoot, family, number,
      changes ?? { confirmed: { ...original, humanAssisted: false, tcsFixedCount: 0 } }, 'synthetic-append')
    await run({ ...context, initial, initialEvidence, appended })
  })
}
