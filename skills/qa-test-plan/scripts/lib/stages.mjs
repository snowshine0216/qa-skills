// The qa-test-plan steps a stage trace may name (SPEC-plan-stage-trace §2). Pure data.
// sources: skeleton steps 1-4; draft: step 5; model-author, model-run, coverage: step 6 (each may
// reopen; every reopening is a new window); pbt: the agent's PBT work — driving Bombadil, triage,
// replay (not a gate); freeze: step 7; questions: step 8; briefing: step 9;
// owner-review: the gate, open at each stop for the owner; detailed: the detailed stage.
export const QA_TEST_PLAN_STAGES = Object.freeze([
  'sources', 'draft', 'model-author', 'model-run', 'coverage', 'pbt', 'freeze', 'questions', 'briefing', 'owner-review', 'detailed',
])

// Steps whose time is the owner's turn, not the agent's.
export const QA_TEST_PLAN_GATE_STAGES = Object.freeze(['owner-review'])

export const isQaTestPlanStage = (name) => QA_TEST_PLAN_STAGES.includes(name)
