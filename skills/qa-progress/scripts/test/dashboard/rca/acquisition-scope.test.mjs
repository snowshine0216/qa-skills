import { expect, it } from 'vitest'
import { loadNodeSqlite } from '../../../../../../lib/nodeSqlite.mjs'
import { rcaScopeSources } from '../../../lib/dashboard/rca/acquisition-scope.mjs'
it('malformed unrelated Sync JSON is quarantined without breaking retained source reads', () => {
  const { DatabaseSync } = loadNodeSqlite(), db = new DatabaseSync(':memory:')
  const foreign = { id: 'foreign-pr', envelope: { type: 'github-pr-evidence' } }
  const candidate = { id: 'candidate', envelope: { rcaEvidence: { kind: 'candidate-snapshot' } } }
  try {
    db.exec('CREATE TABLE sync_attempts(attempt_id TEXT, request_json TEXT); CREATE TABLE sync_source_runs(attempt_id TEXT, source_key TEXT, receipt_json TEXT, state TEXT)')
    db.prepare('INSERT INTO sync_attempts VALUES (?, ?)').run('a', '{}')
    db.prepare('INSERT INTO sync_source_runs VALUES (?, ?, ?, ?)').run('a', 'foreign', '{}', 'succeeded')
    for (const [request, receipt] of [['{}','{malformed'], ['{malformed','{}'], ['{"requestedSources":{}}','{}'], ['null','null']]) {
      db.prepare('UPDATE sync_attempts SET request_json=?').run(request)
      db.prepare('UPDATE sync_source_runs SET receipt_json=?').run(receipt)
      expect(rcaScopeSources(db, [foreign])).toEqual([foreign])
      expect(rcaScopeSources(db, [candidate])).toEqual([{ ...candidate, rcaAcquisition: null }])
    }
  } finally { db.close() }
})
