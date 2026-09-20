// Subprocess smoke coverage for runRefine (Task 5.5 Global constraints): the
// halt path (HALT_REFINE_PARSE) and the dispatch/apply path (add + merge-into
// on a synthetic late-Figma evidence supplement, spec §5 steps 2-6). The pure
// no-op path lives in refine.runNoop.test.mjs per the brief's Step 5 naming.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildFinalPlanHeader } from '../lib/final/finalPlanHeader.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// File-relative so the path is identical whether the run starts at the repository
// root or in skills/qa-plan-orchestrator (drift-remediation plan §3.2).
const REFINE_BIN = fileURLToPath(new URL('../lib/refine.mjs', import.meta.url))
const FEATURE_ID = 'BCIN-9102'

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - Applies to: Library-Report/authoring',
  '                - Open the report editor and save scenario A.',
  '                    - The saved report retains scenario A configuration.',
  '        - <P2> Existing scenario B',
  '            - Applies to: Library-Report/authoring',
  '                - Open the report editor and save scenario B.',
  '                    - The saved report retains scenario B configuration.',
].join('\n')

function hashOf(content) {
  return createHash('sha256').update(Buffer.from(content)).digest('hex')
}

function writeEmptyClarificationClaims(runDir) {
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
}

// ADR 0025: the decision gate now resolves before REFINE_NOOP, before the
// spine-refresh leg, and before the UX gate's 'proceed' path continues — an
// un-mapped feature halts (exit 5) before any of THIS file's actual subjects
// (parse/dispatch/apply/JST/spine-bootstrap/UX-gate outcomes) are reached.
// Supplies a complete decision via an ISOLATED shard dir (never the committed
// references/parity-map/), one per test so nothing accretes across runs.
// capability_applicability stays not-applicable throughout this file — none
// of these tests are about the capability lane.
function declareDecision(featureId) {
  const mapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-'))
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({
    schema_version: 1,
    feature_key: featureId,
    entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
  }, null, 2))
  return mapDir
}

describe('runRefine — HALT_REFINE_PARSE subprocess smoke', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('exits 4 and prints HALT_REFINE_PARSE with the broken line number when a hand-edit broke the 4-space grammar', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-halt-'))
    const broken = ['Plan', '- Cat', '  - Sub (3-space, broken)', '        - <P1> t'].join('\n')
    writeFileSync(join(runDir, 'qa_plan_final.md'), broken)

    const result = spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' })

    expect(result.status).toBe(4)
    const combined = `${result.stdout}${result.stderr}`
    expect(combined).toMatch(/HALT_REFINE_PARSE/)
    expect(combined).toMatch(/line 3/)
  })
})

describe('runRefine — dispatch subprocess smoke (no cached disposition output)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('emits SPAWN_MANIFEST for the qa-refine-diff agent when evidence changed and no dispositions file exists yet', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-dispatch-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)

    const jiraContent = '# Jira Issue\n\nsummary'
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), jiraContent)
    writeFileSync(join(runDir, 'context', `figma_capture_late_${FEATURE_ID}.md`), 'late figma capture body')

    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
    // Prior manifest only knows about the jira file — the figma capture is new evidence.
    writeFileSync(
      join(runDir, 'refine_evidence_manifest.json'),
      JSON.stringify({ hashes: { [`context/jira_issue_${FEATURE_ID}.md`]: hashOf(jiraContent) } }, null, 2),
    )

    const result = spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(FEATURE_ID) },
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-refine-diff')
    expect(manifest.requests[0].dispatch.args.task).toContain(join(runDir, 'qa_plan_final.md'))
    expect(manifest.requests[0].dispatch.args.output_file).toBe(join(runDir, 'refine_dispositions.json'))
  })
})

