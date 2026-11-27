// The function tabs that show Cost by step and how each groups it (SPEC-verify-areview-cost §4.1,
// §4.4). Pure data: function id → costSteps options. Defect verify, Automation fix, New feature test and Formal
// verification are flat step views. Automation review groups by stage, by the run's skill: analyze
// (the automation-review run: gather … handoff and its judge / synth subagent steps), hand check (automation-review-hand) and file
// (automation-review-file). A step only one stage has decides by its name, whatever stamp window it fell in
// (a review run inside a hand session with no review stamp still bills judge / synth to analyze); shared
// steps (render, publish, between steps) follow the run's skill. A skill with no stage keeps its own name.
const AREVIEW_STAGES = Object.freeze({
  'automation-review': 'analyze',
  'automation-review-hand': 'hand check',
  'automation-review-file': 'file',
})

const STEP_STAGES = Object.freeze({
  gather: 'analyze', extract: 'analyze', rules: 'analyze', judge: 'analyze', synth: 'analyze', handoff: 'analyze',
  hand: 'hand check',
})

const areviewStageOf = (skill, step) => (AREVIEW_STAGES[skill] && STEP_STAGES[step]) || AREVIEW_STAGES[skill] || skill

export const COST_STEP_VIEWS = Object.freeze({
  // Defect verify: flat steps, each with one row per ticket (SPEC defect-verify-auto-mode C6).
  'defect-verify': Object.freeze({ byTicket: true }),
  // Automation fix (§4.3): flat steps of both fix skills (agent work, worktree, validate, scan, candidate,
  // local-run, publish, record-pr, (between steps)), in trace order.
  'automation-fix': Object.freeze({}),
  'automation-review': Object.freeze({ stageOf: areviewStageOf, stages: Object.freeze(['analyze', 'hand check', 'file']) }),
  // New feature test: flat qa-test-plan steps (sources … owner-review, detailed), in trace order.
  'new-feature-test': Object.freeze({}),
  // Formal verification: flat steps. Its tab may not exist yet; an entry with no function is unused.
  'formal-verification': Object.freeze({}),
})
