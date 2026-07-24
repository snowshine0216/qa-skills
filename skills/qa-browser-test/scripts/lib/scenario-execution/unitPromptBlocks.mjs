// Pure: splice the loaded exec_briefing.md template's `{{SCRATCH_DIR}}` placeholder with
// the literal per-attempt scratch dir path (Task 2, checklist 3, A8). The caller —
// buildScenarioPrompt via loadExecBriefing() — owns reading the template file; this
// function is substitution only, so it stays pure/I/O-free like every other block builder
// in this module.
export function execBriefingBlock(briefingText, scratchDir) {
  return briefingText.split('{{SCRATCH_DIR}}').join(scratchDir)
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

If the error persists after one retry, record it as a real finding (not a transient) and continue.

> See \`skills/strategy-test/interaction-skills/waits.md\` (§ "Library dashboard editor — pacing, navigation, and transient alerts") and \`skills/strategy-test/domain-skills/library/selector-catalog.md\` (§ "Transient server errors during Copy/Duplicate") for the full recipe.`
}

export function screenshotBlock() {
  return `## Screenshot Location

All screenshots MUST be written under \`$QA_BROWSER_SCREENSHOT_DIR\`. Before taking any screenshot, \`cd\` into that directory so relative filenames don't escape to the repo root:

\`\`\`bash
cd "$QA_BROWSER_SCREENSHOT_DIR"
\`\`\`

Then pass a 3-digit prefix and kebab-case slug as the filename:

\`\`\`
$QA_BROWSER_SCREENSHOT_DIR/001-login.png
$QA_BROWSER_SCREENSHOT_DIR/002-add-data.png
\`\`\`

Pass the full absolute path to every \`playwright-cli screenshot --filename=...\` call. Strays at the run-dir root will be swept into your unit's screenshots folder by the orchestrator's audit, but do NOT rely on the audit — write to \`$QA_BROWSER_SCREENSHOT_DIR\` directly.`
}

// Pure: the per-step execution protocol. Static text — lifted verbatim out of
// buildScenarioPrompt (#374 I7), which was 173 lines against the plan's <=50 bar.
export function executionInstructionsBlock() {
  return `## Instructions

For each step:
1. Execute the browser action using the playwright-cli skill.
2. Verify the expected result (snapshot, text check, screenshot).
3. If step succeeds: record PASS, move to next step.
4. If step fails:
   a. Take a screenshot of the current state.
   b. Try up to 2 recovery attempts (different selectors, wait longer, etc.).
   c. If recovered: record PASS and capture a finding (see below) describing the recovery.
   d. If not recovered: record FAIL or BLOCKED.
5. If a step is marked blocking=true and fails: stop the scenario and record all remaining steps as BLOCKED.
6. If a step is blocking=false and fails: record FAIL for that step and continue.`
}

// Pure: the destination path for the `cat > ... <<'JSON'` heredoc + `--from-file` argument
// shared by findingsCaptureBlock and staleCorrectionBlock. `scratchDir` (optional, Task 2/
// checklist 3 A8) is the unit's private attempt-scoped scratch dir (attemptScratchDir,
// unit-commit/unitContainer.mjs); concurrent units all writing `/tmp/finding.json` at once
// is a real race — whichever write loses is silently dropped or corrupted. Omitting
// `scratchDir` keeps every legacy call site byte-identical to the pre-Task-2 `/tmp` path.
function findingFilePath(scratchDir) {
  return scratchDir ? `${scratchDir}/finding.json` : '/tmp/finding.json'
}

// Pure: how an executor captures a durable finding, including the id it must assign.
// `generation` is the attempt's generation and is what keeps this attempt's ids distinct
// from a previous attempt at the same scenario in the shared findings store.
export function findingsCaptureBlock({ scenarioId, generation, strategyTestRunDir, scratchDir }) {
  const findingPath = findingFilePath(scratchDir)
  return `## Findings (per discovery)

When you discover something durable — an obfuscated selector, a workflow trap, a useful private API, a stable ID — capture it inline via Bash:

\`\`\`bash
cat > ${findingPath} <<'JSON'
{
  "unit_id": "${scenarioId}",
  "finding_id": "${scenarioId}:local:${generation}:1",
  "captured_at": "<ISO 8601 timestamp>",
  "type": "selector | workflow | api | trap",
  "surface": "library | webstation | bi-web",
  "proposed_destination": "domain-skills/<surface>/<topic>.md",
  "evidence": "what you saw / how you verified",
  "finding": "one-line summary",
  "snippet": "exact selector or code that worked",
  "why": "why this matters for future runs"
}
JSON
bin/strategy-test-run capture-finding "${strategyTestRunDir}" --from-file ${findingPath} --json
\`\`\`

One Bash call per finding. The strategy-test runner persists each one to the run dir; do NOT batch them in scenario JSON output.

Set \`finding_id\` yourself on EVERY finding, incrementing the trailing number
(\`${scenarioId}:local:${generation}:1\`, \`${scenarioId}:local:${generation}:2\`, …). The
capture command does not hand an id back, so this is the only way you can refer to one of
your own earlier findings later in the run. Keep the \`${generation}\` segment exactly as
shown — it is this attempt's generation, and it is what keeps your ids distinct from those
a previous attempt at this same scenario already wrote to the shared findings store.
Never reuse a number — two findings sharing an id become ambiguous and BOTH are dropped.`
}