describe('runRefine — add + merge-into apply subprocess smoke (synthetic late-Figma supplement)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('applies a pre-resolved add + merge-into disposition set, archives the baseline, clears figma-pending, and rewrites the evidence manifest', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-apply-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)

    const jiraContent = '# Jira Issue\n\nsummary'
    const figmaContent = 'late figma capture: scenario B folds into scenario A; introduces a new sort-reset flow'
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), jiraContent)
    writeFileSync(join(runDir, 'context', `figma_capture_late_${FEATURE_ID}.md`), figmaContent)

    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FEATURE_ID,
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    writeFileSync(
      join(runDir, 'refine_evidence_manifest.json'),
      JSON.stringify({ hashes: { [`context/jira_issue_${FEATURE_ID}.md`]: hashOf(jiraContent) } }, null, 2),
    )
    // Pre-resolved dispositions (as if qa-refine-diff already ran) — resume path,
    // no dispatch needed. Verbatim baseline titles including the leading <P#> tag
    // (Task 5.4b convention) per the diff-agent's own verbatim-title contract.
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
        {
          scenario_title: '<P2> Existing scenario B',
          disposition: 'merge-into',
          target_title: '<P1> Existing scenario A',
          reason: 'late figma capture shows B folded into A',
        },
        {
          scenario_title: '<P3> New sort-reset scenario from late figma',
          disposition: 'add',
          reason: 'new evidence introduces this flow via the late figma capture',
          category: 'Cat',
          subcategory: 'Sub',
          steps: [{ action: 'Reset the sort', expected: 'The default sort is restored' }],
          new_matrix: ['Library-Report/authoring'],
        },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(FEATURE_ID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)

    const mergedPlan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    expect(mergedPlan).toContain('<P3> New sort-reset scenario from late figma')
    expect(mergedPlan).toContain('Applies to: Library-Report/authoring')
    expect(mergedPlan).not.toContain('<P2> Existing scenario B')
    expect(mergedPlan).toContain('<P1> Existing scenario A')

    const entries = readdirSync(runDir)
    expect(entries.some((f) => /^qa_plan_final_pre-refine_.+\.md$/.test(f))).toBe(true)
    const archivedPlan = readFileSync(join(runDir, entries.find((f) => /^qa_plan_final_pre-refine_.+\.md$/.test(f))), 'utf8')
    expect(archivedPlan).toBe(BASELINE_PLAN)

    expect(existsSync(join(runDir, 'refine_dispositions.json'))).toBe(false)
    expect(entries.some((f) => /^refine_dispositions_pre-refine_.+\.json$/.test(f))).toBe(true)

    const manifest = JSON.parse(readFileSync(join(runDir, 'refine_evidence_manifest.json'), 'utf8'))
    expect(Object.keys(manifest.hashes)).toContain(`context/figma_capture_late_${FEATURE_ID}.md`)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional).toEqual([])

    expect(existsSync(join(runDir, 'qa_plan_final.xmindmark'))).toBe(true)
    expect(readFileSync(join(runDir, 'qa_plan_final.xmindmark'), 'utf8').length).toBeGreaterThan(0)
  })
})

