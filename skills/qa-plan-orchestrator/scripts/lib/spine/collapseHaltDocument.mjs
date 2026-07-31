// Pure: the document an operator actually answers from.
//
// Check 6.7 asks whether the parity question can be answered WITHOUT opening the
// spine. That is the whole design brief: coverage_spine.json is a large machine
// artifact, and a halt that says "3 collapses unconfirmed, see the spine" moves
// the work rather than doing it. So every proposal renders both sides in full —
// the representative that would be kept, each member that would stop being
// tested, and the evidence offered for each — plus the exact command to answer.
//
// It deliberately does NOT present the resolver's `equivalence_status` as a
// recommendation. On the 2026-07-28 BCIN-8194 run that field read "verified" for
// a collapse that would have dropped three real localization strings. It is
// shown, labelled as the resolver's own claim, and nothing more.
import { COLLAPSE_VERDICTS } from './collapseDecisionGate.mjs'

/** The halt token, and what an operator greps for. */
export const COLLAPSE_HALT = 'HALT_COLLAPSE_UNCONFIRMED'

const bullet = (text) => `  - ${text}`

// `collapse_supports` (valueEquivalence.COLLAPSE_SUPPORTS) is the STRUCTURED
// basis for the claim, and the one field that makes a cross-surface fold
// decidable: "shared-path" asserts something about code, which can be checked
// against the cited change; "common-oracle" asserts only that two separate
// implementations are expected to agree, which across a surface boundary is
// the weak case this gate exists to catch. Rendering the tag alone would not
// be enough — an operator who has not read the resolver's prompt has no way to
// know which of the two is the strong one, so each carries its gloss.
const MECHANISM_GLOSS = Object.freeze({
  'shared-path': 'the two run the same code; check the cited change touches ONE path, not two',
  'common-oracle': 'separate implementations expected to agree; nothing here claims shared code',
})

function renderMechanism(member) {
  const basis = member.collapseSupports
  if (!basis) return '      claimed mechanism: NONE STATED — neither shared-path nor common-oracle offered'
  const gloss = MECHANISM_GLOSS[basis] ?? 'unrecognized basis — treat as unstated'
  return `      claimed mechanism: ${basis} — ${gloss}`
}

function renderMember(member) {
  const evidence = member.evidenceIds.length > 0
    ? `evidence ${member.evidenceIds.join(', ')}`
    : 'NO EVIDENCE offered'
  const claim = member.equivalenceStatus
    ? `resolver's claim: ${member.equivalenceStatus}`
    : "resolver's claim: unstated"
  return [
    bullet(`"${member.value}"`),
    `      would STOP being tested separately — ${evidence}`,
    renderMechanism(member),
    `      reason given: ${member.reason ?? '(none)'}  [${claim}]`,
  ].join('\n')
}

function renderParityNote(proposal) {
  if (!proposal.parity) return []
  return [
    `    CROSS-SURFACE: this claim spans ${proposal.surfaces.join(' <-> ')}.`,
    '    Each client is a separate implementation, so "behaves the same" is a claim about',
    '    code that has to be checked, not inferred. Answer this one on evidence.',
  ]
}

function renderPending(proposal) {
  return [
    `${proposal.key}`,
    `    dimension: ${proposal.dimensionId}   class: ${proposal.classId}`,
    ...renderParityNote(proposal),
    `    KEEP (representative): "${proposal.representative ?? '(unnamed)'}"`,
    '    COLLAPSE AWAY:',
    ...proposal.members.map(renderMember),
    `    ANSWER: --confirm-collapse '${proposal.key}=accept'   (the members are genuinely equivalent — test one)`,
    `        or: --confirm-collapse '${proposal.key}=reject'   (they are not — keep testing each)`,
  ].join('\n')
}

function renderRejected({ proposal, decision }) {
  return [
    `${proposal.key}`,
    `    This has ALREADY BEEN ANSWERED: rejected by ${decision.decided_by} on ${decision.decided_at}.`,
    `    Recorded reason: ${decision.rationale ?? '(none recorded)'}`,
    `    The resolver proposed it again anyway, folding ${proposal.members.length} value(s) into`,
    `    "${proposal.representative ?? '(unnamed)'}". You are NOT being asked a second time.`,
    '    RE-RESOLVE the spine without this collapse — delete coverage_spine.json and --resume,',
    '    so the resolver runs again with the recorded decision in force.',
  ].join('\n')
}

const PREAMBLE = [
  'REASON: this run proposes to stop testing some values on the grounds that they behave',
  '  identically to another value. That is a COVERAGE decision: accepted wrongly, the lost',
  '  scenarios never appear in any later phase and nothing downstream can tell the',
  '  difference between "equivalent" and "quietly dropped". Every collapse is therefore',
  '  confirmed once, by a person, and the answer is kept.',
]

const closing = (featureId, mapDirNote) => [
  '',
  'NEXT_ACTION: answer each key above, then --resume.',
  `  Answers are recorded to ${mapDirNote}/${featureId}.json with who decided and when,`,
  `  and are replayed on every later run of ${featureId} — you are asked ONCE per collapse.`,
  `  Verdicts: ${COLLAPSE_VERDICTS.join(' | ')}. Repeat --confirm-collapse to answer several at once.`,
]

/**
 * Pure: the full `halt_phase2_5_collapse.md` body.
 *
 * `partition` is `collapseDecisionGate`'s output. Confirmed proposals are
 * deliberately absent — this document is the list of things still to do.
 */
export function renderCollapseHalt({ featureId, partition, mapDirNote = 'references/collapse-map' }) {
  const { pending = [], rejected = [] } = partition ?? {}
  return [
    COLLAPSE_HALT,
    'PHASE: phase2_5',
    `FEATURE: ${featureId}`,
    ...PREAMBLE,
    ...(pending.length > 0
      ? ['', `UNANSWERED (${pending.length}):`, '', ...pending.map(renderPending)]
      : []),
    ...(rejected.length > 0
      ? ['', `PROPOSED AGAIN AFTER BEING REJECTED (${rejected.length}):`, '', ...rejected.map(renderRejected)]
      : []),
    ...closing(featureId, mapDirNote),
  ].join('\n')
}
