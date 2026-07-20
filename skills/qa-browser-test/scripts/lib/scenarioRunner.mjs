// Orchestration: per-scenario execution with lesson propagation.
//
// Pure functions handle sorting, filtering, and prompt building.
// I/O handled by the caller (runStage.mjs).
//
// Multi-env (2026-04): `envInfo.envs` drives an Environment Pool block in the prompt
// plus a password-env-var manifest. Step text may contain `{role.slot.*}`
// placeholders; `buildScenarioPrompt` resolves them internally via
// `resolveStepSlots()` / `envParser.interpolateSlotRefs`, surfacing unresolved
// references inline so the scenario can be reported as blocked.

import { join } from 'node:path'
import { buildPreamble } from './strategyTestPreamble.mjs'
import { interpolateSlotRefs } from './envParser.mjs'
import { scenarioContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir, attemptResultPath, attemptScreenshotsDir, attemptDir } from './unitContainer.mjs'
import { screenshotBlock, transientErrorsBlock } from './unitPromptBlocks.mjs'
import { renderKnownGapsBlock } from './knownProductGaps.mjs'
import { renderC3ReadLoopBlock, renderC2ProbesBlock, renderPersistenceProbeBlock, renderInvariantAssertionsBlock, scenarioPersists } from './executorProbes.mjs'
import { deriveSessionName } from './sessionName.mjs'
import { buildSessionBootstrapBlock, BROWSER_UNIT_REQUIRED_ENV } from './sessionBootstrap.mjs'
import { isScenarioUnblocked, scenariosFromMatrix } from './subObjectV1.mjs'
import { ERROR_CODES } from './errorCodes.mjs'
import { canCarryForwardCheck } from './coverage-contract/checkResult.mjs'

const ROLES = ['library', 'webstation', 'bi_web']

// Pure: topological sort of scenarios by depends_on, throws on circular deps
export function sortByDependency(scenarios) {
  const graph = new Map(scenarios.map((s) => [s.id, s.depends_on || []]))
  const sorted = []
  const visited = new Set()
  const visiting = new Set()

  function visit(id) {
    if (visited.has(id)) return
    if (visiting.has(id)) {
      throw new Error(`Circular dependency detected involving ${id}`)
    }
    visiting.add(id)
    const deps = graph.get(id) || []
    for (const dep of deps) {
      if (graph.has(dep)) visit(dep)
    }
    visiting.delete(id)
    visited.add(id)
    sorted.push(id)
  }

  for (const s of scenarios) {
    visit(s.id)
  }

  const idOrder = new Map(sorted.map((id, i) => [id, i]))
  return [...scenarios].sort((a, b) => (idOrder.get(a.id) ?? 0) - (idOrder.get(b.id) ?? 0))
}

// Pure: filter to only testable scenarios (testable === true, not a reason string)
export function filterTestable(scenarios) {
  return scenarios.filter((s) => s.testable === true)
}

// Pure: resolve any slot refs inside one step's text fields. Non-mutating.
// Unknown slot references raise an EnvParseError; the caller may treat that as a
// hard error or capture it into the step text so the scenario can be marked BLOCKED.
function resolveStepSlots(step, envs) {
  if (!envs) return step
  const out = { ...step }
  const safeInterpolate = (text) => {
    try {
      return interpolateSlotRefs(text, envs)
    } catch (err) {
      // Surface the missing-slot error inline so the subagent can report it without
      // the whole pipeline crashing mid-scenario. The planner review rubric
      // (env_slot_specificity) should have caught this upstream — leaving a clear
      // marker helps triage when it did not.
      return `${text}  <!-- UNRESOLVED_SLOT_REF: ${err.message} -->`
    }
  }
  if (out.action) out.action = safeInterpolate(out.action)
  if (out.expected_result) out.expected_result = safeInterpolate(out.expected_result)
  if (out.selector_hint) out.selector_hint = safeInterpolate(out.selector_hint)
  return out
}

