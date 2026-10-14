// Task 6 — fingerprint-gated resume + order-dependent unit replay (coverage-contract v2).
// Pure planning only: scenarioRunner.mjs stays I/O-free (the caller/atomicUnitCommit.mjs
// owns reading/writing the journal and result.json).
//
// Task 2 (checklist 3, A8) below adds buildScenarioPrompt's exec-briefing splice and the
// loadExecBriefing() I/O loader — buildScenarioPrompt itself stays pure (it accepts the
// already-loaded template text via opts.briefingText); loadExecBriefing is the one
// sanctioned I/O edge in this module, for the caller (C3.3's execution stage) to invoke.
import { describe, it, expect } from 'vitest'
import {
  planCheckResume,
  firstIncompleteCheck,
  buildCheckEventsForAttempt,
  buildScenarioPrompt,
  buildScenarioManifest,
  buildScenarioBatchManifest,
  loadExecBriefing,
} from '../lib/scenario-execution/scenarioRunner.mjs'
import { attemptScratchDir } from '../lib/unit-commit/unitContainer.mjs'

const MANIFEST = {
  coverage_contract_version: 2,
  env_build_identity: { env: 'test-env', build: '11.6.0700' },
}

const UNIT = { id: 'scenario-01--Library-Report--authoring', coverage_depth: 'master' }

const CHECKS = [
  { check_id: 'check-date', unit_id: UNIT.id, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
  { check_id: 'check-string', unit_id: UNIT.id, dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
  { check_id: 'check-char', unit_id: UNIT.id, dimension: 'metric-data-type', value: 'Char', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
]

function priorResult(checkId, overrides = {}) {
  return {
    check_id: checkId,
    status: 'pass',
    fixture_name: 'QA-MetricType-Report',
    env_build_identity: { env: 'test-env', build: '11.6.0700' },
    contract_version: 2,
    ...overrides,
  }
}

describe('planCheckResume — redispatch resumes at the first incomplete check', () => {
  it('a fully-fresh unit (no prior results) dispatches every check', () => {
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults: [], manifest: MANIFEST })
    expect(plan.every((p) => p.action === 'dispatch')).toBe(true)
    expect(firstIncompleteCheck(plan).check_id).toBe('check-date')
  })

  it('resumes at the first check with no prior pass, skipping ones already dispatched-and-passed', () => {
    const priorCheckResults = [priorResult('check-date')]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.find((p) => p.check_id === 'check-date').action).toBe('carry_forward')
    expect(firstIncompleteCheck(plan).check_id).toBe('check-string')
  })
})

