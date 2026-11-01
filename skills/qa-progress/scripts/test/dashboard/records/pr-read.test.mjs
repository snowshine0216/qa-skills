import { it, expect } from 'vitest'
import { scenario } from '../pr-measures/fixtures/equal-clock.mjs'
import { openRecordStore } from '../../../lib/dashboard/record-schema.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { trustedPrSource } from '../../../lib/dashboard/pr-measures/provenance.mjs'
const commands = [
 "UPDATE sync_source_runs SET state='failed'",
 "UPDATE sync_source_runs SET state='interrupted'",
 "UPDATE sync_source_runs SET state='superseded'",
 "UPDATE sync_source_runs SET source_key='wrong'",
 "UPDATE sync_source_runs SET receipt_json='{malformed'",
 "UPDATE sync_attempts SET request_json='{malformed'",
 "UPDATE sync_attempts SET request_json='{}'",
 "UPDATE sync_attempts SET request_json='{\"requestedSources\":{}}'",
]
it('reads actual committed acquisition joins, quarantines malformed/missing/failed provenance, and retains latest-read separately',async()=>{
 await scenario(async({sync,dbPath,evidence})=>{
  await sync('initial');const before=evidence(),db=openRecordStore(dbPath)
  const run=db.prepare('SELECT * FROM sync_source_runs').get(),attempt=db.prepare('SELECT * FROM sync_attempts').get()
  try {
   for(const command of commands){
    db.exec(command)
    const value=readCalendarEvidence({dbPath})
    expect(value.sources).toEqual(before.sources)
    expect(value.records).toHaveLength(5)
    expect(trustedPrSource(value.sources[0],value.records[0].prRead)).toBe(false)
    db.prepare('UPDATE sync_source_runs SET state=?,source_key=?,receipt_json=?').run(run.state,run.source_key,run.receipt_json)
    db.prepare('UPDATE sync_attempts SET request_json=?').run(attempt.request_json)
   }
  }finally{db.close()}
  expect(evidence()).toEqual(before)
 })
})

it('exposes committed capture, primary lineage and generation separately from acquired outputs', async () => {
 await scenario(async ({ sync, evidence, dbPath }) => {
  await sync('initial')
  const db = openRecordStore(dbPath)
  try {
   const row = db.prepare('SELECT * FROM sync_source_runs').get()
   const attempt = db.prepare('SELECT * FROM sync_attempts').get()
   const read = evidence().records[0].prRead
   expect(read.policyCandidates).toEqual([expect.objectContaining({
    attemptId: attempt.attempt_id, parentAttemptId: null, sourceKey: row.source_key,
    generation: row.generation, state: row.state, captured: JSON.parse(attempt.request_json).requestedSources[0],
   })])
   db.prepare("UPDATE sync_source_runs SET state='interrupted',receipt_json=NULL").run()
   const interrupted = evidence().records[0].prRead
   expect(interrupted.provenance).toEqual([])
   expect(interrupted.policyCandidates[0]).toMatchObject({ state: 'interrupted', receipt: null })
  } finally { db.close() }
 })
})
