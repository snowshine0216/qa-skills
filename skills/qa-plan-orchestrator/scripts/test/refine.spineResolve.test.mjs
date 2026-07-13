// Task 5.5b (plan amendment 2026-07-12): --refine re-resolves the coverage spine on
// new evidence (spec §5 step 2). Subprocess smoke coverage for the qa-spine-resolver
// dispatch leg runRefine now runs BEFORE the diff-agent leg, whenever a prior
// coverage_spine.json exists to refresh. Reuses runPhase2_5.mjs's dispatch/resume
// machinery (runSingleAgent, agentName qa-spine-resolver, validateSpineShape schema
// validation) and coverageSpine.mjs's mergeOperatorOverrides calling contract (the
// FULL accumulated operator_overrides carried forward, not a delta).
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const REFINE_BIN = resolve('skills/qa-plan-orchestrator/scripts/lib/refine.mjs')
const FEATURE_ID = 'BCIN-9420'

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - step one',
].join('\n')

const STALE_SPINE = {
  feature_key: FEATURE_ID,
  dimensions: [{ id: 'metric-data-type', values: ['Integer', 'Decimal'], source: 'kb:x', status: 'confirmed' }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
  operator_overrides: {
    added: [{ token: 'Workstation-Report', modes: ['authoring'], def: 'legacy desktop report' }],
    excluded: [],
  },
}

const FRESH_RESOLVED_SPINE = {
  feature_key: FEATURE_ID,
  dimensions: [
    { id: 'metric-data-type', values: ['Integer', 'Decimal', 'HTML'], source: 'kb:x', status: 'confirmed' },
    { id: 'sort-reset-flow', values: ['enabled', 'disabled'], source: 'context/figma_capture_late', status: 'confirmed' },
  ],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
}

function hashOf(content) {
  return createHash('sha256').update(Buffer.from(content)).digest('hex')
}

function seedRunDir(FID) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-spine-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  const jiraContent = '# Jira Issue\n\nsummary'
  writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), jiraContent)
  writeFileSync(join(runDir, 'context', `figma_capture_late_${FID}.md`), 'late figma capture: introduces a new sort-reset flow')
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FID, feature_type: 'parity-port', legacy_reference: 'Workstation' }, null, 2))
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(STALE_SPINE, null, 2))
  // Prior manifest only knows about the jira file — the figma capture is new evidence.
  writeFileSync(
    join(runDir, 'refine_evidence_manifest.json'),
    JSON.stringify({ hashes: { [`context/jira_issue_${FID}.md`]: hashOf(jiraContent), 'coverage_spine.json': hashOf(JSON.stringify(STALE_SPINE, null, 2)) } }, null, 2),
  )
  return runDir
}

function run(runDir, featureId = FEATURE_ID) {
  return spawnSync(process.execPath, [REFINE_BIN, featureId, runDir], {
    encoding: 'utf8',
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
  })
}

