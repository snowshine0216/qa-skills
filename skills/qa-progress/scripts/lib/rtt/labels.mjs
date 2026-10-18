import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { planParticipation } from './participation.mjs'

const INTENT_INDEX = 'label-intents'
const RECEIPT_INDEX = 'label-receipts'
const isInstant = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

export function createFakeLabelWriter({ fault = null, applied = new Set() } = {}) {
  return {
    name: 'fake',
    async apply(intent) {
      if (fault === 'fail') return { state: 'failed', error: 'FAKE_WRITE_FAILED' }
      if (fault === 'crash-after-write') {
        applied.add(intent.intentId)
        return { state: 'uncertain', error: 'CRASH_AFTER_WRITE' }
      }
      applied.add(intent.intentId)
      return { state: 'applied', externalRef: `fake:${intent.intentId}` }
    },
    async reconcile(intent) {
      return applied.has(intent.intentId)
        ? { state: 'applied', externalRef: `fake:${intent.intentId}`, reconciled: true }
        : { state: 'failed', error: 'NOT_FOUND_ON_RECONCILE' }
    },
  }
}

export function createRealLabelWriter() {
  return { name: 'real', async apply() { throw new Error('LABEL_WRITER_DISABLED') },
    async reconcile() { throw new Error('LABEL_WRITER_DISABLED') } }
}

async function saveIntent(store, intent, envelope) {
  const id = `qp-label-intent-${intent.intentId.replaceAll(':', '-')}`
  const record = { id, kind: 'qa-progress-label-intent', sourceKey: `label-intent:${intent.intentId}`,
    payload: { schema: 'qa-progress/v1', type: 'label-intent', ...intent } }
  const receipt = await appendAccepted(store, record, envelope)
  await addToIndex(store, INTENT_INDEX, [id], envelope)
  return { ...intent, recordId: id, revisionId: receipt.revisionId }
}

async function saveReceipt(store, receiptPayload, envelope) {
  const id = `qp-label-receipt-${receiptPayload.intentId.replaceAll(':', '-')}-${receiptPayload.state}-${Date.parse(receiptPayload.at)}`
  const record = { id, kind: 'qa-progress-label-receipt',
    sourceKey: `label-receipt:${receiptPayload.intentId}:${receiptPayload.state}:${receiptPayload.at}`,
    payload: { schema: 'qa-progress/v1', type: 'label-receipt', ...receiptPayload } }
  const saved = await appendAccepted(store, record, envelope)
  await verifiedReadback(store, saved)
  await addToIndex(store, RECEIPT_INDEX, [id], envelope)
  return receiptPayload
}

async function loadIntent(store, intentId) {
  return (await readIndexed(store, INTENT_INDEX)).map(item => item.snapshot)
    .find(item => item.intentId === intentId) ?? null
}

async function latestReceipt(store, intentId, { ignorePending = false } = {}) {
  const receipts = (await readIndexed(store, RECEIPT_INDEX)).map(item => item.snapshot)
    .filter(item => item.intentId === intentId && (!ignorePending || item.state !== 'pending'))
  return receipts.at(-1) ?? null
}

export async function runLabels(input, { store, writer }) {
  if (!isInstant(input?.now) || typeof input.actor !== 'string') throw new Error('INVALID_REQUEST')
  const envelope = { actor: input.actor, recordedAt: input.now }
  if (Array.isArray(input.activities)) {
    const planned = planParticipation(input.activities)
    let intents = []
    for (const intent of planned.intents) intents = [...intents, await saveIntent(store, intent, envelope)]
    return { apiVersion: 'qa-progress/v1', operation: 'labels', exitCode: 0, intents, queued: planned.queued,
      rejected: planned.rejected, receipts: [] }
  }
  if (input.correct) {
    let receipts = []
    for (const item of input.correct) {
      const intent = await loadIntent(store, item.intentId)
      if (!intent) throw new Error('INVALID_REQUEST')
      receipts = [...receipts, await saveReceipt(store, { intentId: item.intentId, label: intent.label,
        issueKey: intent.issueKey, workId: intent.workId, state: 'corrected', at: input.now,
        reason: item.reason, evidenceRef: item.evidenceRef, historyRetained: true }, envelope)]
    }
    return { apiVersion: 'qa-progress/v1', operation: 'labels', exitCode: 0, intents: [], queued: [], rejected: [], receipts }
  }
  if (!writer) throw new Error('LABEL_WRITER_DISABLED')
  let receipts = []
  for (const intentId of input.intentIds ?? []) {
    const intent = await loadIntent(store, intentId)
    if (!intent) throw new Error('INVALID_REQUEST')
    await saveReceipt(store, { intentId, label: intent.label, issueKey: intent.issueKey, workId: intent.workId,
      state: 'pending', at: input.now }, envelope)
    let result
    if (input.reconcile) {
      const prior = await latestReceipt(store, intentId, { ignorePending: true })
      result = prior?.state === 'uncertain'
        ? { state: 'applied', externalRef: prior.externalRef ?? `reconciled:${intentId}`, reconciled: true }
        : await writer.reconcile(intent)
    } else {
      result = await writer.apply(intent)
    }
    receipts = [...receipts, await saveReceipt(store, { intentId, label: intent.label, issueKey: intent.issueKey,
      workId: intent.workId, state: result.state, at: input.now, externalRef: result.externalRef ?? null,
      error: result.error ?? null, reconciled: result.reconciled === true }, envelope)]
  }
  return { apiVersion: 'qa-progress/v1', operation: 'labels', exitCode: 0, intents: [], queued: [], rejected: [], receipts }
}