// Pure: format step details for the prompt
function formatSteps(steps) {
  if (!steps || steps.length === 0) return 'No predefined steps.'
  return steps
    .map((s, i) => {
      const parts = [`${i + 1}. Action: ${s.action}`]
      if (s.selector_hint) parts.push(`   Selector hint: ${s.selector_hint}`)
      if (s.expected_result) parts.push(`   Expected: ${s.expected_result}`)
      if (s.blocking !== undefined) parts.push(`   Blocking: ${s.blocking}`)
      return parts.join('\n')
    })
    .join('\n')
}

// ── Task 10 (Gap A) — v2 dispatch prompt section ────────────────────────────
// A v2 unit (parseTestProgress's v2 branch, Task 4) carries `setup_steps`/`checks`
// instead of `steps`. These two pure formatters mirror formatSteps' shape for that
// alternate schema so buildScenarioPrompt below never falls through to "No predefined
// steps." for a real v2 dispatch.

// Pure: v2 setup_steps only carry {action, done} (parseStepsBlock) — no selector_hint/
// expected_result/blocking, unlike a v1 step.
function formatSetupSteps(setupSteps) {
  if (!setupSteps || setupSteps.length === 0) return 'No setup steps.'
  return setupSteps.map((s, i) => `${i + 1}. Action: ${s.action}`).join('\n')
}

// Pure: one line per manifest-owned check_id this dispatch covers, plus its currently
// projected status (from the test_progress.md checkbox glyph at parse time — not
// necessarily its live journal status).
function formatChecksForDispatch(checks) {
  if (!checks || checks.length === 0) return 'No predefined checks.'
  return checks.map((c, i) => `${i + 1}. \`${c.check_id}\` (projected status: ${c.status})`).join('\n')
}

// Pure: the full v2 "Steps" replacement section — Setup Steps, then the Checks this
// unit owns, with the markCheckCli reporting contract SKILL.md's "Coverage Contract v2"
// section documents (`markCheckCli.mjs mark-check <runDir> <unitId>
// <check_id> --status pass|fail|blocked --evidence '<json>'`). Each check is reported
// independently by check_id — a batched dispatch is a scheduling optimization, never an
// identity merge.
//
// `--evidence` is NOT optional for a verdict: checkJournal.appendCheckEvent rejects any
// TERMINAL status (pass/fail/blocked) carrying empty evidence with EVIDENCE_REQUIRED, so
// an invocation without it never records the transition. Emitting the bare form taught
// executors a command that always fails; because they routinely pipe the output, exit
// code 3 was masked and the verdict was silently lost — the unit then aggregated to
// `partial` for a "missing check_results entry" it had actually evaluated. The emitted
// contract must therefore always carry evidence.
// Absolute, because the runDir interpolated next to it already is and the task never tells
// the executor which directory to stand in. Emitted relative to the skill dir, the command
// died with MODULE_NOT_FOUND for every executor working from the repo root — the same
// class as the missing --evidence: a taught invocation that cannot succeed, and one whose
// exit code piping hides.
const MARK_CHECK_CLI = join(import.meta.dirname, 'markCheckCli.mjs')

// `generation` must be stamped explicitly: markCheckCli defaults it to 1, and the journal's
// STALE_GENERATION guard rejects any event below the journal max — so on a redispatch an
// executor copying the template verbatim under-stamps to 1 and loses its verdict to exit 4.
function formatV2ChecksSection(scenario, outputDir, generation = 1) {
  const runDirForCommand = outputDir || '<runDir>'
  return `### Setup Steps
${formatSetupSteps(scenario.setup_steps)}

### Checks (coverage-contract v2)
**Fixture:** ${scenario.fixture || '(none)'}
**Depends on:** ${scenario.depends_on || '(none)'}
**Expected:** ${scenario.expected || '(none)'}
**Notes:** ${scenario.notes || '(none)'}

${formatChecksForDispatch(scenario.checks)}

For EACH check listed above: verify its declared (dimension, value) behavior, then report
the outcome immediately (in addition to — never instead of — the final JSON summary below)
via:

  node ${MARK_CHECK_CLI} mark-check ${runDirForCommand} ${scenario.id} <check_id> --status pass|fail|blocked --generation ${generation} --evidence '<json>'

\`--evidence\` is REQUIRED for every terminal status (pass/fail/blocked): a verdict without
proof is rejected with EVIDENCE_REQUIRED (exit 3) and the transition is NOT recorded. Pass
the observation the verdict rests on — e.g. the \`.ag-cell\` values you read, the option list
you enumerated, or the control you looked for and did not find:

  --evidence '{"observed":["$121","$115","$(6)"],"note":"rows reordered ascending by Cost"}'

Do NOT pipe this command through \`| tail\`/\`| grep\` — that masks exit code 3 and a rejected
verdict looks like a success. Run it bare and read the \`[mark-check] committed …\` line.

Never invent, renumber, or merge check_ids. If a Setup Step above is a shared
prerequisite for every check and it fails, mark it via \`--check-kind setup\` — this
blocks the remaining checks in this unit; a single check's own failure never does.`
}