describe('runRefine — spine-resolver dispatch leg (Task 5.5b, spec §5 step 2)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('dispatches a qa-spine-resolver manifest leg BEFORE the diff-agent leg when a prior spine exists and new evidence arrived', () => {
    runDir = seedRunDir(FEATURE_ID)

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-spine-resolver')

    // The diff-agent leg must never have been reached in this same invocation — no
    // qa-refine-diff manifest exists anywhere in runDir.
    const entries = readdirSync(runDir)
    const diffManifests = entries.filter((f) => /^\.orch-.*manifest\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(runDir, f), 'utf8')))
    expect(diffManifests.every((m) => m.requests[0].openclaw.agentName !== 'qa-refine-diff')).toBe(true)
    expect(existsSync(join(runDir, 'refine_dispositions.json'))).toBe(false)

    // The stale spine is untouched — resolution has not landed yet.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(STALE_SPINE)
  })

  it('on resume with a refreshed spine present: merges operator_overrides forward, does NOT print REFINE_SPINE_STALE, and the diff-agent leg it dispatches next reads the refreshed spine', () => {
    runDir = seedRunDir(FEATURE_ID)
    // Simulate a completed qa-spine-resolver dispatch (as if the outer orchestrator
    // ran the agent and resumed --refine).
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).not.toMatch(/REFINE_SPINE_STALE/)
    // No dispositions yet -> the diff-agent leg dispatches next, in the SAME invocation
    // (the resolver leg resolved synchronously this round, no spawn needed for it).
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-refine-diff')
    // The diff agent's prompt names coverage_spine.json as an input — by now that file
    // holds the REFRESHED content, so its inputs "reference the refreshed spine".
    expect(manifest.requests[0].openclaw.args.task).toContain(join(runDir, 'coverage_spine.json'))
    // Fix round 1, Finding 1: the prompt's annotation must say so too, not just point at
    // the path — a refreshed spine gets the "re-resolved" annotation, never the stale one.
    expect(manifest.requests[0].openclaw.args.task).toMatch(/re-resolved against this round's new evidence/)
    expect(manifest.requests[0].openclaw.args.task).not.toMatch(/NOT re-resolved this round/)

    const onDisk = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(onDisk.dimensions.map((d) => d.id)).toContain('sort-reset-flow')
    // operator_overrides carried forward from the stale spine (full accumulated set,
    // coverageSpine.mjs calling contract) even though the fresh resolver output never
    // mentioned them.
    expect(onDisk.platform_matrix.map((e) => e.token)).toContain('Workstation-Report')
    expect(onDisk.operator_overrides.added.map((a) => a.token)).toContain('Workstation-Report')
  })

  it('degraded: invalid resolver output on resume falls back to the stale spine, prints the degraded-case REFINE_SPINE_STALE (check/re-run wording, Finding 2), and still proceeds (never blocks refine)', () => {
    runDir = seedRunDir(FEATURE_ID)
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify({ dimensions: 'not-an-array' }, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    // Fix round 1, Finding 2: a PRIOR spine exists here (STALE_SPINE, seeded by
    // seedRunDir) — this is the "degraded" case, distinct from the bootstrap ("absent")
    // case pinned in refine.runSmoke.test.mjs. It keeps the original check/re-run wording
    // (re-running --refine legitimately retries the resolver dispatch here).
    expect(result.stdout).toMatch(
      /REFINE_SPINE_STALE: spine not re-resolved against new evidence this round — dimensions may lag; check coverage_spine\.json \/ refine_spine_resolution\.json and re-run --refine/,
    )
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST:/m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-refine-diff')
    // Fix round 1, Finding 1: the diff-agent prompt must reflect the SAME degraded
    // outcome — the spine at spinePath is the existing, NOT-re-resolved one.
    expect(manifest.requests[0].openclaw.args.task).toMatch(/EXISTING spine — NOT re-resolved this round; may lag the new evidence/)

    // Spine on disk is unchanged — never blocked, never half-written.
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(STALE_SPINE)
  })

  it('no new evidence -> REFINE_NOOP path is byte-identical: the resolver is never dispatched and coverage_spine.json is untouched', () => {
    runDir = seedRunDir(FEATURE_ID)
    // Make the evidence manifest agree with the CURRENT context/ + spine content, so
    // this round is a genuine no-op.
    const jiraContent = readFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), 'utf8')
    const figmaContent = readFileSync(join(runDir, 'context', `figma_capture_late_${FEATURE_ID}.md`), 'utf8')
    const spineContent = readFileSync(join(runDir, 'coverage_spine.json'), 'utf8')
    writeFileSync(join(runDir, 'refine_evidence_manifest.json'), JSON.stringify({
      hashes: {
        [`context/jira_issue_${FEATURE_ID}.md`]: hashOf(jiraContent),
        [`context/figma_capture_late_${FEATURE_ID}.md`]: hashOf(figmaContent),
        'coverage_spine.json': hashOf(spineContent),
      },
    }, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_NOOP/)
    expect(result.stdout).not.toMatch(/SPAWN_MANIFEST/)
    expect(existsSync(join(runDir, 'refine_spine_resolution.json'))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))).toEqual(STALE_SPINE)
  })
})

