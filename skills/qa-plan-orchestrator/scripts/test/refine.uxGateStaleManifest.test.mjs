// Item 001 (ADR-0016), review Finding 1: runRefine builds `currManifest` ONCE
// (buildRefineEvidenceManifest(runDir), refine.mjs:590) BEFORE runRefineUxGate runs, then
// reuses that same binding, unchanged, for the isRefineNoop(prevManifest, currManifest)
// check at refine.mjs:616. Under a non-orchestrator SPAWN_BRIDGE (e.g. the documented
// `claude`/`codex` bridges, or the offline `stub` bridge exercised here), the gate's
// pass-path re-dispatch (defaultDispatchRecapture -> runSingleAgent -> runOneAgent ->
// callBridge) writes a fresh, sentinel-free context/figma_metadata_<KEY>.md SYNCHRONOUSLY,
// in-process, before returning — a write the pre-gate currManifest snapshot cannot see.
// On the exact round Figma access is restored, the stale snapshot still equals
// prevManifest, so isRefineNoop wrongly reports true and runRefine returns BEFORE the
// marker-clear code ever runs, leaving figma-pending (and the PROVISIONAL banner) in
// place — contradicting AC-5.
//
// This is an in-process test (unlike the subprocess smokes in refine.runSmoke.test.mjs):
// reaching the gate's pass branch requires an "authenticated" probe result. Under ADR 0026
// that needs NO mock at all — the probe reads the artifact its subagent is contracted to
// write, so seeding that file (seedAuthenticatedProbe below) drives the pass branch fully
// offline. The suite is now mock-free.
// SPAWN_BRIDGE=stub is a REAL, already-shipped, fully offline bridge (lib/spawn-bridge.mjs)
// that resolves synchronously without ever throwing OrchestratorSpawnSignal — exactly the
// "non-orchestrator" recapture path the finding describes — so it needs no test double.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { runRefine } from '../lib/refine.mjs'

const FID = 'BCIN-9501'
const PROVISIONAL_FIGMA_CONTENT = 'Figma evidence deferred to --refine: DEFERRED EVIDENCE (access blocked at preflight).'

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - step one',
].join('\n')

function hashOf(content) {
  return createHash('sha256').update(Buffer.from(content)).digest('hex')
}

// ADR 0026: drives the gate's pass branch with no mock — probeUxAccess reads the artifact
// its subagent is contracted to write. It lands at the run-dir ROOT (never context/), so it
// stays out of the evidence manifest and cannot perturb this suite's no-op premise.
function seedAuthenticatedProbe(runDir) {
  writeFileSync(join(runDir, `ux_access_probe_${FID}.json`), JSON.stringify({
    tier: 'mcp', reached: true, pathname: '/design/abc123/Some-File', hasEmailInput: false, bodyText: '',
  }))
}

function seedRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-stale-manifest-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  seedAuthenticatedProbe(runDir)
  writeFileSync(join(runDir, 'context', `figma_metadata_${FID}.md`), PROVISIONAL_FIGMA_CONTENT)
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: FID,
    seed_figma_url: 'https://www.figma.com/design/x/Y',
    provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
  }, null, 2))
  // prevManifest agrees EXACTLY with the current (still-provisional) on-disk content — the
  // pre-gate currManifest snapshot (built before any write happens) is itself a no-op
  // relative to prevManifest, isolating the bug to the write that happens DURING the gate
  // call (the recapture), not to some other unrelated evidence change.
  writeFileSync(join(runDir, 'refine_evidence_manifest.json'), JSON.stringify({
    hashes: { [`context/figma_metadata_${FID}.md`]: hashOf(PROVISIONAL_FIGMA_CONTENT) },
  }, null, 2))
  // Pre-resolved (resume path) — no qa-refine-diff / qa-spine-resolver dispatch needed, so
  // the ONLY runSingleAgent call this round is the gate's own figma recapture dispatch.
  writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
    dispositions: [
      { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
    ],
  }, null, 2))
  return runDir
}

describe('runRefine — gate pass-path recapture vs the no-op check (review Finding 1, AC-5)', () => {
  let runDir
  let savedEnv

  beforeEach(() => {
    savedEnv = { ...process.env }
    // A real, offline, non-orchestrator bridge — runSingleAgent resolves synchronously
    // (never throws OrchestratorSpawnSignal), matching the finding's "non-orchestrator
    // SPAWN_BRIDGE" reproduction without needing a real claude/codex CLI installed.
    process.env.SPAWN_BRIDGE = 'stub'
  })

  afterEach(() => {
    process.env = savedEnv
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('a synchronous pass-path recapture is not swallowed as REFINE_NOOP, and figma-pending is cleared', async () => {
    runDir = seedRunDir()
    // ADR 0025: the decision gate now resolves between the UX gate and the
    // no-op check — an un-mapped feature halts (exit 5) before ever reaching
    // this test's actual subject (the stale pre-gate manifest snapshot).
    // Isolated shard dir (never the committed references/parity-map/),
    // restored by the beforeEach/afterEach env save-restore above.
    process.env.FQPO_PARITY_MAP_DIR = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-gate-stale-'))
    writeFileSync(join(process.env.FQPO_PARITY_MAP_DIR, `${FID}.json`), JSON.stringify({
      schema_version: 1,
      feature_key: FID,
      entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
    }, null, 2))
    const logs = []
    vi.spyOn(console, 'log').mockImplementation((msg) => { logs.push(String(msg)) })

    await runRefine(FID, runDir)

    const combined = logs.join('\n')
    expect(combined).not.toMatch(/REFINE_NOOP/)
    expect(combined).toMatch(/REFINE_APPLIED/)

    // The stub bridge's real output text overwrote figma_metadata_<FID>.md; it does not
    // carry the deferred-evidence sentinel, so the recapture genuinely "arrived".
    const rewritten = readFileSync(join(runDir, 'context', `figma_metadata_${FID}.md`), 'utf8')
    expect(rewritten).not.toMatch(/DEFERRED EVIDENCE/i)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(false)
  })
})
