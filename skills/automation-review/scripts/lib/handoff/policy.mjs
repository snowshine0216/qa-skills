// The profile's action switches (SPEC-actions "Switches", F4 "Jira fields"), pure accessors:
//   fixPolicyOf    handoff.fix { mode: plan-only | approved-draft, maxPerRun 1..3 (default 3) }
//   jiraFieldsOf   handoff.jira { project, issueType, components, priority, assignee, labels }, every
//                  field the owner did not set left empty (never guessed); labels always carry
//                  ai-discovered (added when missing).
//   jiraConfigured project and issue type set: until then nothing is filed.
export const FIX_MODES = Object.freeze(['plan-only', 'approved-draft'])
export const DEFAULT_FIX_MODE = 'plan-only'
export const DEFAULT_MAX_FIXES = 3
export const AI_LABEL = 'ai-discovered'

export const fixPolicyOf = (profile) => ({
  mode: profile?.handoff?.fix?.mode ?? DEFAULT_FIX_MODE,
  maxPerRun: profile?.handoff?.fix?.maxPerRun ?? DEFAULT_MAX_FIXES,
})

const withAiLabel = (labels) => (labels.includes(AI_LABEL) ? [...labels] : [...labels, AI_LABEL])

export const jiraFieldsOf = (profile) => {
  const jira = profile?.handoff?.jira ?? {}
  return {
    project: jira.project ?? null,
    issueType: jira.issueType ?? null,
    components: [...(jira.components ?? [])],
    priority: jira.priority ?? null,
    assignee: jira.assignee ?? null,
    labels: withAiLabel(jira.labels ?? []),
  }
}

export const jiraConfigured = (profile) => {
  const { project, issueType } = jiraFieldsOf(profile)
  return project !== null && issueType !== null
}