// Fix round 1, Finding 2: runRefine's apply gate called validateDraftCoveragePreservation
// but never validateJourneySynthesisTablePreservation, which spec §4 explicitly pairs with
// it (both accept the auditSidecar since Task 3.2, mirroring postValidatePhase5a/5b/6). A
// supersede on a scenario a Journey Synthesis Table chain references verbatim left a stale
// chain reference silently on disk — editScenarioBlocks never touches the JST section text.
describe('runRefine — journey synthesis table preservation gate (Finding 2)', () => {
  let runDir
  const JST_FEATURE_ID = 'BCIN-9210'
  const BASELINE_WITH_JST = [
    'Plan',
    '',
    '- Cat',
    '    - Sub',
    '        * <P1> Scenario A',
    '            - step one',
    '        * <P2> Scenario B',
    '            - step one',
    '',
    '- Platform',
    '    * Workstation',
    '',
    '## Journey Synthesis Table',
    '',
    '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
    '| --- | --- | --- | --- | --- | --- |',
    '| Sample journey | Scenario A → Scenario B | — | — | jira.md | — |',
  ].join('\n')

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('fails the refine apply gate when a supersede leaves a stale Journey Synthesis Table chain reference', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-jst-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)

    writeFileSync(join(runDir, 'context', `jira_issue_${JST_FEATURE_ID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_WITH_JST)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: JST_FEATURE_ID }, null, 2))
    // No refine_evidence_manifest.json — prevManifest defaults to {hashes:{}}, so the new
    // jira context file counts as changed evidence and the run is never treated as a no-op.
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
        {
          scenario_title: '<P2> Scenario B',
          disposition: 'supersede',
          target_title: '<P1> Scenario A',
          reason: 'differently scoped now per new evidence',
        },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, JST_FEATURE_ID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(JST_FEATURE_ID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).not.toBe(0)
    const combined = `${result.stdout}${result.stderr}`
    expect(combined).toMatch(/REFINE_VALIDATION_FAILED/)
    expect(combined).toMatch(/stale chain reference/)
    // The journey check runs before the commit phase (archive/rewrite) — the baseline must
    // be left untouched on disk when the gate fails.
    expect(readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')).toBe(BASELINE_WITH_JST)
  })
})

// Fix round 1, Finding 3(a) / superseded by Task 5.5b: the spine-refresh leg is now
// built (refine.spineResolve.test.mjs covers dispatch/resume/degraded/no-op), but
// when there is NO prior coverage_spine.json to refresh (phase 2.5 never ran for
// this run dir — the case this fixture exercises), resolveRefineSpine has nothing to
// resolve and refine still surfaces the stale-spine warning rather than silently
// proceeding on an undefined spine.
//
// Fix round 1, Finding 2: this is the BOOTSTRAP case — no coverage_spine.json has EVER
// existed for this run dir. The message used to reuse the degraded-case wording ("check
// coverage_spine.json / refine_spine_resolution.json and re-run --refine"), which loops
// forever since --refine never bootstraps a spine. Pinned here to the corrected,
// bootstrap-specific remediation (buildRefineSpineStaleMessage('absent') — unit-pinned
// directly in refine.spineStaleMessage.test.mjs); the degraded-case wording is pinned
// separately in refine.spineResolve.test.mjs's "degraded" subprocess test.
describe('runRefine — spine-refresh warning when no prior spine exists to refresh (Finding 3a / Task 5.5b; message split by Finding 2)', () => {
  let runDir
  const SPINE_FEATURE_ID = 'BCIN-9311'

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('prints the bootstrap-specific REFINE_SPINE_STALE (never "re-run --refine") once new evidence is confirmed, ahead of applying dispositions', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-spine-stale-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)

    writeFileSync(join(runDir, 'context', `jira_issue_${SPINE_FEATURE_ID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: SPINE_FEATURE_ID }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'evidence does not touch it' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, SPINE_FEATURE_ID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(SPINE_FEATURE_ID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(
      /REFINE_SPINE_STALE: no coverage_spine\.json exists for this run — refine proceeds without spine dimensions; to add them, run the phase pipeline \(phase 2\.5\) for this feature first/,
    )
    expect(result.stdout).not.toMatch(/re-run --refine/)
  })
})

// ---------------------------------------------------------------------------
// Item 001 (ADR-0016): the UX-evidence gate — four concrete subprocess smokes.
// ADR 0026 swapped the probe transport: instead of pointing a CDP url at a closed port,
// these seed the probe artifact the probe subagent is contracted to write (same technique
// as runPhase0_5.smoke.test.mjs). Still no live browser, and no network at all.
//
// The artifact goes to the run-dir ROOT, never context/ — context/ is the evidence scope,
// so a probe there would perturb every manifest/no-op assertion in this file.
// ---------------------------------------------------------------------------
const seedUnreachableProbe = (runDir, featureId) =>
  writeFileSync(join(runDir, `ux_access_probe_${featureId}.json`), JSON.stringify({
    tier: 'browser', reached: false, failure: 'no browser connected and no window opened',
  }))

// Asserts the probe leg was never entered at all (arrival short-circuit / gate skip).
const expectNoProbeAttempted = (result) =>
  expect(`${result.stdout}${result.stderr}`).not.toMatch(/ux-access-probe|\[uxAccessProbe\]/)

describe('runRefine — UX gate smoke (a): hard halt (AC-13)', () => {
  let runDir
  const FID = 'BCIN-9401'
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('marker + no arrival + probe unreachable + no flag → exit 3, plan untouched, marker retained', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-a-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FID,
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    // No refine_evidence_manifest.json → prevManifest {} → jira counts as changed evidence,
    // but the gate (before the no-op gate) halts first because no /figma/i file arrived.
    seedUnreachableProbe(runDir, FID)

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
    })

    expect(result.status).toBe(3)
    expect(`${result.stdout}${result.stderr}`).toMatch(/HALT_UX_PREFLIGHT/)
    expect(readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')).toBe(BASELINE_PLAN)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(true)
  })
})

