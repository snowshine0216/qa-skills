import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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
  const journalPath = join(fixture, journalName)
  const original = await readFile(journalPath)
  const quarantineRoot = await mkdtemp(join(fixture, '.verify-quarantine-'))
  try {
    const result = await repairJournal({ journalPath, quarantineRoot, now: () => 1 })
    return {
      diagnostics: result.diagnostics,
      first_invalid_record: result.diagnostics.first_invalid_record,
      byte_offset: result.diagnostics.byte_offset,
      quarantine_path: result.quarantinePath,
      original_quarantine_path: result.original_quarantine_path,
      suffix_quarantine_path: result.suffix_quarantine_path,
    }
  } catch (error) {
    return {
      diagnostics: { ...error.diagnostics, type: error.name, code: error.code },
      first_invalid_record: error.diagnostics.first_invalid_record,
      byte_offset: error.diagnostics.byte_offset,
      quarantine_path: error.quarantinePath,
    }
  } finally {
    await writeFile(journalPath, original)
    await rm(quarantineRoot, { recursive: true, force: true })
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
