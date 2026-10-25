import { existsSync } from 'node:fs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { dailyCandidateIds } from './candidates.mjs'
import { planCandidates, referenceOf } from './candidate-plan.mjs'
import { json, saveJson } from './package.mjs'
const same = (left, right) => digestValue(left) === digestValue(right)
const conflict = () => { throw new Error('DAILY_CANDIDATE_CONFLICT') }

async function assertPreconditions(store, entries) {
  for (const entry of entries) {
    const current = referenceOf(await store.read(entry.id))
    if (![entry.before, ...entry.transitions].some(allowed => same(current, allowed))) conflict()
  }
}

async function applyCandidate(store, { request, target }, entry) {
  const current = referenceOf(await store.read(entry.id))
  const targetIndex = entry.transitions.findIndex(allowed => same(allowed, target))
  if (entry.transitions.slice(targetIndex).some(allowed => same(current, allowed))) return
  if ((current?.revisionId ?? null) !== request.expectedRevision) conflict()
  try { await store.append(request) }
  catch (error) {
    if (error.message === 'STALE_REVISION') conflict()
    throw error
  }
  if (!same(referenceOf(await store.read(entry.id)), target)) conflict()
}

export async function saveBoundCandidates(collection, input, store, { path, collectionHash, resumed }) {
  const previous = existsSync(path) ? json(path) : null
  if (resumed && !previous) conflict()
  if (previous && (previous.collectionHash !== collectionHash || previous.runId !== input.runId)) conflict()
  if (previous) await assertPreconditions(store, previous.entries)
  const plan = await planCandidates(collection, input, store, previous)
  const intent = { schema: 'qa-progress-daily-candidate-intent/v1', runId: input.runId, collectionHash, entries: plan.entries }
  if (previous && !same(previous, intent)) conflict()
  if (!previous) saveJson(path, intent)
  await assertPreconditions(store, intent.entries)
  for (const step of plan.steps) {
    const entry = intent.entries.find(entry => entry.id === step.request.id)
    if (entry) await applyCandidate(store, step, entry)
    else await addToIndex(store, step.request.payload.name, step.request.payload.entries, { actor: input.actor, recordedAt: input.now })
  }
  await assertPreconditions(store, intent.entries)
  const records = await Promise.all(dailyCandidateIds(collection).map(id => store.read(id)))
  return records.map(record => ({ id: record.receipt.id, revisionId: record.revisionId, hash: record.digest }))
}
