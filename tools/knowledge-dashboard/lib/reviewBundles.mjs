import { createHash } from 'node:crypto'
import { validateReferencePlan } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/referencePlanValidator.mjs'

const SHA256 = /^sha256:[a-f0-9]{64}$/
const policies = Object.freeze({
  domain: { owner: 'strategy-knowledge', required: ['proposal.json'], command: 'strategy-knowledge apply-feedback' },
  operational: { owner: 'strategy-knowledge', required: ['proposal.json'], command: 'strategy-knowledge apply-feedback' },
  'cross-functional': { owner: 'qa-plan-gap-miner', required: ['proposal.json'], command: 'qa-plan-gap-miner promote' },
  'xmind-waiver': { owner: 'strategy-knowledge', required: ['waiver.json'], command: 'strategy-knowledge apply-feedback' },
  golden: {
    owner: 'golden-admission', command: 'strategy-knowledge evaluate-corpus --offline',
    required: ['case.json', 'source-manifest.json', 'source-hierarchy.json', 'coverage-obligations.json', 'reference-plan.md', 'glossary-expansions.json', 'adjudication.json'],
  },
})
const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const digest = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const contentOf = component => component?.content ?? null
const parseJson = component => {
  try { return typeof contentOf(component) === 'string' ? JSON.parse(contentOf(component)) : contentOf(component) }
  catch { return null }
}
const componentMap = components => new Map(components.map(component => [component.name, component]))

const baseBlockers = (policy, components) => {
  const byName = componentMap(components)
  return [
    ...policy.required.filter(name => !byName.has(name)).map(name => `missing:${name}`),
    ...components.filter(component => !SHA256.test(component.digest ?? '')).map(component => `invalid-digest:${component.name}`),
  ]
}

const proposalBlockers = (bundleType, byName) => {
  if (bundleType === 'xmind-waiver') {
    const waiver = parseJson(byName.get('waiver.json'))
    return waiver?.source_digest && waiver?.reason ? [] : ['waiver-lineage-or-reason-missing']
  }
  const proposal = parseJson(byName.get('proposal.json'))
  const actual = String(proposal?.article?.type ?? '').replaceAll('_', '-')
  return actual === bundleType ? [] : ['proposal-type-mismatch']
}

const rootsAccounted = (source, hierarchy) => {
  const expected = new Set((source?.roots ?? []).map(root => root.attachment_id))
  const actual = new Set((hierarchy?.roots ?? []).map(root => root.attachment_id))
  return expected.size > 0 && expected.size === actual.size && [...expected].every(id => actual.has(id))
}
const rolesComplete = hierarchy => (hierarchy?.nodes ?? []).every(node => ['group', 'mapped', 'excluded'].includes(node.reviewed_role))
const leavesComplete = coverage => {
  const dispositions = new Map((coverage?.dispositions ?? []).map(item => [item.source_node_id, item.decision]))
  return (coverage?.leaves ?? []).length > 0 && coverage.leaves.every(leaf => ['mapped', 'excluded'].includes(dispositions.get(leaf.source_node_id)))
}
const goldenBlockers = (byName, currentGlossaryDigest) => {
  const caseRecord = parseJson(byName.get('case.json'))
  const source = parseJson(byName.get('source-manifest.json'))
  const hierarchy = parseJson(byName.get('source-hierarchy.json'))
  const coverage = parseJson(byName.get('coverage-obligations.json'))
  const adjudication = parseJson(byName.get('adjudication.json'))
  const plan = validateReferencePlan(contentOf(byName.get('reference-plan.md')))
  return [
    source?.source_kind === 'xmindmark' ? null : 'source-not-xmind',
    rootsAccounted(source, hierarchy) ? null : 'attachment-roots-incomplete',
    rolesComplete(hierarchy) ? null : 'node-roles-incomplete',
    leavesComplete(coverage) ? null : 'leaf-dispositions-incomplete',
    !currentGlossaryDigest || caseRecord?.glossary_snapshot_digest === currentGlossaryDigest ? null : 'glossary-snapshot-stale',
    plan.valid ? null : 'qa-plan-template-invalid',
    adjudication?.status === 'ready' ? null : 'adjudication-incomplete',
  ].filter(Boolean)
}

export function buildReviewBundle({ bundle_id, bundle_type, components, current_glossary_digest = null }) {
  const policy = policies[bundle_type]
  if (!policy) throw new Error(`Unknown review bundle type: ${bundle_type}`)
  const blockers = baseBlockers(policy, components)
  if (!blockers.length) blockers.push(...(bundle_type === 'golden'
    ? goldenBlockers(componentMap(components), current_glossary_digest)
    : proposalBlockers(bundle_type, componentMap(components))))
  const componentDigests = components.map(({ name, artifact_id, digest: componentDigest, required = true, source_snapshot, page_id, status }) => ({
    name, artifact_id, digest: componentDigest, required,
    source_snapshot: source_snapshot ?? null, page_id: page_id ?? null, status: status ?? null,
  }))
  return {
    schema_version: 1, bundle_id, bundle_type, owner: policy.owner, components: componentDigests,
    bundle_digest: digest(componentDigests), ready: blockers.length === 0, blockers,
    application_state: 'not-applied', next_command: policy.command,
    evaluation_blocker: bundle_type === 'golden' ? 'offline-double-run-required' : null,
  }
}

export function validateBundleDecision(bundle, input) {
  if (!['approve', 'reject', 'feedback'].includes(input.decision)) throw new Error('Decision must be approve, reject, or feedback')
  if (!input.reviewer?.trim()) throw new Error('Decision reviewer is required')
  if (input.expected_digest !== bundle.bundle_digest) throw new Error('Review bundle digest is stale')
  if (input.decision === 'approve' && !bundle.ready) throw new Error('Review bundle is not ready for approval')
  if (!input.reason?.trim()) throw new Error('Decision reason is required')
  const eventType = { approve: 'review.approved', reject: 'review.rejected', feedback: 'review.feedback' }[input.decision]
  const resultingStatus = input.decision === 'approve' ? 'needs-process' : input.decision === 'reject' ? 'rejected' : 'needs-review'
  return {
    event_type: eventType,
    bundle_id: bundle.bundle_id, artifact_digest: bundle.bundle_digest, actor: input.reviewer.trim(),
    summary: input.reason.trim(), reason: input.reason.trim(), status: input.decision === 'feedback' ? 'feedback' : resultingStatus,
    previous_status: 'needs-review', resulting_status: resultingStatus,
    source_path: `review-bundles/${bundle.bundle_id}.json`, application_state: 'not-applied',
  }
}
