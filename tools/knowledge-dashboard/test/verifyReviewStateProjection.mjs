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
let repair
try { await repairJournal({ journalPath: join(fixture, 'journal-corrupt.jsonl'), quarantineRoot: join(fixture, 'quarantine'), now: () => 1 }) } catch (error) { repair = { ...error.diagnostics, quarantine_path: error.quarantinePath } }
await mkdir(join(fixture, 'review-state'), { recursive: true })
await writeFile(join(fixture, 'rebuild-report.json'), `${JSON.stringify({ before_projection_digest: before.digest, after_projection_digest: result.digest, projections_equal: before.digest === result.digest, first_invalid_record: repair?.record_index ?? null, byte_offset: repair?.byte_offset ?? null, quarantine_path: repair?.quarantine_path ?? null, diagnostics: result.diagnostics }, null, 2)}\n`)
