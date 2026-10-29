import { createHash } from 'node:crypto'
import { EvaluationPromotionApplyError } from './evaluationPromotionApplyIo.mjs'
import { definitionDigest, normalizeEvaluationCaseDefinition } from './evaluationCaseDefinition.mjs'
import { stableStringify } from './suite.mjs'

const digestBytes = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const failure = (code, message, details) => { throw new EvaluationPromotionApplyError(code, message, details) }
const same = (left, right) => stableStringify(left) === stableStringify(right)

const editCases = ({ packet, draft, cases, proposed }) => {
  const index = cases.findIndex(value => value.case_id === packet.case_id)
  const current = cases[index]
  const currentDigest = current ? definitionDigest(current) : null
  const baseValid = definitionDigest(packet.definition_delta.current) === packet.base_case_digest
  if (!baseValid || (currentDigest !== packet.base_case_digest && currentDigest !== packet.definition_digest)) {
    failure('GOVERNED_BASE_STALE', `Governed evaluation case "${packet.case_id}" has changed`)
  }
  if (currentDigest === packet.definition_digest && !same(current, proposed)) {
    failure('GOVERNED_BASE_STALE', `Governed evaluation case "${packet.case_id}" has changed`)
  }
  const before = cases.map((value, offset) => offset === index ? packet.definition_delta.current : value)
  const resulting = cases.map((value, offset) => offset === index ? proposed : value)
  return Object.freeze({ before, resulting, alreadyApplied: currentDigest === packet.definition_digest })
}

const newCases = ({ packet, cases, otherCases, proposed }) => {
  const index = cases.findIndex(value => value.case_id === packet.case_id)
  const collision = otherCases.some(value => value.case_id === packet.case_id)
  if (collision || (index >= 0 && !same(cases[index], proposed))) {
    failure('NEW_CASE_ID_COLLISION', `Evaluation case ID "${packet.case_id}" already exists`)
  }
  return index >= 0
    ? Object.freeze({ before: cases.filter((_value, offset) => offset !== index), resulting: cases, alreadyApplied: true })
    : Object.freeze({ before: cases, resulting: [...cases, proposed], alreadyApplied: false })
}

export const prepareEvaluationPromotionTransformation = ({
  packet, draft, suiteDocument, otherCases, target, targetBytes,
}) => {
  const proposed = normalizeEvaluationCaseDefinition(packet.target_suite, draft.definition)
  const transition = draft.kind === 'edit'
    ? editCases({ packet, draft, cases: suiteDocument.cases, proposed })
    : newCases({ packet, cases: suiteDocument.cases, otherCases, proposed })
  const beforeBytes = stableStringify({ ...suiteDocument, cases: transition.before })
  const resultingBytes = stableStringify({ ...suiteDocument, cases: transition.resulting })
  const observedDigest = digestBytes(targetBytes)
  const prepared = Object.freeze({
    promotion_id: packet.promotion_id, promotion_digest: packet.promotion_digest,
    canonical_target_root: target.root, branch: target.branch, target_file: target.path,
    target_relative_file: target.relative, base_digest: digestBytes(beforeBytes), original_digest: observedDigest,
    promoted_definition_digest: packet.definition_digest, resulting_definition_digest: packet.definition_digest,
    resulting_bytes: resultingBytes, resulting_digest: digestBytes(resultingBytes),
    digest_state: transition.alreadyApplied ? 'already-applied' : 'safe-to-apply',
  })
  if (transition.alreadyApplied && observedDigest !== prepared.resulting_digest) {
    failure('APPLY_WRITE_CONFLICT', 'Governed target digest does not match its promoted definition')
  }
  return prepared
}
