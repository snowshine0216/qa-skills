import { findingsForUnit } from './resume.mjs'
import { renderFinding } from './presentation.mjs'

export function executionResumeBlock({ handoff, unitId }) {
  const records = findingsForUnit(handoff, unitId)
  if (!records.length) return ''
  return `## Persisted execution handoff — read before browser actions

Read the records below before acting. They retain the latest observed browser/object state,
reset needs, outstanding condition and exact next action. Recovered issues remain visible.
A finding is handoff context only: it grants no PASS, does not skip checks, and cannot override
fingerprint, dependency, generation, attempt, approval or recovery limits. Verify the current
account, URL, source, environment, project, build and exact object state before reusing any facts.
When any material context changes, capture a new observation with that context and a fresh recipe;
do not treat old evidence as proof. Unknown details remain unavailable and do not pause execution.

${records.map(renderFinding).join('\n')}\n`
}