describe('runRefine — UX gate smoke (b): provisional proceed (AC-14)', () => {
  let runDir
  const FID = 'BCIN-9402'
  const BANNER = '> **PROVISIONAL — UX evidence pending.** Figma access failed at preflight; resolve with `--refine` once evidence arrives.'
  const BASELINE_WITH_BANNER = [BANNER, '', ...BASELINE_PLAN.split('\n')].join('\n')
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('marker + unreachable + --allow-provisional-ux + changed non-figma evidence → REFINE_APPLIED, marker retained, banner preserved', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-b-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), '# Jira Issue\n\noperator supplement')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_WITH_BANNER)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FID,
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'unchanged' },
      ],
    }, null, 2))
    seedUnreachableProbe(runDir, FID)

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_ALLOW_PROVISIONAL_UX: 'true', FQPO_PARITY_MAP_DIR: declareDecision(FID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(true)
    expect(readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')).toContain('PROVISIONAL — UX evidence pending')
  })
})

describe('runRefine — UX gate smoke (c): arrival clears (AC-15)', () => {
  let runDir
  const FID = 'BCIN-9403'
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('marker + a recognizer-conformant /figma/i capture in context/ → REFINE_APPLIED, marker cleared', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-c-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    const jira = '# Jira Issue\n\nsummary'
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), jira)
    // A late Figma capture (basename matches /figma/i, distinct from the metadata file).
    writeFileSync(join(runDir, 'context', `figma_capture_late_${FID}.md`), 'late figma capture body')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FID,
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    // prevManifest knows only the jira file → the figma capture is new /figma/i evidence.
    writeFileSync(join(runDir, 'refine_evidence_manifest.json'),
      JSON.stringify({ hashes: { [`context/jira_issue_${FID}.md`]: hashOf(jira) } }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'unchanged' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(FID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    // Arrival satisfied WITHOUT a probe — the probe leg was never entered.
    expectNoProbeAttempted(result)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional).toEqual([])
  })
})

describe('runRefine — UX gate smoke (d): no marker skips (AC-16)', () => {
  let runDir
  const FID = 'BCIN-9404'
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('no figma-pending marker → gate skipped (no probe), refine applies as before', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-d-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FID }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'unchanged' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(FID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/HALT_UX_PREFLIGHT/)
    expectNoProbeAttempted(result) // probe never attempted
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect((task.provisional || []).some((m) => m.kind === 'figma-pending')).toBe(false)
  })
})

