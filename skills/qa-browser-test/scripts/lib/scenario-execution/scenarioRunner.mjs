import { checkpointPresentationSha256 } from '../test-plan/checkpointPresentation.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
// Orchestration: per-scenario execution with lesson propagation.
//
// Pure functions handle sorting, filtering, and prompt building.
// I/O handled by the callers (executionStage.mjs, v3ExecutionDispatch.mjs) — one exception:
// `loadExecBriefing()` (Task 2, checklist 3, A8) reads the exec_briefing.md template so the
// caller can thread its text through `buildScenarioPrompt`'s `opts.briefingText`, which
// itself stays pure and does no file I/O.
//
// Multi-env (2026-04): `envInfo.envs` drives an Environment Pool block in the prompt
// plus a password-env-var manifest. Step text may contain `{role.slot.*}`
// placeholders; `buildScenarioPrompt` resolves them internally via
// `resolveStepSlots()` / `envParser.interpolateSlotRefs`, surfacing unresolved
// references inline so the scenario can be reported as blocked.

import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { interpolateSlotRefs } from '../environment/envParser.mjs'
import { scenarioContainerDir, unitResultPath, unitUsagePath, attemptResultPath, attemptDir, attemptScratchDir } from '../unit-commit/unitContainer.mjs'
import { transientErrorsBlock, executionInstructionsBlock, findingsCaptureBlock, staleCorrectionBlock, execBriefingBlock, provenAbsenceCitationBlock, renderRecoveryBudgetBlock } from './unitPromptBlocks.mjs'
import { executionIssuesBlock } from '../execution-findings/prompt.mjs'
import { executionResumeBlock } from '../execution-findings/resumePrompt.mjs'
import { outputAndScreenshotBlocks } from './screenshotLocation.mjs'
import { renderKnownGapsBlock } from './knownProductGaps.mjs'
import { classifyExpectedAbsent, renderExpectedAbsentBlock } from './expectedAbsent.mjs'
import { renderBehavioralOutputBlock, renderC3ReadLoopBlock, renderC2ProbesBlock, renderInvariantAssertionsBlock } from './executorProbes.mjs'
import { deriveSessionName, unitSessionName, assertPromptSessionMatches } from '../browser-session/sessionName.mjs'
import { buildSessionBootstrapBlock, BROWSER_UNIT_REQUIRED_ENV } from '../browser-session/sessionBootstrap.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { isScenarioUnblocked, scenariosFromMatrix } from '../test-plan/subObjectV1.mjs'
import { canCarryForwardCheck } from '../coverage-contract/checkResult.mjs'
import { buildPlaywrightSkillRef, renderEnvBlock } from './browserEnvBlocks.mjs'
import { resolveCredentialsEnvFile } from '../browser-session/credentialsSource.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { stampDispatchAttempt } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { librarySubscriptionNavigationBlock } from './librarySubscriptionNavigation.mjs'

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
  const checklist = checks.map((c, i) => `${i + 1}. ${c.description ?? `\`${c.check_id}\``} (projected status: ${c.credit_status ?? c.status})`).join('\n')
  const binding = checks.some((c) => c.description) ? `\n\nStructured mark-check binding (IDs are tool coordinates):\n${JSON.stringify(checks.map((c) => ({ check_id: c.check_id, status: c.credit_status ?? c.status, description: c.description })))}` : ''
  return checklist + binding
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

// Pure: the opt-in executor probe sections, concatenated in their fixed order. Each is
// empty unless its OWN flag asks for it. The persistence probe that sat between them is
// retired — see ../browser-session/lanePreflight.mjs.
//
// C3 capability and each C2 applicability predicate answer separate questions — see
// derivePhase2PromptOpts (phase2Wiring.mjs). A run-level C2 opt-in only permits selection;
// it never makes an inapplicable probe appear.
function renderProbeSections({ scenarioId, c3Enabled, c2Probes, boundInvariants }) {
  const c3 = c3Enabled ? `\n${renderC3ReadLoopBlock()}\n` : ''
  const c2Block = renderC2ProbesBlock(c2Probes)
  const c2 = c2Block ? `\n${c2Block}\n` : ''
  const probes = `${c3}${c2}`
  const invariants = boundInvariants.length > 0
    ? `\n${renderInvariantAssertionsBlock(boundInvariants)}\n` : ''
  const output = renderBehavioralOutputBlock({ scenarioId, c2Probes, boundInvariants })
  const behavioral = output ? `\n${output}\n` : ''
  return `${probes}${invariants}${behavioral}`
}

// Pure: the scenario heading plus its body. Task 10 (Gap A): a v2 scenario
// (parseTestProgress's v2 branch) never sets `.steps` — only `.setup_steps`/`.checks`
// (the v1 branch never sets `.checks`) — the same discriminator executionStage.mjs's
// runExecution uses for the executable filter.
function renderScenarioSection(scenario, envInfo, outputDir, generation) {
  const isV2 = Array.isArray(scenario.checks)
  const depth = isV2 ? (scenario.coverage_depth || 'unspecified') : scenario.priority
  const steps = envInfo?.envs
    ? (scenario.steps || []).map((step) => resolveStepSlots(step, envInfo.envs))
    : (scenario.steps || [])
  const body = isV2
    ? formatV2ChecksSection(scenario, outputDir, generation)
    : `### Steps\n${formatSteps(steps)}`
  return `## Scenario: ${scenario.id} — ${scenario.title} (${depth})

${body}`
}

