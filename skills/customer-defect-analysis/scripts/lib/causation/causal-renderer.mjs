import { isSubstantive } from './ledger-evidence.mjs'
import { validateCausationLedger } from './ledger-validation.mjs'
import { renderControlEvidence } from './control-renderer.mjs'

const INTRODUCING_PROOF_FIELDS = Object.freeze([
  ['first-bad-window', 'firstBadWindowEvidence'],
  ['parent-diff', 'parentDiffEvidence'],
  ['deployment', 'deployedEvidence'],
  ['mechanism', 'mechanismEvidence'],
  ['propagation', 'propagationEvidence'],
  ['counterfactual', 'counterfactualEvidence'],
])

function displayValue(value, fallback) {
  return isSubstantive(value) ? value.trim() : fallback
}

function formatEvidence(locators = []) {
  return locators.map((locator) => `\`${locator}\``).join(', ')
}

function mappedLines(title, items, renderItem) {
  if (items.length === 0) return [`- ${title}: none recorded.`]
  return [`- ${title}:`, ...items.map((item) => `  - ${renderItem(item)}`)]
}

function expectedContractLines(ledger) {
  const locators = [...new Set([
    ...(ledger.expectedContractEvidence ?? []),
    ...(ledger.supportedBehaviorEvidence ?? []),
  ])]
  return mappedLines('Expected contract evidence', locators, (locator) => `\`${locator}\``)
}

function observedFactLines(observedFacts) {
  return mappedLines('Observed facts', observedFacts, (fact) => (
    `\`${fact.id}\` ${fact.statement} — evidence: ${formatEvidence(fact.evidence)}`
  ))
}

function hypothesisLines(hypotheses) {
  return mappedLines('Hypotheses', hypotheses, (hypothesis) => (
    `\`${hypothesis.id}\` [${hypothesis.status}] ${hypothesis.statement} — evidence: ${formatEvidence(hypothesis.evidence)}`
  ))
}

function discriminatingTestLines(tests) {
  if (tests.length === 0) return ['- Discriminating tests: none recorded.']
  return [
    '- Discriminating tests:',
    ...tests.flatMap((test) => [
      `  - \`${test.id}\` [${test.hypothesisIds.join(', ')}] ${test.outcome} — evidence: ${formatEvidence(test.evidence)}`,
      ...renderControlEvidence(test),
    ]),
  ]
}

function mechanismLines(mechanismChain) {
  return mappedLines('Mechanism', mechanismChain, (step) => (
    `\`${step.stage}\` ${step.statement} — evidence: ${formatEvidence(step.evidence)}`
  ))
}

function introducingProofLine(candidate) {
  const proofs = INTRODUCING_PROOF_FIELDS.map(([label, field]) => (
    `${label}: ${formatEvidence(candidate[field])}`
  )).join('; ')
  return `    - ${proofs}`
}

function candidateLines(candidateChanges) {
  if (candidateChanges.length === 0) return ['- Candidate changes: none recorded.']
  const candidates = candidateChanges.flatMap((candidate) => {
    const evidence = candidate.role === 'introducing'
      ? `; merge-date: \`${candidate.mergeDate}\``
      : ` — evidence: ${formatEvidence(candidate.evidence)}`
    const summary = `  - \`${candidate.role}\`: ${candidate.url}${evidence}`
    return candidate.role === 'introducing'
      ? [summary, introducingProofLine(candidate)]
      : [summary]
  })
  return ['- Candidate changes:', ...candidates]
}

function evidenceGapLines(unknowns) {
  const gaps = unknowns
    .map((unknown) => displayValue(unknown?.statement ?? unknown, ''))
    .filter(Boolean)
  if (gaps.length === 0) return ['- Evidence gaps: none recorded.']
  return ['- Evidence gaps:', ...gaps.map((gap) => `  - ${gap}`)]
}

export function renderCausalEvidenceSection(ledger) {
  const validation = validateCausationLedger(ledger)
  if (!validation.valid) {
    throw new Error(`Cannot render invalid causation ledger:\n- ${validation.errors.join('\n- ')}`)
  }
  return [
    '## Classification and causal evidence',
    '',
    `- Axes: \`scopeDomain: ${ledger.scopeDomain}\`; \`changeStatus: ${ledger.changeStatus}\`; \`causalStatus: ${ledger.causalStatus}\`.`,
    ...(ledger.schemaVersion === 2 ? [`- Runtime layer: \`failureLayer: ${ledger.failureLayer ?? 'unresolved'}\`.`] : []),
    `- Conclusion: change history is \`${ledger.changeStatus}\`; causation is \`${ledger.causalStatus}\`.`,
    ...expectedContractLines(ledger),
    ...observedFactLines(ledger.observedFacts),
    ...hypothesisLines(ledger.hypotheses),
    ...discriminatingTestLines(ledger.discriminatingTests),
    ...mechanismLines(ledger.mechanismChain),
    ...candidateLines(ledger.candidateChanges),
    ...evidenceGapLines(ledger.unknowns),
  ].join('\n')
}
