import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { composeDigest } from './compose.mjs'
import { assembleImports } from './imports.mjs'
import { createFakeDelivery, createRealDelivery } from './delivery.mjs'

const INDEX = 'digests'

export { createFakeDelivery, createRealDelivery }

async function saveDigest(store, digest, envelope) {
  const id = `qp-digest-${digest.digestId.slice(0, 24)}`
  const record = { id, kind: 'qa-progress-digest', sourceKey: `digest:${digest.digestId}`,
    payload: { schema: 'qa-progress/v1', type: 'digest', ...digest } }
  const saved = await appendAccepted(store, record, envelope)
  await verifiedReadback(store, saved)
  await addToIndex(store, INDEX, [id], envelope)
  return { ...digest, recordId: id, storeDigest: saved.digest, readback: true }
}

export async function prepareDigest(input, { store, delivery }) {
  if (!input?.now || !input.actor) throw new Error('INVALID_REQUEST')
  const envelope = { actor: input.actor, recordedAt: input.now }
  if (input.deliver) {
    if (!delivery) throw new Error('DELIVERY_DISABLED')
    const snapshots = (await readIndexed(store, INDEX)).map(item => item.snapshot)
    const matches = snapshots.filter(item => item.digestId === input.digestId || item.originalDigestId === input.digestId)
    const prior = [...matches].reverse().find(item => item.delivery) ?? matches.at(-1)
    if (!prior) throw new Error('INVALID_REQUEST')
    const periodKey = `${prior.period.kind}:${prior.period.start}`
    const result = input.reconcile
      ? (prior.delivery?.state === 'uncertain'
        ? { state: 'applied', key: `${periodKey}:${prior.revision}`, reconciled: true }
        : await delivery.reconcile({ periodKey, revision: prior.revision }))
      : await delivery.send({ periodKey, revision: prior.revision })
    const updated = { ...prior, originalDigestId: prior.originalDigestId ?? prior.digestId,
      delivery: { ...result, stage: 'delivery' },
      stages: { draft: 'done', review: prior.stages?.review ?? 'pending', delivery: result.state, stakeholderSend: 'separate' } }
    await saveDigest(store, { ...updated, digestId: digestValue({ base: updated.originalDigestId, delivery: input.now, state: result.state }) }, envelope)
    return { apiVersion: 'qa-progress/v1', operation: 'prepare-digest', exitCode: 0, digest: updated }
  }
  if (!input.asOf || !['week', 'month'].includes(input.period)) throw new Error('INVALID_REQUEST')
  const composed = composeDigest({ ...input, imports: assembleImports(input.imports) })
  const revision = digestValue(composed).slice(0, 16)
  const digestId = digestValue({ period: composed.period, revision, asOf: input.asOf })
  const digest = { digestId, revision, asOf: input.asOf, preparedAt: input.now, ...composed,
    stages: { draft: 'prepared', review: 'pending', delivery: 'not-sent', stakeholderSend: 'separate' },
    prose: input.prose ?? null }
  await saveDigest(store, digest, envelope)
  return { apiVersion: 'qa-progress/v1', operation: 'prepare-digest', exitCode: 0, digest }
}