// Pure: the `stale` control-record protocol. Suppression is by explicit id ONLY, and
// (since #374 I3) only within the executor's OWN unit — an id naming another unit's
// finding is rejected at ingest, so the id shape below is not decoration.
export function staleCorrectionBlock({ scenarioId, generation, strategyTestRunDir, scratchDir }) {
  const findingPath = findingFilePath(scratchDir)
  return `### Correcting an earlier finding of yours

If something you observe LATER contradicts a finding you captured EARLIER in this run, do
not just capture a new finding — the earlier, now-false claim would still be promoted into
durable knowledge. Capture a \`stale\` correction that names the earlier finding_id:

\`\`\`bash
cat > ${findingPath} <<'JSON'
{
  "unit_id": "${scenarioId}",
  "finding_id": "${scenarioId}:local:${generation}:<next number>",
  "captured_at": "<ISO 8601 timestamp>",
  "type": "stale",
  "supersedes_finding_id": "${scenarioId}:local:${generation}:<the earlier number you are invalidating>",
  "surface": "library | webstation | bi-web",
  "proposed_destination": "domain-skills/<surface>/<topic>.md",
  "evidence": "current contradictory observation",
  "finding": "why the earlier claim is no longer true",
  "snippet": "command or selector that shows the contradiction"
}
JSON
bin/strategy-test-run capture-finding "${strategyTestRunDir}" --from-file ${findingPath} --json
\`\`\`

Rules: \`supersedes_finding_id\` is REQUIRED and must be the exact \`finding_id\` YOU assigned
to ONE finding captured EARLIER in this run. Do not describe the earlier finding in prose
and do not invent an id — an unnamed, unknown, or later id makes the correction
review-only, and the false claim is then promoted anyway. Nothing is ever suppressed by
matching wording, so naming the id correctly is the whole mechanism.
A \`stale\` record is a control record: it is never itself written into a durable doc.`
}

// Pure: the result-reporting contract (statuses, screenshot location, JSON summary shape).
export function scenarioOutputBlock({ scenarioId, outputDir, errorCodes, screenshotDirNote }) {
  return `## Output

Write your results as:
1. A status for each step: PASS, FAIL, or BLOCKED.
2. An overall scenario status: PASS (all steps pass), FAIL (any non-blocking step failed), BLOCKED (a blocking step failed).
3. Screenshots saved to the screenshots directory${screenshotDirNote}.
${outputDir ? `\nIMPORTANT: First run \`mkdir -p ${outputDir}\` via Bash to ensure the output directory exists. Write all output files to \`${outputDir}/\` using absolute paths.\n` : ''}
Output a JSON summary:

Allowed values for \`errors[].code\` — choose EXACTLY ONE per error:
${errorCodes.map(c => `  - \`${c}\``).join('\n')}

Put the specific human detail (widget name, operation name, exact symptom) in the \`detail\` field, NOT in \`code\`.
For every FAIL or BLOCKED result, \`failure_kind\` is REQUIRED so the scheduler can
propagate the failure correctly. Use \`auth\`, \`environment\`, or \`build_health\` for run-wide
infrastructure blocks; \`fixture\` or \`reset\` for scoped setup failures; and
\`product_assertion\` for a product behavior that blocks the campaign. PASS uses \`null\`.

\`\`\`json
{
  "scenario_id": "${scenarioId}",
  "status": "pass|fail|blocked",
  "failure_kind": "product_assertion|fixture|reset|auth|environment|build_health|null",
  "steps_total": <number>,
  "steps_pass": <number>,
  "knowledge_required": "what you needed to know",
  "observations": ["observation 1"],
  "errors": [
    {
      "component": "step-3",
      "code": "OPERATION_ABSENT",
      "detail": "Move To menu absent on grouped visualization",
      "message": "The Move To option was not present in the right-click context menu when a grouped viz was selected.",
      "screenshot": "scenarios/${scenarioId}/screenshots/047-step3-fail.png",
      "captured_at": "<ISO-8601>"
    }
  ]
}
\`\`\``
}
