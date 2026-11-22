// Run-cost configuration per skill (SPEC-verify-areview-cost §4.8). Data only.
// traceFile / costReportFile: paths under the run folder. namedStep: the step a subagent goes to when
// its first user message names the run folder (defect-verify's browser-confirm rule).
// agentTypeSteps: subagent agentType → step. gateSteps: steps whose time is a person's turn.
// Later tasks add automation-review and qa-wdio-fix-jobs entries.
export const RUN_COST_CONFIG = Object.freeze({
  'defect-verify': Object.freeze({
    traceFile: 'trace.jsonl',
    costReportFile: 'cost_report.json',
    namedStep: 'browser-confirm',
    agentTypeSteps: Object.freeze({}),
    gateSteps: Object.freeze(['approve-cases', 'approve-verdict']),
  }),
})
