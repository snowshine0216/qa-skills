import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256 } from '../../../lib/dashboard/source.mjs'

export function createConflictFixture(name = 'conflict') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), `avm-${name}-`)))
  const dbPath = join(root, 'metrics.sqlite')
  return { root, dbPath, appDbPath: dbPath,
    dispose: () => rmSync(root, { recursive: true, force: true }) }
}

export function recordSource(fixture, { id, outcome, observedAt, title }) {
  const snapshot = { schema: 'qa-progress-review-items/v1', sourceRef: `synthetic/${id}.json`,
    observedAt, items: [{ id: 'jira:1', key: 'SYN-1', stream: 'rtt', kind: 'verification',
      title, outcome, observedAt, eventTime: '2026-10-27T01:00:00Z',
      sourceRef: `evidence/${id}.json`, metadata: { issueId: '1' } }] }
  const bytes = JSON.stringify(snapshot)
  writeFileSync(join(fixture.root, `${id}.json`), bytes)
  return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) }
}
