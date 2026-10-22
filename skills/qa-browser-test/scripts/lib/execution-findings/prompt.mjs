import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`
const entry = fileURLToPath(new URL('../../executionFinding.mjs', import.meta.url))
function categoryGuidance() {
  return `For a prevented case, capture a case-specific blocker (category:blocker) even when no product issue is
confirmed. For a deliberate skipped, deferred, manual-only, unsupported or out-of-scope decision, use
category:excluded_case and preserve its original disposition and reason. A pending lane candidate is
pending; an inactive conditional check retains its existing coverage status. Capture each affected case
separately with full prerequisites and its own exact next action. If one directly observed problem affects
several cases, capture one shared issue and link each independent blocker through related_records.
Repeat the full context in every blocker. Put actual actions in steps and unexecuted actions in
intended_steps; label unavailable URL/account facts explicitly until actually observed.`
}
export function executionIssuesBlock({ runDir, scenario, generation, scratchDir, mode = 'normal', context = {}, observationPrefix, credentialsFile }) {
  if (!runDir) return ''
  const payloadPath = join(scratchDir ?? join(runDir, 'scenarios', scenario.id, 'attempts', String(generation), 'scratch'), 'execution-issue.json')
  const command = `node ${quote(entry)} capture ${quote(runDir)} --from-file ${quote(payloadPath)}${credentialsFile ? ` --credentials-file ${quote(credentialsFile)}` : ''}`
  const seed = { category: 'issue', observation_id: `${observationPrefix ?? `${scenario.id}:${generation}`}:1`,
    title: 'Unavailable — replace with the concrete observed problem.',
    context: { ...context, unit_id: scenario.id, mode, attempt: generation },
    affected_cases: [{ id: scenario.id, name: scenario.title ?? 'Unavailable — exact case name not supplied.' }],
    observation: 'Unavailable — replace with the actual observation.', next_action: 'Unavailable — describe the next action.' }
  return `## Execution issues — capture immediately

Capture each meaningful product, automation or tool problem **before recovery and before terminal result**,
including a problem that later recovers to PASS. Routine successful waits need no issue. This is separate
from reusable Strategy Test knowledge and behavioral findings; preserve the actual test outcome.

Read skills/qa-browser-test/references/execution-findings/capture.md for the payload and closed-book
recipe. Save partial facts immediately; mark unavailable facts explicitly and enrich this same record later.

${categoryGuidance()}

Create an observation payload at ${payloadPath} (mkdir its parent first). Serialize a JS object with
JSON.stringify; begin with this identity and replace the unavailable prose with observed facts:

\`\`\`json
${JSON.stringify(seed, null, 2)}
\`\`\`

Run this command unpiped and inspect its JSON response:

\`\`\`bash
${command}
\`\`\`

A successful response has stored:true, record_id and record_path. Keep record_id for recovery/enrichment;
use a new observation_id for each timestamped update, and reuse observation_id only when retrying the
same write. Capture exact observed URL, actual username/role, full object names and one action per numbered
step; inline expected/actual result, current state and exact next action. Evidence is optional supporting proof.
Never write passwords or tokens into the payload. Complete readiness requires a human-readable recipe,
not field presence. Missing facts leave a truthful partial record and do not pause execution.

On EXECUTION_FINDINGS_CAPTURE_PAUSED or any nonzero capture exit: stop this affected executor before its
next browser action or terminal result; preserve the payload, surface the error to the orchestrator, and
retry this same observation after storage is repaired. The command already retries persistence three times.
The live display reads execution-findings/index.md and retains the separate issue even after recovery.
`
}
