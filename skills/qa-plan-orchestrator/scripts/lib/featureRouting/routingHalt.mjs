// Pure: the phase-2.5 decision gate renderer + finalized-refine self-heal
// (ADR 0025, CONTEXT.md "Routing-unconfirmed halt"). Fired by runPhase2_5 BEFORE
// the resolver dispatch; exit code 5 (distinct from 3/4).
//
// ADR 0025 supersedes G4's parity-signal predicate: with no inference there is
// nothing to guess and therefore no "is this parity-looking?" question to ask.
// Any feature without a complete decided answer simply halts — accepted at ~100%
// of un-mapped features' first runs, because ask-once amortizes it to one
// declaration per feature, ever. hasParitySignal / matchedParitySignals /
// shouldHaltRouting / PARITY_SIGNAL_RE / preserveConfirmedRouting are deleted.
import { resolveFeatureDecision, validateDecisionCompleteness } from './featureTypeRouting.mjs'
import { VALID_FEATURE_TYPES } from './referenceHashing.mjs'

const DECLARATION_FORMS = `feature_type=<${VALID_FEATURE_TYPES.join('|')}> [legacy_reference=<surface>] [capability_applicability=required|not-applicable]`

// Pure: ONE halt asks for every missing field together — type, applicability, and
// the legacy reference (or its explicit disproof). Only a complete valid answer
// is persisted, and it is asked once ever: the shard suppresses the next run.
export function renderDecisionHalt({ featureId, diagnostics = [] }) {
  const reasons = (diagnostics.length ? diagnostics : [{ code: 'DECISION_UNDECIDED', message: 'no complete decided answer for this feature' }])
    .map((d) => `  - ${d.code}: ${d.message ?? d.value ?? ''}`.trimEnd())
  return [
    'HALT_ROUTING_UNCONFIRMED',
    'PHASE: phase2_5',
    `FEATURE: ${featureId}`,
    'REASON: this feature has no complete decided answer, so the coverage spine cannot be resolved.',
    '  A feature decision is two fields — feature_type (what kind of change this is) and',
    '  capability_applicability (must the legacy capability lane run). There is NO inference:',
    "  the answer comes only from your declaration or this feature's persisted parity-map shard.",
    ...reasons,
    'NEXT_ACTION: re-run with --feature-type "<declaration>" (or export FQPO_FEATURE_TYPE), then --resume.',
    '  Accepted declarations:',
    '    "parity of <surface>" | "parity-port[: <surface>]" | "enhancement" | "net-new" | "new feature"',
    `    "${DECLARATION_FORMS}"`,
    '  capability_applicability=required needs a legacy_reference (the legacy surface to research).',
    '  Declare capability_applicability=not-applicable to explicitly disprove the need for legacy research.',
    `  Only a COMPLETE valid answer is persisted — to references/parity-map/${featureId}.json —`,
    '  and it is asked ONCE EVER: the next run of this feature auto-decides from that shard.',
  ].join('\n')
}

const undecidedFromTask = (diagnostics) => ({
  feature_type: null, legacy_reference: null, capability_applicability: 'unconfirmed',
  decided: false, source: 'task-preserved', diagnostics,
})

// Pure: the ONLY escape for a finalized plan re-entered before its answer was
// ever persisted (Assumption 5). It heals from a COMPLETE valid task answer and
// nothing else — a legacy T3 guess (type_unconfirmed) is not an answer, and an
// incomplete/corrupt one keeps the prior spine and halts. Returns diagnostics as
// data; never logs.
export function selfHealFromTask(task, mapEntry = null) {
  if (task && task.type_unconfirmed) {
    return undecidedFromTask([{ code: 'TASK_TYPE_UNCONFIRMED', message: 'the persisted task carries a superseded low-confidence guess, not a decided answer' }])
  }
  const decision = resolveFeatureDecision({
    declaration: '',
    mapEntry: task ? { feature_type: task.feature_type, legacy_reference: task.legacy_reference, capability_applicability: task.capability_applicability } : null,
  })
  if (!decision.decided) return undecidedFromTask(decision.diagnostics)
  const completeness = validateDecisionCompleteness({ decision, mapEntry })
  if (!completeness.ok) return undecidedFromTask(completeness.errors)
  return { ...decision, source: 'task-preserved' }
}
