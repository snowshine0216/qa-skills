import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { rebuildReviewState } from '../lib/reviewStateProjection.mjs'

const fixture = resolve(process.argv[process.argv.indexOf('--fixture') + 1] ?? '.')
const inventory = JSON.parse(await readFile(join(fixture, 'inventory.json'), 'utf8'))
const journal = JSON.parse(await readFile(join(fixture, 'journal.json'), 'utf8'))
const outputPath = join(fixture, 'review-state', 'current.json')
const before = await rebuildReviewState({ inventory, journal })
const result = await rebuildReviewState({ inventory, journal, outputPath })
await mkdir(join(fixture, 'review-state'), { recursive: true })
await writeFile(join(fixture, 'rebuild-report.json'), `${JSON.stringify({ before_digest: before.digest, after_digest: result.digest, digest: result.digest, diagnostics: result.diagnostics, invalid_record: null, quarantine_path: null }, null, 2)}\n`)