// Follow-up (chip task_60721477 / project_oracle_recall_refine_gate_autodev §8): clearing
// the figma-pending marker on capture arrival must ALSO re-render the committed plan's
// deterministic header — otherwise the stale PROVISIONAL banner and the suppressed
// UX / Figma row contradict the cleared marker (surfaced live on the 2026-07-12 BCIN-8337
// acceptance re-run, where the operator had to fix the header by hand). Unlike gate smoke
// (c), the baseline here carries a REAL deterministic header (banner + Field/Value table),
// so the committed file is asserted banner-free with the UX / Figma row present.
describe('runRefine — UX gate smoke (e): arrival clears + header re-render (follow-up)', () => {
  let runDir
  const FID = 'BCIN-9405'
  const FIGMA_URL = 'https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report'
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('re-renders the committed header when the marker clears — banner gone, UX / Figma row added, body preserved', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-e-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeEmptyClarificationClaims(runDir)
    const jira = '# Jira Issue\n\nsummary'
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), jira)
    // A late Figma capture (basename matches /figma/i, distinct from the metadata file).
    writeFileSync(join(runDir, 'context', `figma_capture_late_${FID}.md`), 'late figma capture body')

    const task = {
      feature_id: FID,
      feature_summary: 'Advanced sort',
      seed_figma_url: FIGMA_URL,
      latest_draft_path: '/abs/drafts/qa_plan_phase6_r1.md',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }
    const run = { finalized_at: '2026-07-12T05:21:30.681Z' }

    // Baseline = the deterministic header (marker present → banner, no UX/Figma row) + a
    // body whose first line is its OWN adjacent `| Field | Value |` feature table. Built via
    // buildFinalPlanHeader with the SAME inputs runRefine reconstructs with (JIRA_BASE_URL
    // forced empty below; no Fix Versions row) so the exact-prefix swap engages.
    const header = buildFinalPlanHeader({ featureId: FID, task, run, jiraBaseUrl: undefined, jiraIssueArtifactBody: jira })
    const body = [
      '| Field | Value |',
      '| --- | --- |',
      '| Feature | Advanced Sort |',
      '',
      '## Pre-Requisites',
      '',
      '- Cat',
      '    - Sub',
      '        - <P1> Existing scenario A',
      '            - Applies to: Library-Report/authoring',
      '                - Open the report editor and save scenario A.',
      '                    - The saved report retains scenario A configuration.',
      '        - <P2> Existing scenario B',
      '            - Applies to: Library-Report/authoring',
      '                - Open the report editor and save scenario B.',
      '                    - The saved report retains scenario B configuration.',
      '',
    ].join('\n')
    const baseline = header + body
    expect(baseline).toContain('PROVISIONAL — UX evidence pending')
    expect(baseline).not.toContain('UX / Figma')

    writeFileSync(join(runDir, 'qa_plan_final.md'), baseline)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run, null, 2))
    // prevManifest knows only the jira file → the figma capture is new /figma/i evidence.
    writeFileSync(join(runDir, 'refine_evidence_manifest.json'),
      JSON.stringify({ hashes: { [`context/jira_issue_${FID}.md`]: hashOf(jira) } }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'unchanged' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      // JIRA_BASE_URL forced empty so the reconstructed header matches the baseline
      // regardless of the ambient environment (buildFinalPlanHeader omits the Jira row).
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', JIRA_BASE_URL: '', FQPO_PARITY_MAP_DIR: declareDecision(FID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)

    const committed = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    expect(committed).not.toContain('PROVISIONAL')
    expect(committed).toContain(`| UX / Figma | ${FIGMA_URL} |`)
    // Body preserved — the adjacent feature table + Pre-Requisites section + both scenarios.
    expect(committed).toContain('## Pre-Requisites')
    expect(committed).toContain('| Feature | Advanced Sort |')
    expect(committed).toContain('<P1> Existing scenario A')
    expect(committed).toContain('<P2> Existing scenario B')

    const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(savedTask.provisional).toEqual([])
  })
})
