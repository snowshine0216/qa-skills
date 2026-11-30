// The skill-and-stage model matrix: the cost/quality routing rule for every QA subagent
// stage. Browser execution and approved locator/interaction fixes run on Sonnet high;
// synthesis, handoffs and Jira/CLI chores on Sonnet medium; defect write-ups, hard scope merges,
// test-plan skeleton drafts and defect-verify case plans on Opus medium (owner, 2026-11-30). Agent routes (agent-routes.mjs) cite these rows.
const routeEntries = [
  ['qa-wdio-author', ['analyze', 'author'], 'qa-opus-high'],
  [
    'qa-wdio-fix-jobs',
    ['hard-diagnosis', 'standard-fix', 'possible-assertion-change', 'assertion-change'],
    'qa-opus-high',
  ],
  ['qa-wdio-fix-jobs', ['approved-locator', 'approved-interaction'], 'qa-sonnet-high'],
  ['automation-review', ['judge', 'judge-repair'], 'qa-judge'],
  ['automation-review', ['synth', 'pattern-notes', 'synth-repair'], 'qa-sonnet-medium'],
  ['automation-review', ['hand', 'hand-retry'], 'qa-sonnet-high'],
  ['automation-review', ['file-handoff', 'jira-handoff'], 'qa-sonnet-medium'],
  ['automation-review', ['approved-locator-fix', 'approved-interaction-fix'], 'qa-sonnet-high'],
  ['defect-verify', ['build-inclusion'], 'qa-sonnet-medium'],
  ['defect-verify', ['case-list'], 'qa-opus-medium'],
  ['defect-verify', ['browser-confirm'], 'qa-sonnet-high'],
  ['qa-test-plan', ['draft'], 'qa-opus-medium'],
  ['qa-test-plan', ['regular-scope'], 'qa-sonnet-high'],
  ['qa-test-plan', ['merge-hard-scope'], 'qa-opus-medium'],
  ['qa-test-run', ['execute-approved-plan', 'strategy-browser'], 'qa-sonnet-high'],
  ['qa-test-run', ['defect-write-up'], 'qa-opus-medium'],
  ['build-inclusion', ['prove-merged-pr'], 'qa-sonnet-medium'],
  ['jira-cli', ['search', 'transition', 'evidence-comment'], 'qa-sonnet-medium'],
  ['strategy-test', ['browser'], 'qa-sonnet-high'],
  ['strategy-test', ['hard-authoring'], 'qa-opus-medium'],
]

export const MATRIX_ROWS = Object.freeze(
  routeEntries.map(([skill, stages, group]) =>
    Object.freeze({ skill, stages: Object.freeze([...stages]), group: `group/${group}` }),
  ),
)

const routePolicy = Object.freeze(
  Object.fromEntries(
    routeEntries.flatMap(([skill, stages, group]) =>
      stages.map((stage) => [`${skill}:${stage}`, `group/${group}`]),
    ),
  ),
)

export function resolveRoute({ skill, stage }) {
  const route = routePolicy[`${skill}:${stage}`]
  if (route) return route

  throw new Error(`No Magpie route for skill "${skill}" at explicit stage "${stage}"`)
}
