// The asserted capture recipe, shared with the Preflight preamble so one prompt cannot
// teach two forms of the same command. The CONTRACT paragraph (what the marker obliges)
// is deliberately NOT repeated here: buildPreamble renders it, and buildPreamble is
// prepended to every unit prompt in every stage, while these two blocks are Stage 6 only.
import {
  captureFindingCommand,
  serializeFindingRecipe,
  CAPTURE_FAILURE_MARKER,
} from '../browser-session/captureFindingCommand.mjs'

// Pure: splice the loaded exec_briefing.md template's `{{SCRATCH_DIR}}` placeholder with
// the literal per-attempt scratch dir path (Task 2, checklist 3, A8). The caller —
// buildScenarioPrompt via loadExecBriefing() — owns reading the template file; this
// function is substitution only, so it stays pure/I/O-free like every other block builder
// in this module.
export function execBriefingBlock(briefingText, scratchDir) {
  return briefingText.split('{{SCRATCH_DIR}}').join(scratchDir)
}

export function provenAbsenceCitationBlock(projection) {
  const citation = projection?.citation
  if (!citation?.proving_unit || !citation?.evidence?.result_path) return ''
  if (citation.key === 'library.keep-only-exclude') {
    return `
## Proven absence

${citation.proving_unit} already proved the Keep Only/Exclude control absent in this
surface/mode/object context (${citation.evidence.result_path}). Keep Only/Exclude work was
removed from this unit; do not re-prove it. Keep the required failed check as
UI_CONTROL_ABSENT. Execute every remaining step/check normally.\n`
  }
  return `
## Proven absence

${citation.proving_unit} already proved the Pause control absent in consumption mode
(${citation.evidence.result_path}). Pause-family work was removed from this unit; do not
re-prove it. Execute every remaining step/check normally.\n`
}

// Pure: build the transient-error and single-retry guidance block.
// Injected into every Stage 6 scenario prompt so executors never have to
// rediscover the over-drive / back-pressure error set.
//
// Full recipe lives in:
//   skills/strategy-test/interaction-skills/waits.md
//   skills/strategy-test/domain-skills/library/selector-catalog.md
export function transientErrorsBlock() {
  return `## Transient errors — over-drive / back-pressure symptoms

The mstrmojo dashboard editor is sensitive to over-driving. Pace **every browser action 2–4s apart**. The errors below are Envoy/Istio gateway back-pressure or editor self-protection, **NOT real test failures**:

| Error text | Source |
|---|---|
| \`no healthy upstream\` | Envoy/Istio gateway — transient (seen on Copy-To, Duplicate ops) |
| \`Document model load timeout\` | Editor model overloaded by too-fast requests |
| \`An error has occurred\` | Generic mstrmojo alert — often transient on first attempt |
| \`This session may have timed out or the connection is down\` | Over-drive alert; editor self-heals after dismiss |

### Single-retry recipe (for any of the above)

1. Dismiss the alert: click its OK button (\`.mstrmojo-Button\` with text \`OK\` — use \`[id^=mojoAlert]\` to scope to the dialog).
2. Wait **8–10s** for the editor to self-heal.
3. Re-probe the widget inventory / page state.
4. Retry the action **once**.
5. **Do NOT reload** — a reload discards unsaved edits and is not needed; the editor self-heals after dismiss+pause.

Capture an execution issue immediately before this retry; append the recovery or persistent failure to that same record.

> See \`skills/strategy-test/interaction-skills/waits.md\` (§ "Library dashboard editor — pacing, navigation, and transient alerts") and \`skills/strategy-test/domain-skills/library/selector-catalog.md\` (§ "Transient server errors during Copy/Duplicate") for the full recipe.`
}

// `screenshotBlock` used to live here. It moved to ./screenshotLocation.mjs when it grew
// the allowed-roots contract — this module was at 164 of its 200 lines and the qbt ratchet
// baseline is empty, so there was no room and no accept path. Import it from its physical
// home; a re-export here would be a facade and the repo rejects those.

// Pure: the per-step execution protocol. Static text — lifted verbatim out of
// buildScenarioPrompt (#374 I7), which was 173 lines against the plan's <=50 bar.
export function executionInstructionsBlock(executionControl = null) {
  const control = executionControl?.policy?.mode && executionControl.policy.mode !== 'off'
    ? `

## Active execution control

This attempt is bound to run ${executionControl.attempt.run_id}, unit ${executionControl.attempt.unit_id},
generation ${executionControl.attempt.generation}. Use the registered \`record-checkpoint\` command at
meaningful checks, prerequisite failures, changed hypotheses, and before long waits. A heartbeat may omit evidence;
every blocker or assertion needs a run-confined evidence reference. The checkpoint source fingerprint is
\`${executionControl.policy.manifest_digest ?? 'unavailable'}\`. Read this generation's
\`control_response.json\` before each browser interaction. On \`stop_safe\`, stop at the next safe boundary and
use \`ack-control\` with the exact decision identity and safe-stop state before returning. Never treat a checkpoint
or acknowledgement as a terminal scenario result.`
    : ''
  return `## Instructions

For each step:
1. Execute the browser action using the playwright-cli skill.
2. Verify the expected result (snapshot, text check, screenshot).
3. If step succeeds: record PASS, move to next step.
4. If step fails:
   a. Take a screenshot of the current state.
   b. Capture an execution issue immediately, then try up to 2 recovery attempts (different selectors, wait longer, etc.).
   c. If recovered: record PASS and capture a finding (see below) describing the recovery.
   d. If not recovered: record FAIL or BLOCKED.
5. If a step is marked blocking=true and fails: stop the scenario and record all remaining steps as BLOCKED.
6. If a step is blocking=false and fails: record FAIL for that step and continue.
7. After a control is already proved absent in this same surface/mode/object/permissions/build context, do not repeat that missing operation. Keep the required failed check as UI_CONTROL_ABSENT and continue remaining steps.${control}`
}

