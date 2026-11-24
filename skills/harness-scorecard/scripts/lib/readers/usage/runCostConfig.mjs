// Run-cost configuration per skill (SPEC-verify-areview-cost §4.3, §4.4, §4.8). Data only.
// traceFile / costReportFile: paths under the run folder. namedStep: the step a subagent goes to when
// its first user message names the run folder (defect-verify's browser-confirm rule).
// agentTypeSteps: subagent agentType → step. gateSteps: steps whose time is a person's turn.
// stepsInWindow: only trace steps that overlap this session's run window (a run folder's trace also
//   holds the steps other sessions wrote). betweenStep: the name of the run's usage outside every
//   trace step (default "(between steps)"); its wall time is the run window minus the steps, and the
//   run's wall time is its whole window. windowStep: no trace; the whole run window is this one step.
// runSuffix: the run key is `<runDir>#<suffix>`, so stages sharing one run folder get a row each.
// runSkillUnder: run-folder prefix → the run (skill) a stamp there belongs to.

const FIX = Object.freeze({
  traceFile: 'trace.jsonl',
  agentTypeSteps: Object.freeze({ 'automation-review-fix': 'agent work' }),
  gateSteps: Object.freeze([]),
  stepsInWindow: true,
  betweenStep: 'agent work',
})

const REVIEW_TRACE = 'trace/trace.jsonl'

export const RUN_COST_CONFIG = Object.freeze({
  'defect-verify': Object.freeze({
    traceFile: 'trace.jsonl',
    costReportFile: 'cost_report.json',
    namedStep: 'browser-confirm',
    agentTypeSteps: Object.freeze({}),
    gateSteps: Object.freeze(['approve-cases', 'approve-verdict']),
  }),
  'automation-review': Object.freeze({
    traceFile: REVIEW_TRACE,
    agentTypeSteps: Object.freeze({ 'automation-review-judge': 'judge', 'automation-review-synth': 'synth' }),
    gateSteps: Object.freeze([]),
    stepsInWindow: true,
  }),
  'automation-review-hand': Object.freeze({
    traceFile: REVIEW_TRACE,
    agentTypeSteps: Object.freeze({ 'automation-review-hand': 'hand' }),
    gateSteps: Object.freeze([]),
    stepsInWindow: true,
    runSuffix: 'hand',
  }),
  'automation-review-file': Object.freeze({ windowStep: 'file', agentTypeSteps: Object.freeze({}), gateSteps: Object.freeze([]), runSuffix: 'file' }),
  // prepare-fix … finish-fix / settle-fix: the whole fix window (D5); qa-wdio-fix-jobs --case verbs inside it.
  'automation-review-fix': FIX,
  // Direct runs under qa-wdio-fix-jobs/<run>; in an automation-review fix folder its stamps are that fix.
  'qa-wdio-fix-jobs': Object.freeze({ ...FIX, runSkillUnder: Object.freeze({ 'automation-review/': 'automation-review-fix' }) }),
  // The plan's stage trace (skills/qa-test-plan/scripts/stage.mjs) in its canonical folder; the owner's turn is gate wait.
  'qa-test-plan': Object.freeze({
    traceFile: 'trace.jsonl',
    gateSteps: Object.freeze(['owner-review']),
    stepsInWindow: true,
    agentTypeSteps: Object.freeze({}),
  }),
})