// Pure: build the playwright-cli skill reference block for subagent prompts.
// Legacy single-env shape: emits a single URL + credential pair.
// Multi-env shape: lists every configured (role, slot) URL and instructs the executor
// to pick the right $QA_<ROLE>_<SLOT>_USER / $QA_<ROLE>_<SLOT>_PASS env vars.
export function buildPlaywrightSkillRef(envInfo, headless) {
  const headlessNote = headless ? '' : '\n- Pass `--no-headless` to show the browser window'

  if (!envInfo?.envs) {
    return `Use the \`playwright-cli\` skill to drive the browser via the shared session bootstrapped above.
- Environment URL: ${envInfo?.url || ''}
- Credentials: \`$QA_LIBRARY_DEFAULT_USER\` / \`$QA_LIBRARY_DEFAULT_PASS\`${headlessNote}`
  }

  const envs = envInfo.envs
  const urlLines = []
  const userLines = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    if (!roleEnv) continue
    for (const [slot, url] of Object.entries(roleEnv.urls || {})) {
      urlLines.push(`  - \`${role}.${slot}\` → ${url}`)
    }
    for (const [slot, userSlot] of Object.entries(roleEnv.users || {})) {
      const passEnv = userSlot.pass_env
      userLines.push(`  - \`${role}.${slot}\` → username=${userSlot.user}, password=\`$${passEnv}\``)
    }
  }

  return `Use the \`playwright-cli\` skill to drive the browser via the shared session bootstrapped above.

URLs (by \`role.slot\`):
${urlLines.join('\n') || '  (none)'}

Users (by \`role.slot\`):
${userLines.join('\n') || '  (none)'}
${headlessNote}

When a step names a slot (e.g. \`{library.admin.user}\`), resolve it using the tables above. Login passwords live in the matching \`$QA_<ROLE>_<SLOT>_PASS\` env var — read them via \`process.env\` or shell interpolation, never prompt the user.`
}

// Pure: build the Environment Pool context block for the executor prompt.
function formatExecutorEnvPool(envInfo) {
  if (!envInfo?.envs) return ''
  const envs = envInfo.envs
  const tableRows = []
  for (const role of ROLES) {
    const roleEnv = envs[role]
    const urlSlots = Object.keys(roleEnv?.urls || {}).sort()
    const userSlots = Object.keys(roleEnv?.users || {}).sort()
    if (urlSlots.length === 0 && userSlots.length === 0) continue
    tableRows.push(`| ${role} | ${urlSlots.join(', ') || '(none)'} | ${userSlots.join(', ') || '(none)'} |`)
  }
  if (tableRows.length === 0) return ''
  return `## Environment Pool

| Role | URL slots | User slots |
| --- | --- | --- |
${tableRows.join('\n')}
`
}

