import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

describe('runPhase.mjs CLI smoke test', () => {
  it('exits non-zero and writes nothing when given an unsupported phase — not silent 0', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runphase-smoke-'))
    try {
      const result = spawnSync(
        process.execPath,
        ['scripts/lib/runPhase.mjs', 'phaseXXX', 'TEST-1', runDir],
        { cwd: SKILL_ROOT, timeout: NODE_TIMEOUT_MS, env: { ...process.env } }
      )
      // WS0-4a: tightened from `.not.toBe(0)` — "Unsupported phase: ..." is a plain
      // `Error` (no `.code`), so the generic translation always yields exactly 1.
      // Measured via direct subprocess replay of this exact fixture (WS0-4a).
      expect(result.status).toBe(1)
      expect(existsSync(join(runDir, 'task.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('exits non-zero when phase and feature args are omitted — main guard fires', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs'],
      { cwd: SKILL_ROOT, timeout: NODE_TIMEOUT_MS, env: { ...process.env } }
    )
    expect(result.status).toBe(1)
  })

  it('post-validates an on-disk draft on resume — does not re-emit a manifest', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runphase-resume-smoke-'))
    try {

    const draftDir = join(runDir, 'drafts')
    const contextDir = join(runDir, 'context')
    const evalDir = join(runDir, 'eval')
    mkdirSync(draftDir, { recursive: true })
    mkdirSync(contextDir, { recursive: true })
    mkdirSync(evalDir, { recursive: true })

    const minimalDraft = `# QA Plan — phase4a\n\n## Phase 4a Subcategory Draft\n\n### Sample Subcategory\n- <P1> Sample scenario\n  - **Action:** Open the dossier from a Library card.\n  - **Expected:** Dossier renders with all panels.\n\n## Explicit Exclusions\n\n1. Out-of-scope item one\n`

    writeFileSync(join(draftDir, 'qa_plan_phase4a_r1.md'), minimalDraft)
    // runSingleAgent reads <runDir>/phase4a_output_r1.md — write it too so the
    // resume short-circuit fires instead of writing a spawn manifest.
    writeFileSync(join(runDir, 'phase4a_output_r1.md'), minimalDraft)
    // artifact_lookup is needed for phase4a prerequisites
    writeFileSync(join(contextDir, 'artifact_lookup_TEST-RESUME-1.md'), '# artifact lookup\n')

    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: 'TEST-RESUME-1',
      primary_feature_id: 'TEST-RESUME-1',
      run_key: 'smoke-1',
      overall_status: 'in_progress',
      current_phase: 'phase_3_coverage_mapping',
      report_state: 'DRAFT_EXISTS',
      selected_mode: 'auto',
      requested_source_families: ['jira'],
      completed_source_families: ['jira'],
      has_supporting_artifacts: false,
      spawn_plan: [],
      artifacts: {},
      latest_draft_version: null,
      latest_draft_path: 'drafts/qa_plan_phase4a_r1.md',
      latest_draft_phase: 'phase4a',
      latest_review_version: null,
      latest_validation_version: null,
      phase4a_round: 0,
      phase4b_round: 0,
      phase5a_round: 0,
      phase5b_round: 0,
      phase6_round: 0,
      phase4a_disk_round: 0,
      phase4b_disk_round: 0,
      phase5a_disk_round: 0,
      phase5b_disk_round: 0,
      phase6_disk_round: 0,
      return_to_phase: null,
      rerun_active_for_phase: '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: 'smoke-1',
      blocking_issues: [],
      advisories: [],
      bypass_audit_log: [],
      spawn_history: [],
      updated_at: new Date().toISOString(),
    }, null, 2))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', 'TEST-RESUME-1', runDir],
      {
        cwd: SKILL_ROOT,
        timeout: 30_000,
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
      }
    )

    // Whether validation succeeds or fails on the minimal draft, the resume loop
    // signature is "manifest emitted" — assert it is NOT in stdout.
    const stdout = String(result.stdout || '')
    expect(stdout).not.toMatch(/SPAWN_MANIFEST:/)

    // No phantom r2 should be created.
    const draftsAfter = readdirSync(draftDir)
    expect(draftsAfter).not.toContain('qa_plan_phase4a_r2.md')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
