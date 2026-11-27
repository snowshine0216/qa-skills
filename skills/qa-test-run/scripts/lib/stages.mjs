// The qa-test-run stages a stage trace may name, and the owner's human-effort activities
// (SPEC-plan-run-metrics M3). Pure data.
// owner-wait: opens at each owner stop and closes when the owner answers; every stop is a new window.
// Activities: start-approval = the plan check and the account gate; unblock = the owner fixes a setup
// blocker or outage; candidate-review = the owner fills the Verdict, Reason, Approve, Jira and Spec
// cells; upload-confirm = the owner answers the Jira upload question; other = anything else.
export const QA_TEST_RUN_STAGES = Object.freeze(['owner-wait'])

// Stages whose time is the owner's turn, not the agent's.
export const QA_TEST_RUN_GATE_STAGES = Object.freeze(['owner-wait'])

export const isQaTestRunStage = (name) => QA_TEST_RUN_STAGES.includes(name)

export const QA_TEST_RUN_EFFORT_ACTIVITIES = Object.freeze([
  'start-approval', 'unblock', 'candidate-review', 'upload-confirm', 'other',
])

export const isQaTestRunActivity = (name) => QA_TEST_RUN_EFFORT_ACTIVITIES.includes(name)
