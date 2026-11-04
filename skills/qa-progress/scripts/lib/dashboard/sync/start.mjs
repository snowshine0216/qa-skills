import { captureRcaPrior } from '../rca/candidate-sync.mjs'
import { randomUUID } from 'node:crypto'
import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { captureSources } from './catalog.mjs'
import { digest, primaryRequest, retryRequest, retryable, terminal, syncError } from './contract.mjs'
import { transaction } from './database.mjs'
import { attemptFromDb } from './read.mjs'

export function replay(db, mutationId, hash) {
  const prior = db.prepare('SELECT * FROM sync_mutations WHERE mutation_id = ?').get(mutationId)
  if (!prior) return null
  if (prior.request_hash !== hash) throw syncError('MUTATION_ID_CONFLICT')
  return JSON.parse(prior.result_json)
}

function insertAttempt(db, request, parentId, executorId, now) {
  const id = randomUUID()
  db.prepare('INSERT INTO sync_attempts VALUES (?, ?, ?, 1, ?, ?, NULL, ?)')
    .run(id, canonicalJson(request), parentId, 'queued', now, executorId)
  for (const source of request.requestedSources) {
    const generation = (db.prepare('SELECT generation FROM sync_source_fences WHERE source_key = ?')
      .get(source.sourceKey)?.generation ?? 0) + 1
    db.prepare(`INSERT INTO sync_source_fences VALUES (?, ?, ?) ON CONFLICT(source_key)
      DO UPDATE SET generation = excluded.generation, owner_attempt_id = excluded.owner_attempt_id`)
      .run(source.sourceKey, generation, id)
    db.prepare('INSERT INTO sync_source_runs VALUES (?, ?, ?, 1, ?, NULL, NULL, NULL, NULL)')
      .run(id, source.sourceKey, generation, 'queued')
  }
  return attemptFromDb(db, id)
}

function retryScope(db, command) {
  const parent = attemptFromDb(db, command.parentAttemptId)
  if (!parent) throw syncError('ATTEMPT_NOT_FOUND')
  if (parent.revision !== command.expectedRevision) throw syncError('STALE_REVISION', { current: parent })
  if (!terminal(parent.state)) throw syncError('ATTEMPT_NOT_TERMINAL')
  const keys = parent.sources.filter(retryable).map(source => source.sourceKey)
  if (!keys.length) throw syncError('NOTHING_TO_RETRY')
  return { ...parent.request,
    requestedSources: parent.request.requestedSources.filter(source => keys.includes(source.sourceKey)).map(source => {
      const receipt = parent.sources.find(run => run.sourceKey === source.sourceKey)?.receipt
      return source.adapter === 'jira-rca-candidates/v1' ? { ...source, retryOf: { captureId: receipt?.captureId ?? null, snapshot: receipt?.snapshot ?? null } } : source
    }),
    retainedSuccesses: [...(parent.request.retainedSuccesses ?? []),
      ...parent.sources.filter(source => source.state === 'succeeded')
        .map(source => ({ attemptId: parent.attemptId, sourceKey: source.sourceKey, receipt: source.receipt }))] }
}

// A user-started attempt runs alone: overlapping attempts re-read the same providers concurrently. Checked inside
// the IMMEDIATE transaction, so two processes cannot both pass it; source fencing still guards crashed executors.
function assertNoActiveAttempt(db) {
  const active = db.prepare("SELECT attempt_id FROM sync_attempts WHERE state IN ('queued', 'running') ORDER BY created_at LIMIT 1").get()
  if (active) throw syncError('ATTEMPT_IN_PROGRESS', { current: attemptFromDb(db, active.attempt_id) })
}

export function startAttempt({ root, dbPath, executorId, clock, rtt, github, rca, feature, attribution }, body, retry = false, { exclusive = false } = {}) {
  const command = retry ? retryRequest(body) : primaryRequest(body)
  const hash = digest({ operation: retry ? 'retry' : 'start', command })
  return transaction(dbPath, db => {
    const previous = replay(db, command.mutationId, hash)
    if (previous) return { attempt: previous, replayed: true }
    if (exclusive) assertNoActiveAttempt(db)
    const scope = retry ? retryScope(db, command) : { ...command,
      requestedSources: captureSources(root, command.sourceIds, rtt, github, rca, feature, attribution).map(source => captureRcaPrior(dbPath, source, command)) }
    const request = { ...scope, mutationId: command.mutationId, requestHash: hash,
      requestedAt: clock(), timeZone: 'Asia/Shanghai' }
    const result = insertAttempt(db, request, command.parentAttemptId ?? null, executorId, request.requestedAt)
    db.prepare('INSERT INTO sync_mutations VALUES (?, ?, ?)').run(command.mutationId, hash, canonicalJson(result))
    return { attempt: result, replayed: false }
  })
}
