// The function tabs that show Cost by step and how each groups it (SPEC-verify-areview-cost §4.1,
// §4.4). Pure data: function id → costSteps options. RTT verify and Automation fix are flat step views. Automation
// review groups by stage, by the run's skill: analyze (the automation-review run: gather … handoff
// and its judge / synth subagent steps), hand check (automation-review-hand) and file
// (automation-review-file). A skill with no stage keeps its own name, so nothing is dropped.
const AREVIEW_STAGES = Object.freeze({
  'automation-review': 'analyze',
  'automation-review-hand': 'hand check',
  'automation-review-file': 'file',
})

const areviewStageOf = (skill) => AREVIEW_STAGES[skill] ?? skill

export const COST_STEP_VIEWS = Object.freeze({
  'rtt-verify': Object.freeze({}),
  // Automation fix (§4.3): flat steps of both fix skills (agent work, worktree, validate, scan, candidate,
  // local-run, publish, record-pr, (between steps)), in trace order.
  'automation-fix': Object.freeze({}),
  'automation-review': Object.freeze({ stageOf: areviewStageOf, stages: Object.freeze(['analyze', 'hand check', 'file']) }),
})