// Pure: build the subagent prompt for one scenario
export function buildScenarioPrompt(scenario, envInfo, lessonsText, headless, outputDir = '', opts = {}) {
  const { strategyTestRunDir, c3Enabled = false, persistenceProbeEnabled = false, boundInvariants = [], generation = 1 } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildScenarioPrompt: opts.strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })

  // Task 10 (Gap A): a v2 scenario (parseTestProgress's v2 branch) never sets `.steps` —
  // only `.setup_steps`/`.checks` (the v1 branch never sets `.checks`). This is the same
  // discriminator runStage.mjs's runExecution now uses for the executable filter.
  const isV2Scenario = Array.isArray(scenario.checks)

  const steps = envInfo?.envs
    ? (scenario.steps || []).map(step => resolveStepSlots(step, envInfo.envs))
    : (scenario.steps || [])

  const lessonsSection = lessonsText
    ? `\n## Lessons from Prior Scenarios\n\n${lessonsText}\n`
    : ''

  const envPool = formatExecutorEnvPool(envInfo)
  const envBlock = envInfo?.envs
    ? `${envPool}\n`
    : `## Environment
- URL: ${envInfo?.url || ''}
- User: ${envInfo?.user || ''}
- Project: ${envInfo?.project || ''}

`

  const probesSection = c3Enabled
    ? `\n${renderC3ReadLoopBlock()}\n\n${renderC2ProbesBlock()}\n`
    : ''

  const persistenceSection = (persistenceProbeEnabled && scenarioPersists(scenario))
    ? `\n${renderPersistenceProbeBlock()}\n`
    : ''

  const invariantSection = boundInvariants.length > 0
    ? `\n${renderInvariantAssertionsBlock(boundInvariants)}\n`
    : ''

  return `You are a QA browser test executor. Execute the test scenario below using the playwright-cli skill.

${preamble}

${envBlock}${buildSessionBootstrapBlock({ headless })}
## Browser environment

${buildPlaywrightSkillRef(envInfo, headless)}

## Scenario: ${scenario.id} — ${scenario.title} (${isV2Scenario ? (scenario.coverage_depth || 'unspecified') : scenario.priority})

${isV2Scenario ? formatV2ChecksSection(scenario, outputDir, generation) : `### Steps\n${formatSteps(steps)}`}
${lessonsSection}
${renderKnownGapsBlock()}
${probesSection}${persistenceSection}${invariantSection}${transientErrorsBlock()}

## Instructions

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
6. If a step is blocking=false and fails: record FAIL for that step and continue.

## Findings (per discovery)

When you discover something durable — an obfuscated selector, a workflow trap, a useful private API, a stable ID — capture it inline via Bash:

\`\`\`bash
cat > /tmp/finding.json <<'JSON'
{
  "unit_id": "${scenario.id}",
  "finding_id": "${scenario.id}:local:${generation}:1",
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
bin/strategy-test-run capture-finding "${strategyTestRunDir}" --from-file /tmp/finding.json --json
\`\`\`

One Bash call per finding. The strategy-test runner persists each one to the run dir; do NOT batch them in scenario JSON output.

Set \`finding_id\` yourself on EVERY finding, incrementing the trailing number
(\`${scenario.id}:local:${generation}:1\`, \`${scenario.id}:local:${generation}:2\`, …). The
capture command does not hand an id back, so this is the only way you can refer to one of
your own earlier findings later in the run. Keep the \`${generation}\` segment exactly as
shown — it is this attempt's generation, and it is what keeps your ids distinct from those
a previous attempt at this same scenario already wrote to the shared findings store.
Never reuse a number — two findings sharing an id become ambiguous and BOTH are dropped.

### Correcting an earlier finding of yours

If something you observe LATER contradicts a finding you captured EARLIER in this run, do
not just capture a new finding — the earlier, now-false claim would still be promoted into
durable knowledge. Capture a \`stale\` correction that names the earlier finding_id:

\`\`\`bash
cat > /tmp/finding.json <<'JSON'
{
  "unit_id": "${scenario.id}",
  "finding_id": "${scenario.id}:local:${generation}:<next number>",
  "captured_at": "<ISO 8601 timestamp>",
  "type": "stale",
  "supersedes_finding_id": "${scenario.id}:local:${generation}:<the earlier number you are invalidating>",
  "surface": "library | webstation | bi-web",
  "proposed_destination": "domain-skills/<surface>/<topic>.md",
  "evidence": "current contradictory observation",
  "finding": "why the earlier claim is no longer true",
  "snippet": "command or selector that shows the contradiction"
}
JSON
bin/strategy-test-run capture-finding "${strategyTestRunDir}" --from-file /tmp/finding.json --json
\`\`\`

Rules: \`supersedes_finding_id\` is REQUIRED and must be the exact \`finding_id\` YOU assigned
to ONE finding captured EARLIER in this run. Do not describe the earlier finding in prose
and do not invent an id — an unnamed, unknown, or later id makes the correction
review-only, and the false claim is then promoted anyway. Nothing is ever suppressed by
matching wording, so naming the id correctly is the whole mechanism.
A \`stale\` record is a control record: it is never itself written into a durable doc.

## Output

Write your results as:
1. A status for each step: PASS, FAIL, or BLOCKED.
2. An overall scenario status: PASS (all steps pass), FAIL (any non-blocking step failed), BLOCKED (a blocking step failed).
3. Screenshots saved to the screenshots directory${outputDir ? ` at \`${join(outputDir, 'screenshots', scenario.id)}/\`` : ''}.
${outputDir ? `\nIMPORTANT: First run \`mkdir -p ${outputDir}\` via Bash to ensure the output directory exists. Write all output files to \`${outputDir}/\` using absolute paths.\n` : ''}
Output a JSON summary:

