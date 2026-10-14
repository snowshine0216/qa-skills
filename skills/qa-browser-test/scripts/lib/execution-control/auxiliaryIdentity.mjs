import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const ENVELOPE_KEYS = ['schema_version', 'run_id', 'subtype', 'scope', 'reset_epoch',
  'parent_planned_ids', 'body', 'budgets', 'lease_requirements']

export const auxiliaryProposalEnvelope = (input) => Object.fromEntries(ENVELOPE_KEYS
  .filter((key) => Object.hasOwn(input ?? {}, key)).map((key) => [key, input[key]]))

export const auxiliaryProposalDigest = (input) => sha256Bytes(
  canonicalLeanJson(auxiliaryProposalEnvelope(input)),
)

export function auxiliaryIdentity(input) {
  const identity = { run_id: input.run_id, subtype: input.subtype, scope: input.scope,
    reset_epoch: input.reset_epoch, proposal_digest: input.proposal_digest }
  return `aux-${sha256Bytes(canonicalLeanJson(identity))}`
}
