import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { resolveDisposition } from './decision.mjs'
import { assertSynthesis, renderShortRca } from './short-draft.mjs'

const INDEX = 'rca-refs'

function dispatchKey(input) {
  return digestValue({ issueId: input.issueId, episodeId: input.episodeId, workId: input.verification?.workId,
    revisionId: input.verification?.revisionId, digest: input.verification?.digest, path: input.path })
}

async function existing(store, key) {
  return (await readIndexed(store, INDEX)).map(item => item.snapshot).find(item => item.dispatchKey === key) ?? null
}

async function saveRef(store, ref, envelope) {
  const id = `qp-rca-ref-${ref.dispatchKey.slice(0, 24)}`
  const record = { id, kind: 'qa-progress-rca-ref', sourceKey: `rca-ref:${ref.dispatchKey}`,
    payload: { schema: 'qa-progress/v1', type: 'rca-ref', ...ref } }
  const saved = await appendAccepted(store, record, envelope)
  await verifiedReadback(store, saved)
  await addToIndex(store, INDEX, [id], envelope)
  return { ...ref, recordId: id, storeDigest: saved.digest, readback: true }
}

export async function draftRca(input, { store, rcaOwner }) {
  if (!input?.now || !input.actor || !input.issueKey || !input.issueId || !input.episodeId) throw new Error('INVALID_REQUEST')
  const decision = resolveDisposition(input)
  if (decision.disposition === 'pending-export') {
    return { apiVersion: 'qa-progress/v1', operation: 'draft-rca', exitCode: 3, ...decision, draft: null,
      effects: { jira: 0, publication: 0 } }
  }
  if (!decision.draft) {
    return { apiVersion: 'qa-progress/v1', operation: 'draft-rca', exitCode: 0, disposition: decision.disposition,
      draft: null, claims: decision.claims, effects: { jira: 0, publication: 0 } }
  }
  const synthesis = assertSynthesis(input.synthesis)
  const key = dispatchKey(input)
  const prior = await existing(store, key)
  if (prior) {
    return { apiVersion: 'qa-progress/v1', operation: 'draft-rca', exitCode: 0, disposition: 'drafted',
      draft: { review: 'unreviewed', path: input.path, replay: true, canonical: prior },
      effects: { jira: 0, publication: 0 }, gates: { fcHumanAcceptance: 'not-required' } }
  }
  const body = renderShortRca({ issueKey: input.issueKey, episodeId: input.episodeId, path: input.path,
    synthesis, verification: input.verification, workaround: input.workaround })
  const drafted = await rcaOwner.draft({ issueKey: input.issueKey, episodeId: input.episodeId, body, dispatchKey: key })
  const canonical = await saveRef(store, { dispatchKey: key, issueKey: input.issueKey, episodeId: input.episodeId,
    path: input.path, review: 'unreviewed', digest: drafted.digest, revision: drafted.revision,
    ownerPath: drafted.path, workId: input.verification.workId, resultRevisionId: input.verification.revisionId,
    resultDigest: input.verification.digest, readback: true, replay: drafted.replay },
  { actor: input.actor, recordedAt: input.now })
  return { apiVersion: 'qa-progress/v1', operation: 'draft-rca', exitCode: 0, disposition: 'drafted',
    draft: { review: 'unreviewed', path: input.path, replay: drafted.replay,
      canonical: { path: drafted.path, digest: canonical.digest, revision: canonical.revision, readback: true } },
    effects: drafted.effects, gates: { fcHumanAcceptance: 'not-required' } }
}