Allowed values for \`errors[].code\` — choose EXACTLY ONE per error:
${ERROR_CODES.map(c => `  - \`${c}\``).join('\n')}

Put the specific human detail (widget name, operation name, exact symptom) in the \`detail\` field, NOT in \`code\`.

\`\`\`json
{
  "scenario_id": "${scenario.id}",
  "status": "pass|fail|blocked",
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
      "screenshot": "scenarios/${scenario.id}/screenshots/047-step3-fail.png",
      "captured_at": "<ISO-8601>"
    }
  ]
}
\`\`\`

${screenshotBlock()}
`
}

// Pure: build spawn manifest for one scenario.
// Plan C: when opts.laneSession is set, route this (re)dispatch to a per-lane session and
// write only to scenarios/<id>/attempts/<gen>/ (Plan-B fenced container). Default (no opts)
// keeps the canonical container + shared session — byte-identical to the serial path.
export function buildScenarioManifest(runDir, scenario, prompt, opts = {}) {
  const { laneSession, generation } = opts
  const parallel = typeof laneSession === 'string' && laneSession.length > 0
  const containerDir = scenarioContainerDir(runDir, scenario.id)
  const gen = generation ?? 1
  const outputFile = parallel
    ? attemptResultPath(runDir, 'scenario', scenario.id, gen)
    : unitResultPath(containerDir)
  const screenshotDir = parallel
    ? attemptScreenshotsDir(runDir, 'scenario', scenario.id, gen)
    : unitScreenshotsDir(containerDir)
  const usagePath = parallel
    ? join(attemptDir(runDir, 'scenario', scenario.id, gen), 'usage.json')
    : unitUsagePath(containerDir)
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: {
            label: `execute-${scenario.id}`,
            task: prompt,
            output_file: outputFile,
            output_format: 'json',
          },
          env: {
            QA_BROWSER_SCREENSHOT_DIR: screenshotDir,
            QA_BROWSER_USAGE_PATH: usagePath,
            QA_BROWSER_UNIT_ID: scenario.id,
            QA_BROWSER_PW_SESSION: parallel ? laneSession : deriveSessionName(runDir),
          },
          requires_env: BROWSER_UNIT_REQUIRED_ENV,
        },
        // The dispatch generation this request represents. #374: the orchestrator reads it
        // back as `mark-scenario-dispatched --attempt <request.generation>`, which is what
        // actually charges the retry budget. This is the SINGLE place the serial default is
        // applied — callers must not re-default it downstream or a missing value gets
        // masked twice with no single authority for the attempt number.
        generation: gen,
      },
    ],
  }
}

