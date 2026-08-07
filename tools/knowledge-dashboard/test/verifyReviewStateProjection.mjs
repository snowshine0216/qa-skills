import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { rebuildReviewState } from '../lib/reviewStateProjection.mjs'
import { repairJournal } from '../lib/reviewJournalRepair.mjs'

const fixture = resolve(process.argv[process.argv.indexOf('--fixture') + 1] ?? '.')
const inventory = JSON.parse(await readFile(join(fixture, 'inventory.json'), 'utf8'))
const journal = JSON.parse(await readFile(join(fixture, 'journal.json'), 'utf8'))
const outputPath = join(fixture, 'review-state', 'current.json')
const before = await rebuildReviewState({ inventory, journal })
const result = await rebuildReviewState({ inventory, journal, outputPath })
const repairDiagnostic = async journalName => {
  try {
    const result = await repairJournal({ journalPath: join(fixture, journalName), quarantineRoot: join(fixture, 'quarantine'), now: () => 1 })
    return {
      diagnostics: result.diagnostics,
      record_index: result.diagnostics.first_invalid_record,
      byte_offset: result.diagnostics.byte_offset,
      quarantine_path: result.quarantinePath,
    }
  } catch (error) {
    return {
      diagnostics: { type: error.name, code: error.code, ...error.diagnostics },
      record_index: error.diagnostics.record_index,
      byte_offset: error.diagnostics.byte_offset,
      quarantine_path: error.quarantinePath,
    }
  }
}
const malformedCompleteRecord = await repairDiagnostic('journal-corrupt.jsonl')
const tornTail = await repairDiagnostic('journal-torn.jsonl')
await mkdir(join(fixture, 'review-state'), { recursive: true })
await writeFile(join(fixture, 'rebuild-report.json'), `${JSON.stringify({
  before_projection_digest: before.digest,
  after_projection_digest: result.digest,
  projections_equal: before.digest === result.digest,
  malformed_complete_record: malformedCompleteRecord,
  torn_tail: tornTail,
  diagnostics: result.diagnostics,
}, null, 2)}\n`)