describe('planCheckResume — fingerprint-gated carry-forward', () => {
  it('a passed check carries forward when fixture/env-build/contract fingerprints all match', () => {
    const priorCheckResults = [priorResult('check-date')]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    const entry = plan.find((p) => p.check_id === 'check-date')
    expect(entry.action).toBe('carry_forward')
    expect(entry.invalidate).toBe(false)
  })

  it('a non-pass prior result (fail/blocked/pending) is never carried forward — always re-dispatched', () => {
    const priorCheckResults = [priorResult('check-date', { status: 'fail' })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    const entry = plan.find((p) => p.check_id === 'check-date')
    expect(entry.action).toBe('dispatch')
  })

  it('a fixture fingerprint change invalidates a prior pass and forces re-dispatch', () => {
    const priorCheckResults = [priorResult('check-date', { fixture_name: 'SomeOtherFixture' })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    const entry = plan.find((p) => p.check_id === 'check-date')
    expect(entry.action).toBe('dispatch')
    expect(entry.invalidate).toBe(true)
  })

  it('an env/build fingerprint change (fresh build) invalidates a prior pass', () => {
    const priorCheckResults = [priorResult('check-date', { env_build_identity: { env: 'test-env', build: '11.6.0800' } })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.find((p) => p.check_id === 'check-date').invalidate).toBe(true)
  })

  it('a contract-version change invalidates a prior pass', () => {
    const priorCheckResults = [priorResult('check-date', { contract_version: 1 })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.find((p) => p.check_id === 'check-date').invalidate).toBe(true)
  })
})

describe('planCheckResume — order-dependent unit replay (resume_scope: unit)', () => {
  it('replays every check, ignoring otherwise-carryable passed fingerprints', () => {
    const orderedUnit = { ...UNIT, resume_scope: 'unit' }
    const priorCheckResults = [priorResult('check-date'), priorResult('check-string')]
    const plan = planCheckResume({ unit: orderedUnit, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.every((p) => p.action === 'dispatch')).toBe(true)
    expect(firstIncompleteCheck(plan).check_id).toBe('check-date')
  })

  it('an order-independent unit with the same prior results does NOT replay the passed ones', () => {
    const priorCheckResults = [priorResult('check-date'), priorResult('check-string')]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.filter((p) => p.action === 'carry_forward')).toHaveLength(2)
  })
})

describe('buildCheckEventsForAttempt — pure transform to journal-append-ready events', () => {
  it('maps executor-reported outcomes to appendCheckEvent-shaped events for this attempt', () => {
    const events = buildCheckEventsForAttempt({
      outcomes: [
        { check_id: 'check-date', status: 'pass', evidence: { screenshots: ['a.png'] } },
        { check_id: 'unit-setup', status: 'fail', kind: 'setup', evidence: { console: ['boom'] } },
      ],
      attempt: 2,
      generation: 1,
    })
    expect(events).toEqual([
      { check_id: 'check-date', status: 'pass', kind: 'value', attempt: 2, generation: 1, evidence: { screenshots: ['a.png'] } },
      { check_id: 'unit-setup', status: 'fail', kind: 'setup', attempt: 2, generation: 1, evidence: { console: ['boom'] } },
    ])
  })

  it('returns an empty array for no outcomes', () => {
    expect(buildCheckEventsForAttempt({ outcomes: [], attempt: 1, generation: 1 })).toEqual([])
    expect(buildCheckEventsForAttempt({ attempt: 1, generation: 1 })).toEqual([])
  })
})

// ── Task 2 (checklist 3, A8) — exec-briefing template injected through buildScenarioPrompt.
// The shared `/tmp/finding.json` write is a real collision once units dispatch concurrently
// (Task 3 wires the manifest env + mkdir; this task only threads the opts + splice through).
describe('loadExecBriefing — reads the real templates/exec_briefing.md (Task 2, A8)', () => {
  it('reads the template file off disk and contains the {{SCRATCH_DIR}} placeholder', () => {
    const text = loadExecBriefing()
    expect(text).toContain('{{SCRATCH_DIR}}')
    expect(text).toContain('Execution Briefing')
    expect(text).toMatch(/never write to shared.*\/tmp/i)
  })
})

describe('buildScenarioPrompt — exec-briefing splice (Task 2, A8)', () => {
  const SCENARIO = {
    id: 'scenario-01',
    title: 'Login test',
    priority: 'P1',
    testable: true,
    depends_on: [],
    steps: [{ action: 'goto login', selector_hint: '#login', expected_result: 'Page loads', blocking: true }],
  }
  const ENV_INFO = { url: 'https://test.example.com/Library/', user: 'testuser', project: 'BCIN-2681' }
  const OPTS_BASE = { strategyTestRunDir: '/runs/strategy/default', sessionName: 'qa-default' }
  const SCRATCH_DIR = '/runs/strategy/default/scenarios/scenario-01/attempts/1/scratch'
  const BRIEFING_TEMPLATE = loadExecBriefing()

  function promptWithBriefing() {
    return buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', {
      ...OPTS_BASE,
      scratchDir: SCRATCH_DIR,
      briefingText: BRIEFING_TEMPLATE,
    })
  }

  it('splices the briefing in, with every {{SCRATCH_DIR}} placeholder replaced by the literal path', () => {
    const prompt = promptWithBriefing()
    expect(prompt).toContain('## Execution Briefing — Filesystem Discipline')
    expect(prompt).toContain(SCRATCH_DIR)
    expect(prompt).not.toContain('{{SCRATCH_DIR}}')
  })

  it('includes an explicit line requiring every helper script / intermediate file inside the scratch dir', () => {
    const prompt = promptWithBriefing()
    expect(prompt).toMatch(/helper script.*intermediate file/i)
  })

  it('never writes /tmp/finding.json anywhere in the prompt once a scratchDir is supplied', () => {
    const prompt = promptWithBriefing()
    expect(prompt).not.toContain('/tmp/finding.json')
    expect(prompt).toContain(`${SCRATCH_DIR}/finding.json`)
  })

  it('places the briefing early — right after the Browser environment block, before the Steps section', () => {
    const prompt = promptWithBriefing()
    const briefingIdx = prompt.indexOf('## Execution Briefing')
    const browserEnvIdx = prompt.indexOf('## Browser environment')
    const stepsIdx = prompt.indexOf('### Steps')
    expect(briefingIdx).toBeGreaterThan(-1)
    expect(browserEnvIdx).toBeGreaterThan(-1)
    expect(stepsIdx).toBeGreaterThan(-1)
    expect(browserEnvIdx).toBeLessThan(briefingIdx)
    expect(briefingIdx).toBeLessThan(stepsIdx)
  })

  it('omits the briefing entirely when opts.scratchDir/briefingText are both absent (legacy call sites)', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS_BASE)
    expect(prompt).not.toContain('Execution Briefing')
    expect(prompt).not.toContain('{{SCRATCH_DIR}}')
  })

  it('omits the briefing when only one of scratchDir/briefingText is provided (partial opts never splice)', () => {
    const onlyScratch = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', { ...OPTS_BASE, scratchDir: SCRATCH_DIR })
    const onlyBriefing = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', { ...OPTS_BASE, briefingText: BRIEFING_TEMPLATE })
    // Neither partial case inserts anything — the raw (un-substituted) template text is
    // never leaked into the prompt either, since splicing only ever happens as one atomic
    // step when both scratchDir AND briefingText are present.
    expect(onlyScratch).not.toContain('Execution Briefing')
    expect(onlyBriefing).not.toContain('Execution Briefing')
    expect(onlyBriefing).not.toContain('{{SCRATCH_DIR}}')
  })
})