// Pure: which lane session should this entry dispatch on? Task 7 (coverage-contract v2,
// ADR 0024 decision 2/6): when the caller supplies `canaryWaves` (scheduler.mjs's
// batchSecondaryCanaries output — compatible secondary canaries grouped by fixture-group
// parity into <= laneCount waves), every canary in the SAME wave shares one lane session
// so they run back-to-back without redundant navigation/login. This is a SCHEDULING
// decision only — the request built for each entry below stays entirely its own (own
// scenario_id/output_file/journal), so no canary's identity is ever merged into another's.
// Absent `canaryWaves` (the default), this returns `entry.laneSession` unchanged —
// byte-identical to the pre-Task-7 behavior.
function resolveWaveLaneSession(entry, canaryWaves, laneSessions) {
  if (!canaryWaves) return entry.laneSession
  const wave = canaryWaves.find((w) => w.canaries.some((c) => c.unitId === entry.scenario.id))
  if (!wave) return entry.laneSession
  return laneSessions[wave.lane] ?? entry.laneSession
}

// Pure: build a multi-lane Stage 6 spawn manifest from an ordered list of dispatch entries.
// Each entry is { scenario, prompt, laneSession, generation }. Reuses buildScenarioManifest
// per entry (so the per-request output_file / screenshot_dir / pinned lane session stay
// byte-identical to the single-scenario fenced path), then decorates each request with the
// commit hints (scenario_id / generation / parallel / lane_session) the orchestrator needs
// to call `write-meta --parallel true --generation <gen>`. Run-level lane metadata
// (lane_count / lane_sessions) lets the orchestrator run the Stage-5.5 lane preflight.
// `opts.canaryWaves` (optional, Task 7) reassigns each entry's lane session by wave
// membership — see resolveWaveLaneSession — without changing any other request field.
export function buildScenarioBatchManifest(runDir, entries, opts = {}) {
  if (!Array.isArray(entries)) {
    throw new Error(`buildScenarioBatchManifest: entries must be an array, got ${entries === null ? 'null' : typeof entries}`)
  }
  const { laneCount, laneSessions = [], canaryWaves } = opts
  const requests = entries.map((e) => {
    const laneSession = resolveWaveLaneSession(e, canaryWaves, laneSessions)
    // Pass the caller's generation straight through — buildScenarioManifest is the single
    // defaulting site (#374), so this builder must not recompute or re-default it.
    const single = buildScenarioManifest(runDir, e.scenario, e.prompt, { laneSession, generation: e.generation })
    return {
      ...single.requests[0],
      scenario_id: e.scenario.id,
      lane_session: laneSession,
      parallel: true,
    }
  })
  return {
    parallel: true,
    lane_count: laneCount ?? laneSessions.length,
    lane_sessions: laneSessions,
    requests,
  }
}

// Pure: pick the first `limit` scenarios from an ordered list for which `isEligible` is true,
// preserving order. Used to fan Stage 6 across lanes — because a scenario only becomes
// eligible once all its dependencies have passed, no two scenarios in one batch can depend on
// each other, so the batch is always safe to run concurrently. `limit < 1` yields [].
export function selectUnblockedBatch(orderedScenarios, isEligible, limit) {
  if (!Array.isArray(orderedScenarios)) {
    throw new Error(`selectUnblockedBatch: orderedScenarios must be an array, got ${orderedScenarios === null ? 'null' : typeof orderedScenarios}`)
  }
  if (typeof isEligible !== 'function') {
    throw new Error(`selectUnblockedBatch: isEligible must be a function, got ${typeof isEligible}`)
  }
  const n = Number.isFinite(limit) ? Math.floor(limit) : 1
  if (n < 1) return []
  const out = []
  for (const s of orderedScenarios) {
    if (out.length >= n) break
    if (isEligible(s)) out.push(s)
  }
  return out
}

// Pure: build the full execution plan from scenarios
export function buildExecutionPlan(scenarios) {
  const testable = filterTestable(scenarios)
  const skipped = scenarios.filter((s) => s.testable !== true)
  const sorted = sortByDependency(testable)
  return { testable: sorted, skipped, total: scenarios.length }
}

// Pure: filter scenarios by a comma-separated list of IDs.
export function filterByIds(scenarios, idsString) {
  if (!idsString) return []
  const ids = new Set(idsString.split(',').map(s => s.trim()).filter(Boolean))
  return scenarios.filter(s => ids.has(s.id))
}