// Pure: the destination path for the serialize recipe + `--from-file` argument used by
// findingsCaptureBlock. `scratchDir` (optional, Task 2/checklist 3 A8) is the unit's
// private attempt-scoped scratch dir (attemptScratchDir, unit-commit/unitContainer.mjs);
// concurrent units all writing `/tmp/finding.json` at once is a real race — whichever
// write loses is silently dropped or corrupted. Omitting `scratchDir` keeps every legacy
// call site on the pre-Task-2 `/tmp` path.
function findingFilePath(scratchDir) {
  return scratchDir ? `${scratchDir}/finding.json` : '/tmp/finding.json'
}

// Pure: how an executor captures a durable finding, including the id it must assign.
// `generation` is the attempt's generation and is what keeps this attempt's ids distinct
// from a previous attempt at the same scenario in the shared findings store.
export function findingsCaptureBlock({ scenarioId, generation, strategyTestRunDir, scratchDir }) {
  const findingPath = findingFilePath(scratchDir)
  return `## Findings (per discovery)

When you discover something durable — an obfuscated selector, a workflow trap, a useful private API, a stable ID — capture it inline via Bash. Construct the finding as a JS object and serialize it with \`JSON.stringify\` so nested quotes and selectors cannot break the payload:

\`\`\`bash
${serializeFindingRecipe({ findingPath, unitId: scenarioId, generation })}
${captureFindingCommand({ runDir: strategyTestRunDir, findingPath })}
\`\`\`

One Bash call per discovery; do not batch findings into scenario JSON. The command does not hand
an id back, so assign \`finding_id\` yourself and increment its trailing number
(\`${scenarioId}:local:${generation}:1\`, \`${scenarioId}:local:${generation}:2\`, …).
Keep generation \`${generation}\` and never reuse a number; duplicate ids are both dropped.
The \`grep\` is required; Preflight defines what \`${CAPTURE_FAILURE_MARKER}\` obliges.`
}

// Pure: the `stale` control-record protocol. Suppression is by explicit id ONLY, and
// (since #374 I3) only within the executor's OWN unit — an id naming another unit's
// finding is rejected at ingest, so the id shape below is not decoration.
export function staleCorrectionBlock({ scenarioId, generation }) {
  return `### Correcting an earlier finding of yours

If a later observation makes your earlier finding no longer true, reuse the finding payload
and capture command above, changing these fields:

  "type": "stale"
  "finding_id": "${scenarioId}:local:${generation}:<next number>"
  "supersedes_finding_id": "${scenarioId}:local:${generation}:<the earlier number you are invalidating>"

\`supersedes_finding_id\` is REQUIRED and must name the exact earlier finding_id you assigned;
never invent or describe an id. Also replace evidence/finding/snippet with the contradictory
observation. A stale record is a control record and is not written into durable knowledge.`
}

export function selectPriorProductAssertions({ assertions, fixtureFamily }) {
  if (!Array.isArray(assertions) || !fixtureFamily) return []
  return assertions.filter((row) =>
    row?.failure_kind === 'product_assertion' && row.fixture_family === fixtureFamily,
  )
}

function unitFixtureFamily(scenario = {}, opts = {}) {
  return scenario.fixture_family ?? scenario.v3?.fixture_family ?? scenario.v3?.fixture ?? opts.fixtureFamily
}

export function renderRecoveryBudgetBlock(scenario, opts = {}) {
  const fixtureFamily = unitFixtureFamily(scenario, opts)
  const prior = selectPriorProductAssertions({
    assertions: opts.priorProductAssertions,
    fixtureFamily,
  })
  if (prior.length === 0) return ''
  const priorIds = prior.map((row) => row.unit_id).filter(Boolean).join(', ')
  return `
## Recovery Budget

A \`product_assertion\` is already admitted for this fixture family (prior units: ${priorIds}).
You may perform at most **1** Pause+Resume / re-add recovery attempt (\`max_pause_resume_attempts\` 1).
After that one attempt, record the check as **fail** with the same \`product_assertion\` code and stop.
`
}