// ── Task 3 (checklist 3, A8) — manifest requests carry env.QA_BROWSER_SCRATCH_DIR,
// pointing at the attempt scratch dir buildScenarioPrompt's briefing splice teaches the
// executor about. attemptScratchDir is unit-generic (keys on kind/unitId/generation only)
// so this applies identically to the serial default-container request and to a
// lane-parallel fenced request — both computed here via the real attemptScratchDir helper
// rather than a hand-built path, so this test would fail if the two computations (manifest
// builder vs. this assertion) ever drifted apart.
//
// TMPDIR used to be published alongside it, pointing at the same dir. It no longer is:
// that broke playwright-cli's socket path against the 104-byte `sun_path` cap. The
// no-override contract lives in scenarioRunnerTmpdirSocketCap.test.mjs.
describe('buildScenarioManifest — attempt scratch dir wired into env (Task 3, A8)', () => {
  const scenario = { id: 'scenario-01', title: 'one', priority: 'P1', steps: [] }

  it('serial (no lane opts, default generation 1): env carries QA_BROWSER_SCRATCH_DIR pointing into attempts/1/scratch', () => {
    const m = buildScenarioManifest('/runs/r', scenario, 'prompt text')
    const expected = attemptScratchDir('/runs/r', 'scenario', 'scenario-01', 1)
    expect(expected).toBe('/runs/r/scenarios/scenario-01/attempts/1/scratch')
    expect(m.requests[0].dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected)
  })

  it('serial with an explicit generation: scratch dir keys off that generation, not the default', () => {
    const m = buildScenarioManifest('/runs/r', scenario, 'prompt text', { generation: 4 })
    const expected = attemptScratchDir('/runs/r', 'scenario', 'scenario-01', 4)
    expect(m.requests[0].dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected)
  })

  it('parallel (laneSession + generation set): scratch dir still keys on unitId/generation, independent of the lane session', () => {
    const m = buildScenarioManifest('/runs/r', scenario, 'prompt text', { laneSession: 'qa-r-w2', generation: 3 })
    const expected = attemptScratchDir('/runs/r', 'scenario', 'scenario-01', 3)
    expect(m.requests[0].dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected)
    // Sanity: this really is the fenced-attempt request shape, not the canonical fallback.
    expect(m.requests[0].dispatch.args.output_file).toContain('/attempts/3/')
  })
})

describe('buildScenarioBatchManifest — per-entry scratch dirs, never merged (Task 3, A8)', () => {
  it('gives each entry its own scratch dir keyed on its own scenario id + generation', () => {
    const s1 = { id: 'scenario-01', title: 'one', priority: 'P1' }
    const s2 = { id: 'scenario-02', title: 'two', priority: 'P1' }
    const laneSessions = ['qa-r-w1', 'qa-r-w2']
    const entries = [
      { scenario: s1, prompt: 'PROMPT-1', laneSession: laneSessions[0], generation: 1 },
      { scenario: s2, prompt: 'PROMPT-2', laneSession: laneSessions[1], generation: 2 },
    ]
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions })
    const expected1 = attemptScratchDir('/runs/r', 'scenario', 'scenario-01', 1)
    const expected2 = attemptScratchDir('/runs/r', 'scenario', 'scenario-02', 2)
    expect(m.requests[0].dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected1)
    expect(m.requests[1].dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected2)
    expect(expected1).not.toBe(expected2)
    // TMPDIR stays the host's — see scenarioRunnerTmpdirSocketCap.test.mjs.
    expect(m.requests[0].dispatch.env).not.toHaveProperty('TMPDIR')
    expect(m.requests[1].dispatch.env).not.toHaveProperty('TMPDIR')
  })
})