// ── Task 6 — fingerprint-gated resume + order-dependent unit replay ─────────
// (coverage-contract v2, ADR 0024 D7/D9). Pure planning only — reading the prior
// check_results and the journal, and persisting the resulting events, are the caller's
// (atomicUnitCommit.mjs) job.

// Pure: for one execution unit's manifest-owned checks, decide which are safe to carry
// forward unchanged on redispatch and which must (re)dispatch. `unit.resume_scope ===
// 'unit'` (order-dependent units — e.g. check N's setup depends on check N-1's mutated
// state) always replays every check; partial carry-forward is unsafe for those no matter
// how well any individual check's fingerprint matches. Otherwise each check is judged
// independently via canCarryForwardCheck (checkResult.mjs): a passed prior result carries
// forward only when its fixture/env-build/contract fingerprint still matches the current
// manifest; any mismatch marks it `invalidate: true` and forces a fresh dispatch.
export function planCheckResume({ unit, checks, priorCheckResults = [], manifest }) {
  const priorByCheckId = new Map((priorCheckResults || []).map((r) => [r.check_id, r]))
  const replayAll = unit?.resume_scope === 'unit'

  return (checks || []).map((check) => {
    const prior = priorByCheckId.get(check.check_id) || null
    if (replayAll) {
      return { check_id: check.check_id, action: 'dispatch', invalidate: false, reason: 'resume_scope_unit' }
    }
    if (!prior) {
      return { check_id: check.check_id, action: 'dispatch', invalidate: false, reason: 'no_prior_result' }
    }
    if (prior.status !== 'pass') {
      return { check_id: check.check_id, action: 'dispatch', invalidate: false, reason: 'not_pass' }
    }
    const currentFingerprint = {
      check_id: check.check_id,
      fixture_name: check.fixture_name ?? null,
      env_build_identity: manifest?.env_build_identity ?? null,
      contract_version: manifest?.coverage_contract_version ?? null,
    }
    if (canCarryForwardCheck(prior, currentFingerprint)) {
      return { check_id: check.check_id, action: 'carry_forward', invalidate: false, reason: 'fingerprint_match' }
    }
    return { check_id: check.check_id, action: 'dispatch', invalidate: true, reason: 'fingerprint_mismatch' }
  })
}

// Pure: the first check (in manifest/check-array order) a resume plan says to dispatch —
// "redispatch resumes at the first incomplete check". Returns null when every check
// carries forward (nothing left to do).
export function firstIncompleteCheck(resumePlan) {
  return (resumePlan || []).find((entry) => entry.action === 'dispatch') ?? null
}

// Pure: map the executor's reported per-check outcomes for one dispatch attempt into
// appendCheckEvent (checkJournal.mjs)-ready event objects. Outcomes the executor did not
// report simply produce no event — a missing check is never defaulted to any status here.
export function buildCheckEventsForAttempt({ outcomes, attempt, generation }) {
  return (outcomes || []).map((outcome) => ({
    check_id: outcome.check_id,
    status: outcome.status,
    kind: outcome.kind ?? 'value',
    attempt,
    generation,
    evidence: outcome.evidence ?? null,
  }))
}

// Pure: pick the next pending/error scenario that the chapter-gate allows to run.
// passedSet = scenario ids whose task status is 'pass'. Matrix-only; legacy execution
// continues to use buildExecutionPlan/sortByDependency.
// F7: scenariosFromMatrix(model) is computed once here (not per-candidate) to avoid O(n²).
export function selectNextUnblockedScenario(scenarios, taskScenarios, model, opts = {}) {
  const statusById = new Map((taskScenarios || []).map((s) => [s.id, s.status]))
  const passedSet = new Set((taskScenarios || []).filter((s) => s.status === 'pass').map((s) => s.id))
  // Precompute the full scenario list once so isScenarioUnblocked doesn't rebuild it per candidate.
  const allScenarios = scenariosFromMatrix(model)
  for (const scenario of scenarios) {
    const status = statusById.get(scenario.id) || 'pending'
    if (status !== 'pending' && status !== 'error') continue
    if (isScenarioUnblocked(scenario, passedSet, model, allScenarios, opts)) return scenario
  }
  return null
}
