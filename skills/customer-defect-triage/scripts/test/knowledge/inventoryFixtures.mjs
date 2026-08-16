import { mkdir, open, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildClosedDefectRecord } from '../../lib/knowledge/record.mjs'
import { INPUT, closedSnapshot } from './fixtures.mjs'

export const SECOND_REVISION = 'd'.repeat(64)
export const REOPEN_REVISION = 'e'.repeat(64)

export const tempRoot = () => mkdtemp(join(tmpdir(), 'closed-inventory-'))

export const fsDeps = (overrides = {}) => ({
  open, mkdir, readFile, writeFile, rename, stat, readdir,
  now: () => '2026-08-14T00:00:00.000Z',
  ...overrides,
})

export const firstRecord = () => buildClosedDefectRecord(INPUT)

export const secondRecord = () => buildClosedDefectRecord({
  ...INPUT,
  snapshot: closedSnapshot({
    lifecycleGeneration: 2,
    closureRevision: SECOND_REVISION,
    closedAt: '2026-08-05T08:00:00.000Z',
  }),
})

export const storedRecordPath = (outputRoot, record) => join(
  outputRoot, 'issues', record.issueKey, 'closures', record.closureRevision, 'closed_defect_record.json',
)

export const eventsPath = (outputRoot, issueKey) => join(
  outputRoot, 'issues', issueKey, 'knowledge-events.jsonl',
)