// Fix round 1, Finding 4: an operator-override-added platform_matrix token
// bypasses applySpineValueSanitizer (which only ever covered
// dimensions[].values[]) — a ";" in the token corrupts the "Applies to:
// <token>/<mode>; …" grammar's own item separator. The --refine
// re-resolution leg (resolveRefineSpine) must sanitize platform_matrix
// tokens too, same as the phase-2.5 leg (runPhase2_5.mjs).
describe('runRefine — spine-resolver leg sanitizes platform_matrix tokens (Finding 4)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('strips ";" from an operator-override-added platform_matrix token AND its modes[] carried forward from the stale spine (round 2 extends to modes)', () => {
    runDir = seedRunDir(FEATURE_ID)
    const staleSpineWithDirtyToken = {
      ...STALE_SPINE,
      operator_overrides: {
        added: [{ token: 'Workstation; DROP-Report', modes: ['authoring; DROP'], def: 'legacy desktop report' }],
        excluded: [],
      },
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(staleSpineWithDirtyToken, null, 2))
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))

    const result = run(runDir)

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    const onDisk = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(onDisk.platform_matrix.some((e) => e.token.includes(';'))).toBe(false)
    expect(onDisk.platform_matrix.map((e) => e.token)).toContain('Workstation DROP-Report')
    const added = onDisk.platform_matrix.find((e) => e.token === 'Workstation DROP-Report')
    expect(added.modes).toEqual(['authoring DROP'])
  })
})

// Fix round 1, Minor 3 fold-in (reviewer-described regression): the evidence manifest
// written at the end of a successful refine round must reflect the spine's REFRESHED
// content, not a pre-refresh snapshot — runRefine deliberately recomputes
// buildRefineEvidenceManifest fresh at the very end (after resolveRefineSpine may have
// overwritten coverage_spine.json in place) rather than reusing the `currManifest`
// snapshot taken before the spine-resolve leg. A two-invocation subprocess test proves
// this the same way an operator would notice a regression: round 1 completes a full
// spine-refresh + apply cycle end-to-end (both the resolver output and the dispositions
// are pre-seeded so round 1 resolves synchronously, no dispatch needed), then round 2 —
// with ZERO file changes since round 1's commit — must report REFINE_NOOP. If the
// manifest had instead captured the PRE-refresh spine hash, round 2 would see the
// on-disk (post-refresh) spine as "changed evidence" and wrongly re-dispatch.
describe('runRefine — evidence manifest reflects the post-refresh spine across two invocations (Minor 3 fold-in)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('round 2 (unchanged evidence) reports REFINE_NOOP after round 1 refreshed the spine and applied — proving the manifest was written post-refresh', () => {
    runDir = seedRunDir(FEATURE_ID)
    // Pre-seed BOTH legs' outputs so round 1 resolves fully synchronously (no
    // SPAWN_MANIFEST, no --resume needed) — this exercises the full commit phase,
    // including the final manifest rewrite, in one invocation.
    writeFileSync(join(runDir, 'refine_spine_resolution.json'), JSON.stringify(FRESH_RESOLVED_SPINE, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
      ],
    }, null, 2))

    const round1 = run(runDir)
    expect(round1.status, `round1 stdout:\n${round1.stdout}\nstderr:\n${round1.stderr}`).toBe(0)
    expect(round1.stdout).toMatch(/REFINE_APPLIED/)
    expect(round1.stdout).not.toMatch(/SPAWN_MANIFEST/)

    // Sanity: the spine on disk is now the MERGED (refreshed) content, not the stale one.
    const spineAfterRound1 = JSON.parse(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8'))
    expect(spineAfterRound1.dimensions.map((d) => d.id)).toContain('sort-reset-flow')
    expect(spineAfterRound1).not.toEqual(STALE_SPINE)

    // Round 2: same runDir, no files touched since round 1's commit.
    const round2 = run(runDir)
    expect(round2.status, `round2 stdout:\n${round2.stdout}\nstderr:\n${round2.stderr}`).toBe(0)
    expect(round2.stdout).toMatch(/REFINE_NOOP/)
    expect(round2.stdout).not.toMatch(/SPAWN_MANIFEST/)
    expect(round2.stdout).not.toMatch(/REFINE_SPINE_STALE/)
  })
})