export function appendScenarioSpecificBlocks(prompt, scenario) {
  return `${prompt}${librarySubscriptionNavigationBlock(scenario)}`
}

// Task 2 (checklist 3, A8) — the exec_briefing.md template lives at
// skills/qa-browser-test/templates/exec_briefing.md, derived from this module's own
// location so it is always absolute and independent of the agent's CWD (same precedent as
// run-reporting/reproReportBuilder.mjs's templatePath).
const EXEC_BRIEFING_TEMPLATE_PATH = join(import.meta.dirname, '..', '..', '..', 'templates', 'exec_briefing.md')

// I/O: reads the exec_briefing.md template verbatim (no caching — one run, one read).
// This is the one sanctioned I/O edge Task 2 adds to this otherwise-pure module:
// buildScenarioPrompt itself must stay pure, so it accepts the already-loaded template
// text via opts.briefingText rather than reading the file itself. The caller (C3.3's
// execution-stage wiring) calls this once per run and threads the result through opts.
export function loadExecBriefing() {
  return readFileSync(EXEC_BRIEFING_TEMPLATE_PATH, 'utf8')
}

// Pure: build the subagent prompt for one scenario.
//
// #374 I7: the body was 173 lines against the plan's <=50-line bar. The four static /
// near-static sections (execution protocol, findings capture, stale-correction protocol,
// output contract) moved to unitPromptBlocks.mjs alongside transientErrorsBlock and
// screenshotBlock, which is where prompt blocks already belonged; the env / probe /
// scenario-body assembly moved to the three helpers above. The rendered text is
// byte-identical — this function is now assembly, not authorship.
//
// `opts.sessionName` is the playwright-cli session the bootstrap block renders as a LITERAL,
// because a dispatched subagent inherits no env (see sessionBootstrap.mjs). Absent, it is the run
// dir's BASE session — byte-equal to a SERIAL request's manifest env. A lane-parallel caller must
// pass its lane: the base name binds every lane to the session SKILL.md closes before fan-out, so
// buildScenarioBatchManifest refuses an entry whose `promptSession` is not its dispatch lane.
// `credentials` is the ONE I/O this build does itself, and it is deliberate. `opts.credentials`
// injects a fixed `{path, defines}` (every snapshot test must, or it would pin a machine-specific
// path); the fallback resolves it here rather than requiring the opt, because a call site that
// forgot to pass it would render a prompt with NO credentials section — the silent-promise
// failure that block exists to end. See credentialsSource.mjs.
export function buildScenarioPrompt(scenario, envInfo, lessonsText, headless, outputDir = '', opts = {}) {
  const { strategyTestRunDir, c3Enabled = false, c2Probes = {}, boundInvariants = [], scratchDir, briefingText } = opts
  // M2: `?? 1`, matching buildScenarioManifest exactly. A destructuring default fires only
  // on `undefined`, so at `generation: null` this taught ids like `<id>:local:null:1` while
  // the manifest it was dispatched with said `1` — the prompt and the container disagreeing
  // about which attempt the executor is in.
  const generation = opts.generation ?? 1
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildScenarioPrompt: opts.strategyTestRunDir is required')
  }
  const sessionName = opts.sessionName ?? (outputDir ? deriveSessionName(outputDir) : undefined)
  const sessionOwnerDir = opts.sessionOwnerDir ?? SESSION_OWNER_DIR
  const credentials = opts.credentials ?? resolveCredentialsEnvFile({ names: BROWSER_UNIT_REQUIRED_ENV })
  const findingsArgs = { scenarioId: scenario.id, generation, strategyTestRunDir, scratchDir }

  // Task 2 (checklist 3, A8): only splice the briefing when the caller supplies BOTH the
  // scratch dir and the loaded template text — partial opts (e.g. scratchDir alone, before
  // C3.3 wires briefingText through) fall back to the pre-Task-2 prompt untouched, so this
  // stays additive-safe for every legacy call site. Placed right here — immediately after
  // the Browser environment block and before the scenario's own Steps section — so the
  // executor reads the filesystem-discipline rules before it starts acting, not buried
  // after the scenario body where it would be easy to skim past.
  const execBriefingSection = (scratchDir && briefingText)
    ? `\n${execBriefingBlock(briefingText, scratchDir)}\n`
    : ''

  return `You are a QA browser test executor. Execute the test scenario below using the playwright-cli skill.

${buildPreamble({ runDir: strategyTestRunDir })}

${renderEnvBlock(envInfo)}${buildSessionBootstrapBlock({ headless, sessionName, sessionOwnerDir, configPath: join(outputDir, 'context', 'playwright.config.json') })}
## Browser environment

${buildPlaywrightSkillRef(envInfo, headless, credentials)}
${execBriefingSection}
${appendScenarioSpecificBlocks(renderScenarioSection(scenario, envInfo, outputDir, generation), scenario)}${provenAbsenceCitationBlock(opts.provenAbsenceProjection)}${renderRecoveryBudgetBlock(scenario, opts)}${renderExpectedAbsentBlock(classifyExpectedAbsent(scenario))}
${renderKnownGapsBlock(scenario)}
${renderProbeSections({ scenarioId: scenario.id, c3Enabled, c2Probes, boundInvariants })}${transientErrorsBlock()}

${executionInstructionsBlock(opts.executionControl)}

${executionResumeBlock({ handoff: opts.executionHandoff, unitId: scenario.id })}${executionIssuesBlock({ runDir: outputDir, scenario, generation, scratchDir, mode: opts.executionMode })}${findingsCaptureBlock(findingsArgs)}

${staleCorrectionBlock(findingsArgs)}

${outputAndScreenshotBlocks({ scenarioId: scenario.id, outputDir, sessionOwnerDir, c3Enabled })}`
}
// Pure: build spawn manifest for one scenario.
// A lane session controls browser concurrency; `attemptScoped` controls output ownership.
// Either option fences result/usage under attempts/<gen>, while only laneSession changes the
// base playwright session. Callers with neither option retain the legacy canonical layout.
//
// SCREENSHOTS ARE NOT FENCED, and that is the fix rather than an oversight. The parallel
// branch used to pin QA_BROWSER_SCREENSHOT_DIR to attempts/<gen>/screenshots while the
// prompt rendered the CANONICAL scenarios/<id>/screenshots as a literal — two channels to
// one unit naming two directories. Measured across the repo, the attempt directory was a
// dead end: `buildExecutionRequests` mkdirs only attempts/<gen>/scratch, `promoteFencedAttempt`
// copies only result.json to canonical, `auditScreenshots` sweeps into canonical in its
// parallel branch too, and `unitRelativePaths` — the citation prefix — is generation-blind.
// So a unit that OBEYED the env would have written into a directory nothing creates, sweeps,
// promotes or cites, and every screenshot would have vanished at commit with no error.
// Under `claude` the env reaches no subagent at all; under `copilot` the agent's own system
// prompt (.github/agents/qa-scenario-executor.agent.md) tells it to use the prompt's literal
// and NOT to expect this variable — so the value was most likely already inert, but it was a
// promise the dispatch path could not keep either way. The env now names what the prompt
// names. Fencing still covers result.json (a zombie write there is a wrong VERDICT), usage
// and scratch; a screenshot is evidence, and redispatch runs closeAndVerifyGone first, so
// the zombie has no browser left to capture with.
export function buildScenarioManifest(runDir, scenario, prompt, opts = {}) {
  const { laneSession, generation, attemptScoped = false } = opts
  const parallel = typeof laneSession === 'string' && laneSession.length > 0
  const fenced = parallel || attemptScoped === true
  const containerDir = scenarioContainerDir(runDir, scenario.id)
  const gen = generation ?? 1
  const outputFile = fenced
    ? attemptResultPath(runDir, 'scenario', scenario.id, gen)
    : unitResultPath(containerDir)
  const usagePath = fenced
    ? join(attemptDir(runDir, 'scenario', scenario.id, gen), 'usage.json')
    : unitUsagePath(containerDir)
  // Task 3 (checklist 3, A8): the attempt scratch dir is unit-generic (attemptScratchDir
  // keys purely on kind/unitId/generation) and applies identically whether this request is
  // serial or lane-parallel — a serial dispatch still lands under a real generation (the
  // `?? 1` default above), so it gets its own scratch container too, not just a shared one.
  // It is published ONLY as QA_BROWSER_SCRATCH_DIR. TMPDIR is deliberately NOT overridden
  // (BCIN-8194): playwright-cli derives its socket from $TMPDIR, ~209 bytes under a
  // run-scoped scratch path against the 104-byte `sun_path` cap — so every unit's session
  // open failed silently, whatever the session name. See scenarioRunnerTmpdirSocketCap.test.mjs.
  const scratchDir = attemptScratchDir(runDir, 'scenario', scenario.id, gen)
  const request = {
        ...buildDispatchRequest({
          agentName: 'qa-scenario-executor',
          args: {
            label: `execute-${scenario.id}`,
            task: prompt,
            output_file: outputFile,
            output_format: 'json',
          },
          env: {
            QA_BROWSER_SCREENSHOT_DIR: screenshotHopPaths({ sessionOwnerDir: opts.sessionOwnerDir ?? SESSION_OWNER_DIR, runDir, kind: 'scenario', unitId: scenario.id }).writeDir,
            QA_BROWSER_USAGE_PATH: usagePath,
            QA_BROWSER_UNIT_ID: scenario.id,
            QA_BROWSER_PW_SESSION: unitSessionName(runDir, laneSession),
            QA_BROWSER_SCRATCH_DIR: scratchDir,
          },
          requires_env: BROWSER_UNIT_REQUIRED_ENV,
        }),
        // The dispatch generation this request represents. #374: the orchestrator reads it
        // back as `mark-scenario-dispatched --attempt <request.generation>`, which is what
        // actually charges the retry budget.
        //
        // M2: this used to claim it was the SINGLE place the serial default is applied.
        // That was false — buildScenarioPrompt defaults too, because the prompt has to
        // teach the executor the generation segment of its own finding_ids. Two sites are
        // unavoidable; what matters is that they agree, so BOTH use `?? 1` and a test
        // (scenarioRunnerGenerationDefault.test.mjs) pins them together. The earlier
        // destructuring default in the prompt fired only on `undefined`, so at `null` the
        // prompt taught `<id>:local:null:1` while this said 1.
        generation: gen,
        ...(scenario.checkpoint_presentation_sha256 ? { checkpoint_presentation_sha256: scenario.checkpoint_presentation_sha256, checkpoint_snapshot_sha256: scenario.checkpoint_snapshot_sha256 } : {}),
        ...(attemptScoped ? { parallel: false } : {}),
  }
  return { requests: [stampDispatchAttempt(request, {
    kind: 'scenario', unitId: scenario.id, generation: gen, runDir,
  })] }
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
    // A prompt names its session as a LITERAL, so an entry built before its lane was known —
    // or moved off it by resolveWaveLaneSession above — would teach the executor the wrong
    // session while this request's env named the right one. Refuse rather than dispatch.
    assertPromptSessionMatches(e.scenario.id, e.promptSession, laneSession)
    // Pass the caller's generation straight through — buildScenarioManifest is the single
    // defaulting site (#374), so this builder must not recompute or re-default it.
    const single = buildScenarioManifest(runDir, e.scenario, e.prompt, {
      laneSession, generation: e.generation, sessionOwnerDir: e.sessionOwnerDir ?? opts.sessionOwnerDir,
    })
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
export function planCheckResume({ unit, checks, priorCheckResults = [], manifest, checkpointPresentation = null }) {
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
    const entry = checkpointPresentation?.entries.find((e) => e.unit_id === check.unit_id && e.check_id === check.check_id)
    const currentFingerprint = {
      checkpoint_presentation_sha256: checkpointPresentation ? checkpointPresentationSha256(checkpointPresentation) : null,
      checkpoint_description_sha256: entry ? sha256Bytes(entry.text) : null,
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
  const statusById = new Map((taskScenarios || []).map((s) => [s.id, s.credit_status ?? s.status]))
  const passedSet = new Set((taskScenarios || []).filter((s) => (s.credit_status ?? s.status) === 'pass').map((s) => s.id))
  // Precompute the full scenario list once so isScenarioUnblocked doesn't rebuild it per candidate.
  const allScenarios = scenariosFromMatrix(model)
  for (const scenario of scenarios) {
    const status = statusById.get(scenario.id) || 'pending'
    if (status !== 'pending' && status !== 'error') continue
    if (isScenarioUnblocked(scenario, passedSet, model, allScenarios, opts)) return scenario
  }
  return null
}
