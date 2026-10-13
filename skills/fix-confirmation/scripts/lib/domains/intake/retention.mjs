import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { exportEvidence } from '../../../../../../lib/q4-workflow/recovery/export.mjs'
import { recoveryFailure } from '../../../../../../lib/q4-workflow/recovery/failure.mjs'

function intakeCard(id, saved) {
  return { apiVersion: 'q4-workflow/v1', exitCode: 0, intakeId: id, revisionId: saved.revisionId,
    snapshotDigest: saved.digest, lifecycle: saved.snapshot.lifecycle, verdict: null, save: saved.receipt,
    input: saved.snapshot.input, questions: saved.snapshot.questions, sourceReceipts: saved.snapshot.sources }
}

export async function retainIntake(request, snapshot, { store, clock }) {
  const id = request.continue?.intakeId ?? 'intake-' + digestValue(request.input.sourceKey)
  const current = await store.read(id)
  const requestDigest = digestValue({ request, snapshots: snapshot.snapshots })
  const replay = current?.history.find(row => row.snapshot.invocationKey === request.input.sourceKey)
  if (replay) {
    if (replay.snapshot.requestDigest !== requestDigest) throw new Error('SOURCE_CONFLICT')
    return intakeCard(id, { ...replay, receipt: { ...current.receipt, revisionId: replay.revisionId, digest: replay.digest, replay: true } })
  }
  if (request.continue) {
    if (!current || current.revisionId !== request.continue.revisionId || current.digest !== request.continue.digest) throw new Error('STALE_REVISION')
    if (current.kind !== 'fc-intake' || ['jiraKey', 'workId'].some(field =>
      current.snapshot.input[field] !== request.input[field])) throw new Error('IDENTITY_CONFLICT')
  } else if (current) throw new Error('SOURCE_CONFLICT')
  const append = { id, kind: 'fc-intake', expectedRevision: current?.revisionId ?? null,
    sourceKey: request.input.sourceKey + ':jira-intake', actor: request.input.actor,
    recordedAt: clock(), payload: { ...snapshot, requestDigest, invocationKey: request.input.sourceKey } }
  try { return intakeCard(id, await store.append(append)) }
  catch (error) {
    const pending = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append })
    return { ...recoveryFailure(error, { storeOperation: 'append' }), ...(pending.export ? { export: pending.export } : {}) }
  }
}
