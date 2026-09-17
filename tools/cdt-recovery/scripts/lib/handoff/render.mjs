const linesFor = rows => rows.map(row => `- ${row.id ?? row.source} ${row.sha256}`)
const HASH = /^[a-f0-9]{64}$/
const BOUNDARY_FIELDS = ['personalInstallationDigest', 'rootSessionId', 'sessionIdentityAssurance',
  'freshSessionUserRef', 'sessionObservabilityLimit', 'handoffPath', 'transitionReceiptPath']
const text = value => typeof value === 'string' && value.trim() === value && value.length > 0

const closureState = ({ results, approval, merge }) => {
  if (results.state === 'handoff-committed' && merge?.sha && approval?.decision === 'accepted') return 'closed'
  if (results.state === 'transition-repair' || merge?.sha) return 'transition-repair'
  return 'open'
}

const sessionValid = gate => gate?.sessionIdentityAssurance === 'host-provided'
  ? text(gate.rootSessionId) && gate.freshSessionUserRef === null && gate.sessionObservabilityLimit === null
  : gate?.sessionIdentityAssurance === 'operator-attested' && gate.rootSessionId === null
    && text(gate.freshSessionUserRef) && text(gate.sessionObservabilityLimit)

const boundaryValid = ({ stage, results, approval, merge, gateResult }) => results.state !== 'handoff-committed'
  || (gateResult?.schema === 'cdt-stage-gate-result/v1' && gateResult.status === 'ready'
    && Array.isArray(gateResult.issues) && gateResult.issues.length === 0 && approval?.decision === 'accepted'
    && text(merge?.sha) && HASH.test(gateResult.personalInstallationDigest ?? '') && sessionValid(gateResult)
    && text(gateResult.handoffPath) && text(gateResult.transitionReceiptPath)
    && BOUNDARY_FIELDS.every(field => Object.hasOwn(gateResult, field) && gateResult[field] === stage[field]))

const shown = value => value ?? 'none'
const boundaryLines = gate => gate ? [
  `Personal installation digest: ${shown(gate.personalInstallationDigest)}`,
  `Root session ID: ${shown(gate.rootSessionId)}`,
  `Session identity assurance: ${shown(gate.sessionIdentityAssurance)}`,
  `Fresh session user ref: ${shown(gate.freshSessionUserRef)}`,
  `Session observability limit: ${shown(gate.sessionObservabilityLimit)}`,
  `Handoff path: ${shown(gate.handoffPath)}`,
  `Transition receipt path: ${shown(gate.transitionReceiptPath)}`,
] : []

const optionalLines = ({ results, approval, merge }) => [
  ...(approval?.userMessageRef ? [`Approval: ${approval.userMessageRef}`] : []),
  ...(merge?.sha ? [`Stage merge SHA: ${merge.sha}`, `Stage PR: ${merge.prNumber}`] : []),
  ...(results.rejection ? [`Rejection: ${results.rejection.evidenceId}: ${results.rejection.reason}`] : []),
  ...(results.nextAction ? [`Next action: ${results.nextAction}`] : []),
]

export const renderHandoff = ({ stage, results, approval, merge, nextStage, gateResult = null }) => {
  if (!boundaryValid({ stage, results, approval, merge, gateResult })) throw new Error('HANDOFF_BOUNDARY_MISMATCH')
  const state = closureState({ results, approval, merge })
  const lines = [
    `# Stage ${stage.id} handoff`,
    '',
    `Machine transition state: ${results.state ?? 'open'}`,
    `Human handoff Status: ${state}`,
    `Milestone: ${stage.milestone}`,
    `Worktree: ${stage.worktree}`,
    ...boundaryLines(gateResult),
    ...optionalLines({ results, approval, merge }),
    '',
    'Automated receipts:',
    ...linesFor(results.automatedReceipts ?? []),
    '',
    'Visual receipts:',
    ...linesFor(results.visualReceipts ?? []),
    '',
    'Source revisions:',
    ...linesFor(results.sourceRevisions ?? []),
    '',
    'Unresolved limits:',
    ...(results.unresolvedLimits ?? []).map(value => `- ${value}`),
    '',
    'Next milestone (verbatim):',
    '',
    nextStage.milestone,
    '',
    `First command: ${nextStage.firstCommand}`,
    '',
  ]
  return lines.join('\n')
}
