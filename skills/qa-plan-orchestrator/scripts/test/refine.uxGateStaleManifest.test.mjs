// Item 001 (ADR-0016), review Finding 1: runRefine builds `currManifest` ONCE
// (buildRefineEvidenceManifest(runDir)) BEFORE runRefineUxGate runs, then reuses that
// same binding, unchanged, for the isRefineNoop(prevManifest, currManifest) check.
//
// The finding's original reproduction needed an INLINE recapture: a dispatch that
// rewrote context/figma_metadata_<KEY>.md synchronously, in-process, after the
// pre-gate snapshot was taken. The stale snapshot then still equalled prevManifest,
// isRefineNoop wrongly reported true, and runRefine returned before the marker-clear
// code ran — leaving figma-pending and the PROVISIONAL banner in place, contradicting
// AC-5.
//
// Inline dispatch no longer exists (CLAUDE.md "Spawn Bridge"): the recapture PAUSES on
// OrchestratorSpawnSignal, the subagent writes the file between processes, and the
// resumed run therefore snapshots a manifest that already includes it. These two tests
// pin both halves of that — the pause, and the resume that must apply rather than
// report a no-op.
//
// This is an in-process test (unlike the subprocess smokes in refine.runSmoke.test.mjs):
// reaching the gate's pass branch requires an "authenticated" probe result. Under ADR 0026
// that needs NO mock at all — the probe reads the artifact its subagent is contracted to
// write, so seeding that file (seedAuthenticatedProbe below) drives the pass branch fully
// offline. The suite is mock-free.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { runRefine } from '../lib/refine.mjs'
import { OrchestratorSpawnSignal } from '../lib/spawnAgents.mjs'

const FID = 'BCIN-9501'
const PROVISIONAL_FIGMA_CONTENT = 'Figma evidence deferred to --refine: DEFERRED EVIDENCE (access blocked at preflight).'

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - Applies to: Library-Report/authoring',
  '                - Open the report editor and save scenario A.',
  '                    - The saved report retains scenario A configuration.',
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
  // This suite exercises the UX-gate/no-op boundary, not the independent
  // post-finalization wiki relay. Keep that relay behind its documented eval
  // fixture boundary so a canonical wiki manifest cannot mask the assertion.
  process.env.EVAL_FIXTURES_DIR = runDir
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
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
  })

  afterEach(() => {
    process.env = savedEnv
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  // Isolated shard dir (never the committed references/parity-map/), restored by the
  // beforeEach/afterEach env save-restore.
  function seedDecisionShard() {
    process.env.FQPO_PARITY_MAP_DIR = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-gate-stale-'))
    writeFileSync(join(process.env.FQPO_PARITY_MAP_DIR, `${FID}.json`), JSON.stringify({
      schema_version: 1,
      feature_key: FID,
      entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
    }, null, 2))
  }

  it('pauses on the recapture dispatch rather than rewriting evidence mid-run', async () => {
    runDir = seedRunDir()
    seedDecisionShard()
    // runRefine propagates OrchestratorSpawnSignal; refine.mjs's CLI main guard is
    // what turns it into the `SPAWN_MANIFEST: <path>` line and exit 0.
    await expect(runRefine(FID, runDir)).rejects.toThrow(/SPAWN_MANIFEST:/)

    // The pause is what makes the stale-snapshot bug unreachable: this process
    // CLEARS the provisional artifact for the subagent to replace (so the
    // dispatch cannot short-circuit on the stale copy) and never writes a
    // sentinel-free capture of its own. The arrival happens between processes.
    expect(existsSync(join(runDir, 'context', `figma_metadata_${FID}.md`))).toBe(false)
  })

  it('on resume, an arrived recapture is not swallowed as REFINE_NOOP, and figma-pending is cleared', async () => {
    runDir = seedRunDir()
    // The resume state: the dispatched subagent wrote a sentinel-free capture
    // during the pause, so this process snapshots a manifest that includes it.
    writeFileSync(join(runDir, 'context', `figma_metadata_${FID}.md`),
      '# Figma capture\n\nFrames captured for the grid header.\n')
    // ADR 0025: the decision gate resolves between the UX gate and the no-op
    // check — an un-mapped feature halts (exit 5) before ever reaching this
    // test's actual subject (the stale pre-gate manifest snapshot).
    seedDecisionShard()
    const logs = []
    vi.spyOn(console, 'log').mockImplementation((msg) => { logs.push(String(msg)) })

    // Wiki spawn is after commit by design: the refine write lands first,
    // then a pending compiler dispatch may throw OrchestratorSpawnSignal.
    // A skip/no-files injector result is also terminal and must not undo refine.
    try {
      await runRefine(FID, runDir)
    } catch (error) {
      expect(error).toBeInstanceOf(OrchestratorSpawnSignal)
    }

    const combined = logs.join('\n')
    expect(combined).not.toMatch(/REFINE_NOOP/)
    expect(combined).toMatch(/REFINE_APPLIED/)

    // The recaptured file carries no deferred-evidence sentinel, so the capture
    // genuinely "arrived" and the provisional marker must come off.
    const rewritten = readFileSync(join(runDir, 'context', `figma_metadata_${FID}.md`), 'utf8')
    expect(rewritten).not.toMatch(/DEFERRED EVIDENCE/i)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(false)
  })
})
