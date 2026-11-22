// The function tabs that show Cost by step and how each groups it (SPEC-verify-areview-cost §4.1,
// §4.4). Pure data: function id → costSteps options. RTT verify is a flat step view. Automation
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
  'automation-review': Object.freeze({ stageOf: areviewStageOf, stages: Object.freeze(['analyze', 'hand check', 'file']) }),
})