// Byte-stability pin on buildScenarioPrompt's assembled output. It was written to hold the
// block order/content across the Task 2 splice/findings-routing refactor, which landed long
// ago; what it guards NOW is that the prompt stays deterministic and that its shape moves
// only on purpose. The prompt IS the executor's contract, so an unreviewed edit to it is a
// product behaviour change with nothing to review.
//
// Deterministic fixture: no Date.now()/random content anywhere in buildScenarioPrompt's
// block chain, so an exact string compare is stable.
//
// Re-recording is the right response to a DELIBERATE contract change, and has been twice —
// 5ec4b3ac added the verification[] block, 83d4cf64 put every cited screenshot in one
// run-relative shape. It is never the right response to a diff you cannot explain: read the
// diff first and find the commit that intended it.
describe('buildScenarioPrompt — byte-stability when opts.scratchDir/briefingText are omitted', () => {
  const SCENARIO = {
    id: 'scenario-01',
    title: 'Login test',
    priority: 'P1',
    testable: true,
    depends_on: [],
    steps: [{ action: 'goto login', selector_hint: '#login', expected_result: 'Page loads', blocking: true }],
  }
  const ENV_INFO = { url: 'https://test.example.com/Library/', user: 'testuser', project: 'BCIN-2681' }
  // `credentials` is injected, not resolved. Left to its default, buildScenarioPrompt calls
  // resolveCredentialsEnvFile(), which returns the absolute path of whatever .env exists on
  // THIS machine — a snapshot recorded on one checkout would then fail on every other one.
  const OPTS = {
    strategyTestRunDir: '/runs/strategy/default',
    sessionName: 'qa-default',
    credentials: { path: '/fixture/repo/.env', defines: true },
    sessionOwnerDir: '/tmp/qa-skills-session-owner',
  }

  it('is byte-stable for a fixed scenario/env/opts fixture — re-record ONLY for a deliberate prompt-contract change', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    expect(prompt).toMatchSnapshot()
    expect(prompt).not.toContain('behavioral_candidates')
  })

  it.each([
    ['C1', { boundInvariants: [{ inv_id: 'inv-1', invariant_text: 'Target persists',
      runtime_predicate: 'always' }] }],
    ['C2', { c2Probes: { undoRedo: true } }],
  ])('renders one behavioral candidate contract when %s is enabled', (_kind, capture) => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', { ...OPTS, ...capture })
    expect(prompt.match(/"behavioral_candidates":/g)).toHaveLength(1)
    expect(prompt.match(/report-only landing zone/g)).toHaveLength(1)
    expect(prompt.match(/qbt-behavioral-candidate\/v1/g)).toHaveLength(1)
  })

  it('keeps C3 defect candidates separate when C1 and C2 are disabled', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', {
      ...OPTS, c3Enabled: true,
    })
    expect(prompt).toContain('"defect_candidates"')
    expect(prompt).not.toContain('"behavioral_candidates"')
  })

  // An assembled Stage 6 prompt renders two capture commands (preamble + finding) and one
  // finding payload heredoc; the stale correction is a compact delta that reuses them.
  // and must state what a failed capture obliges exactly once. The first cut had the
  // contract in both the preamble and findingsCaptureBlock, which printed the same
  // paragraph twice — measured off this fixture, which is why the assertion lives here
  // rather than on either block alone.
  it('teaches one JSON.stringify finding write, two asserted captures, and the obligation once', () => {
    const prompt = buildScenarioPrompt(SCENARIO, ENV_INFO, '', true, '', OPTS)
    expect(prompt).toContain('JSON.stringify')
    expect(prompt.split("<<'JSON'").length - 1).toBe(0)
    expect(prompt.split(`grep -q '"stored":true'`).length - 1).toBe(2)
    expect(prompt.split('**Do not retry the capture**').length - 1).toBe(1)
    expect(prompt).not.toMatch(/capture-finding[^\n]*\|/)
  })
})
