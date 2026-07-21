import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyEvalFixtureIssueFilter } from '../lib/spawn/evalFixtureIssueFilter.mjs'
import { countLedgerRows } from '../lib/spine/coverageLedgerMapping.mjs'
import { handleWikiInjectionResult } from '../lib/cli/phaseDispatch.mjs'
import { isPhase3ResumeAfterDispatch } from '../lib/postValidate/postValidatePhase3.mjs'
import { logBypassEntries } from '../lib/postValidate/postValidatePhase5a.mjs'
import { OrchestratorMaxAttemptsError, resolveMaxAttemptsCeiling, runSpawnPhase } from '../lib/spawn/runSpawnPhase.mjs'
import { runValidations } from '../lib/postValidate/validationRunner.mjs'
import { seedOutputDraftCopy } from '../lib/draftPaths/draftPathResolver.mjs'
import { selectPromotionSource } from '../lib/final/phase7PlanPromotion.mjs'
import { writePhase4aBreakdown } from '../lib/promptDrafting/phase4aBreakdown.mjs'
import { writeXmindmarkCompanion } from '../lib/final/xmindmarkCompanion.mjs'
import { readdirSync } from 'node:fs'
import { defaultRun } from '../lib/workflowState/workflowStateDefaults.mjs'
import { OrchestratorSpawnSignal } from '../lib/spawnAgents.mjs'

// Merged from the colocated lib/runPhase.test.mjs (directory-restructure stage
// 1, commit 3). Mocks the spawn module so 'runPhaseCli — OrchestratorSpawnSignal
// outer catch' below (the merged-in describe block, at the end of this file)
// can force runSourceFamilyAgents to throw and observe the outer-catch
// behavior. Kept scoped to that one describe block's needs — every other
// describe in this file uses the real spawnAgents.mjs.
vi.mock('../lib/spawnAgents.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    // runSourceFamilyAgents is overridden per-test via vi.spyOn()
  }
})

describe('handleWikiInjectionResult — pending state', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('emits SPAWN_MANIFEST and exits 0 when result.pending is true', async () => {
    const writes = []
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      writes.push(String(chunk))
      return true
    })
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {})

    await handleWikiInjectionResult(
      { pending: true, manifestPath: '/fake/spawn_manifest_compile.json', llmOutputFile: '/fake/llm_output.md' },
      { featureId: 'BCDA-9155' }
    )

    expect(writes.some(w => w.includes('SPAWN_MANIFEST: /fake/spawn_manifest_compile.json'))).toBe(true)
    expect(exitSpy).toHaveBeenCalledWith(0)
  })
})

describe('runValidations', () => {
  it('writes post_validation.json with every validator result and throws first failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runPhase-test-'))
    try {
      const checks = [
        { label: 'phase4a round progression', result: { ok: true, failures: [], warnings: [] } },
        { label: 'phase4a subcategory draft', result: { ok: false, failures: ['missing top layer'], warnings: [] } },
        { label: 'phase4a draft', result: { ok: false, failures: ['banned phrase'], warnings: [] } },
      ]
      await expect(runValidations('phase4a', runDir, checks))
        .rejects.toThrow(/HALT_REASON: validation-failed[\s\S]*phase4a subcategory draft: missing top layer/)

      const record = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(record.ok).toBe(false)
      expect(record.validators).toEqual([
        { name: 'phase4a_round_progression', ok: true, failures: [] },
        { name: 'phase4a_subcategory_draft', ok: false, failures: ['missing top layer'] },
        { name: 'phase4a_draft', ok: false, failures: ['banned phrase'] },
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes ok=true record and does not throw when all checks pass', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runPhase-test-'))
    try {
      const checks = [
        { label: 'phase4a subcategory draft', result: { ok: true, failures: [], warnings: [] } },
      ]
      await runValidations('phase4a', runDir, checks)
      const record = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(record.ok).toBe(true)
      expect(record.validators[0].ok).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('isPhase3ResumeAfterDispatch', () => {
  it('returns false when phase3_output.md is absent (first invocation, needs scaffold)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-check-'))
    try {
      expect(await isPhase3ResumeAfterDispatch(runDir)).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('returns true when phase3_output.md exists (resume after subagent; skip scaffold)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase3-resume-check-'))
    try {
      writeFileSync(join(runDir, 'phase3_output.md'), 'phase3 complete\n', 'utf8')
      expect(await isPhase3ResumeAfterDispatch(runDir)).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('logBypassEntries', () => {
  it('logs bypass-review entries from review delta content', () => {
    const run = defaultRun('test-run')
    const reviewDeltaContent = `
## Advisory Findings Resolution

- AF-1 | i18n advisory inapplicable | bypass-review | alice | AI hallucination flag on scope-correct content
- AF-2 | coverage gap | accepted-risk | low-priority error path
`
    logBypassEntries(run, 'phase5a', reviewDeltaContent)

    expect(run.bypass_audit_log).toHaveLength(1)
    expect(run.bypass_audit_log[0].finding_id).toBe('AF-1')
    expect(run.bypass_audit_log[0].phase_id).toBe('phase5a')
    expect(run.bypass_audit_log[0].reviewer_id).toBe('alice')
    expect(run.bypass_audit_log[0].reason).toBe('AI hallucination flag on scope-correct content')
  })

  it('does nothing when content has no bypass-review entries', () => {
    const run = defaultRun('test-run')
    logBypassEntries(run, 'phase5a', '## Advisory Findings Resolution\n- AF-1 | desc | accepted-risk')
    expect(run.bypass_audit_log).toHaveLength(0)
  })

  it('does nothing when run is null', () => {
    expect(() => logBypassEntries(null, 'phase5a', '## Advisory Findings Resolution\n- none')).not.toThrow()
  })
})

describe('applyEvalFixtureIssueFilter', () => {
  it('strips defect sections and defect-shaped rows in eval fixture mode', () => {
    const content = `# Jira Related Issues: FEAT-1

## Related Stories

| Key | Issue Type | Summary |
| --- | --- | --- |
| FEAT-100 | Story | Keep me |
| FEAT-101 | Defect | Remove me |

- related issue: FEAT-102 | issuetype: Defect | remove me too

## Open Defects (To Do Status)

### BCIN-123 — Spinner loops forever (To Do, Dev)
**Description**: Broken.

## Customer Notes

- Keep this section.
`

    const filtered = applyEvalFixtureIssueFilter(content, {
      EVAL_FIXTURE_MODE: '1',
    })

    expect(filtered).toContain('| FEAT-100 | Story | Keep me |')
    expect(filtered).not.toContain('| FEAT-101 | Defect | Remove me |')
    expect(filtered).not.toContain('issuetype: Defect')
    expect(filtered).not.toContain('Open Defects')
    expect(filtered).not.toContain('BCIN-123')
    expect(filtered).toContain('Customer Notes')
  })

  it('is a no-op when EVAL_FIXTURE_MODE is unset', () => {
    const content = `## Open Defects
### BCIN-123 — Spinner loops forever (To Do, Dev)
- related issue: FEAT-102 | issuetype: Defect | still present
`

    expect(applyEvalFixtureIssueFilter(content, {})).toBe(content)
  })
})

describe('seedOutputDraftCopy', () => {
  it('copies the previous draft into the new round path without overwriting existing output', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'seed-draft-test-'))
    try {
      const draftsDir = join(runDir, 'drafts')
      mkdirSync(draftsDir, { recursive: true })
      const inputPath = join(draftsDir, 'qa_plan_phase4b_r1.md')
      const outputPath = join(draftsDir, 'qa_plan_phase4b_r2.md')
      writeFileSync(inputPath, '# original\n', 'utf8')

      await seedOutputDraftCopy({ inputDraftPath: inputPath, outputDraftPath: outputPath })
      expect(existsSync(outputPath)).toBe(true)
      expect(readFileSync(outputPath, 'utf8')).toBe('# original\n')

      writeFileSync(outputPath, '# edited\n', 'utf8')
      await seedOutputDraftCopy({ inputDraftPath: inputPath, outputDraftPath: outputPath })
      expect(readFileSync(outputPath, 'utf8')).toBe('# edited\n')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('writeXmindmarkCompanion', () => {
  it('first run: writes qa_plan_final.xmindmark and qa_plan_final.xmind, appends section to finalization record', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmindmark-companion-test-'))
    try {
      const finalPath = join(runDir, 'qa_plan_final.md')
      const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
      const xmindPath = join(runDir, 'qa_plan_final.xmind')
      const recordPath = join(runDir, 'finalization_record.md')

      writeFileSync(finalPath, '# My Plan\n\n## Section One\n\n- item\n', 'utf8')
      writeFileSync(recordPath, '# Finalization Record\n', 'utf8')

      const result = await writeXmindmarkCompanion(
        xmindmarkPath,
        finalPath,
        recordPath,
        '20260427T120000',
        runDir
      )

      expect(result).toBe(true)
      expect(existsSync(xmindmarkPath)).toBe(true)
      const xmindmarkContent = readFileSync(xmindmarkPath, 'utf8')
      expect(xmindmarkContent).toContain('My Plan')
      // .xmind binary file should also be written (ZIP magic bytes PK)
      expect(existsSync(xmindPath)).toBe(true)
      const xmindBuf = readFileSync(xmindPath)
      expect(xmindBuf[0]).toBe(0x50)
      expect(xmindBuf[1]).toBe(0x4b)
      const recordContent = readFileSync(recordPath, 'utf8')
      expect(recordContent).toContain('## XMindMark companion')
      expect(recordContent).toContain('qa_plan_final.xmind')
      expect(recordContent).toContain('markxmind.js.org')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('re-run: archives existing .xmindmark and .xmind then writes fresh ones', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmindmark-companion-rerun-'))
    try {
      const finalPath = join(runDir, 'qa_plan_final.md')
      const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
      const xmindPath = join(runDir, 'qa_plan_final.xmind')
      const recordPath = join(runDir, 'finalization_record.md')
      const archiveTimestamp = '20260427T130000'

      writeFileSync(finalPath, '# Updated Plan\n\n## New Section\n', 'utf8')
      writeFileSync(xmindmarkPath, 'old xmindmark content', 'utf8')
      writeFileSync(xmindPath, 'old xmind content', 'utf8')
      writeFileSync(recordPath, '# Finalization Record\n', 'utf8')

      const result = await writeXmindmarkCompanion(
        xmindmarkPath,
        finalPath,
        recordPath,
        archiveTimestamp,
        runDir
      )

      expect(result).toBe(true)
      const archivePath = join(runDir, `qa_plan_final_${archiveTimestamp}.xmindmark`)
      expect(existsSync(archivePath)).toBe(true)
      expect(readFileSync(archivePath, 'utf8')).toBe('old xmindmark content')
      const xmindArchivePath = join(runDir, `qa_plan_final_${archiveTimestamp}.xmind`)
      expect(existsSync(xmindArchivePath)).toBe(true)
      expect(readFileSync(xmindArchivePath, 'utf8')).toBe('old xmind content')
      expect(existsSync(xmindmarkPath)).toBe(true)
      expect(readFileSync(xmindmarkPath, 'utf8')).toContain('Updated Plan')
      expect(existsSync(xmindPath)).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('error path: returns false and logs XMINDMARK_CONVERT_FAILED when finalPath is missing', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmindmark-companion-error-'))
    try {
      const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
      const recordPath = join(runDir, 'finalization_record.md')
      writeFileSync(recordPath, '# Finalization Record\n', 'utf8')
      // finalPath intentionally does NOT exist — readFile will throw ENOENT

      const consoleSpy = vi.spyOn(console, 'log')
      try {
        const result = await writeXmindmarkCompanion(
          xmindmarkPath,
          join(runDir, 'nonexistent_qa_plan_final.md'),
          recordPath,
          '20260427T140000',
          runDir
        )

        expect(result).toBe(false)
        expect(existsSync(xmindmarkPath)).toBe(false)
        const calls = consoleSpy.mock.calls.map(c => c[0])
        expect(calls.some(msg => typeof msg === 'string' && msg.startsWith('XMINDMARK_CONVERT_FAILED:'))).toBe(true)
      } finally {
        consoleSpy.mockRestore()
      }
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('countLedgerRows', () => {
  it('counts only real 5-cell scenario rows, excluding stray short lines (mirrors extractScenarioRows minCells=5)', () => {
    const content = `# Coverage Ledger

## Scenario Mapping Table
| scenario id | mapped candidate | mapped capability | recommended section | priority |
| --- | --- | --- | --- | --- |
| S1 | C1 | Open dashboard | EndToEnd | P1 |
| S2 | C2 | Save draft | EndToEnd | P1 |
- note
| stray | short |

## Coverage Distribution Summary
- candidate_count: 2
`
    // Only S1 and S2 have >= 5 cells; the "- note" bullet (1 cell) and the
    // 2-cell "| stray | short |" row are stray malformed lines that must
    // NOT be counted, per extractScenarioRows' minCells=5 filter
    // (qaPlanValidators.mjs:228-254).
    expect(countLedgerRows(content)).toBe(2)
  })
})

describe('resolveMaxAttemptsCeiling', () => {
  it('defaults to 5 when unset', () => {
    expect(resolveMaxAttemptsCeiling({})).toBe(5)
  })
  it('parses a numeric value', () => {
    expect(resolveMaxAttemptsCeiling({ FQPO_PHASE_MAX_ATTEMPTS: '2' })).toBe(2)
  })
  it('returns 0 to disable the guard', () => {
    expect(resolveMaxAttemptsCeiling({ FQPO_PHASE_MAX_ATTEMPTS: '0' })).toBe(0)
  })
  it('falls back to 5 on empty string', () => {
    expect(resolveMaxAttemptsCeiling({ FQPO_PHASE_MAX_ATTEMPTS: '   ' })).toBe(5)
  })
  it('falls back to 5 on a non-numeric value', () => {
    expect(resolveMaxAttemptsCeiling({ FQPO_PHASE_MAX_ATTEMPTS: 'notanumber' })).toBe(5)
  })
})

describe('OrchestratorMaxAttemptsError', () => {
  it('exposes phaseId, ceiling, featureId and includes dynamic run-dir pointer in message', () => {
    const err = new OrchestratorMaxAttemptsError('phase4a', 5, 'TEST-999')
    expect(err.phaseId).toBe('phase4a')
    expect(err.ceiling).toBe(5)
    expect(err.featureId).toBe('TEST-999')
    expect(err.message).toContain('phase4a')
    expect(err.message).toContain('5')
    expect(err.message).toContain('TEST-999')
    expect(err.message).toContain('problems_log.md')
    expect(err).toBeInstanceOf(Error)
  })
})

function buildSpawnPhaseFixture(phaseId, taskOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), `runspawn-${phaseId}-`))
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })

  const baseTask = {
    feature_id: 'TEST-1',
    primary_feature_id: 'TEST-1',
    run_key: 'guard-1',
    overall_status: 'in_progress',
    current_phase: 'phase_3_coverage_mapping',
    report_state: 'CONTEXT_ONLY',
    selected_mode: 'auto',
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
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
    phase4a_attempts: 0,
    phase4b_attempts: 0,
    phase5a_attempts: 0,
    phase5b_attempts: 0,
    phase6_attempts: 0,
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...taskOverrides,
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(baseTask, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'guard-1',
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))
  return runDir
}

async function callSpawnPhase(runDir, phaseId) {
  try {
    await runSpawnPhase('TEST-1', runDir, phaseId)
  } catch (err) {
    // Re-throw only the guardrail error; swallow everything else
    // (OrchestratorSpawnSignal, prerequisite errors, prompt-build failures, etc.)
    // because callSpawnPhase is used solely to drive attempt-counter increments.
    if (err instanceof OrchestratorMaxAttemptsError) throw err
  }
}

async function withEnvOverride(overrides, fn) {
  const previous = {}
  for (const [k, v] of Object.entries(overrides)) {
    previous[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = String(v)
  }
  try {
    await fn()
  } finally {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

describe('runSpawnPhase — max-attempts guardrail', () => {
  it('5 successive calls increment phase4a_attempts to 5 without throwing', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a')
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: undefined }, async () => {
        for (let i = 0; i < 5; i++) {
          await callSpawnPhase(runDir, 'phase4a')
        }
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(5)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('6th call throws OrchestratorMaxAttemptsError with phase id and ceiling in message', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a', { phase4a_attempts: 5 })
    try {
      let caught = null
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: undefined }, async () => {
        try {
          await runSpawnPhase('TEST-1', runDir, 'phase4a')
        } catch (err) {
          caught = err
        }
      })
      expect(caught).toBeInstanceOf(OrchestratorMaxAttemptsError)
      expect(caught.phaseId).toBe('phase4a')
      expect(caught.ceiling).toBe(5)
      expect(caught.message).toContain('phase4a')
      expect(caught.message).toContain('5')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase advance resets phase4a_attempts to 0 (early-return branch)', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a', {
      current_phase: 'phase_4b_top_category_draft',
      phase4a_attempts: 3,
    })
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
        await runSpawnPhase('TEST-1', runDir, 'phase4a')
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('FQPO_PHASE_MAX_ATTEMPTS=2 lowers the ceiling so the 3rd call throws', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a')
    try {
      let caught = null
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: '2' }, async () => {
        await callSpawnPhase(runDir, 'phase4a')
        await callSpawnPhase(runDir, 'phase4a')
        try {
          await runSpawnPhase('TEST-1', runDir, 'phase4a')
        } catch (err) {
          caught = err
        }
      })
      expect(caught).toBeInstanceOf(OrchestratorMaxAttemptsError)
      expect(caught.ceiling).toBe(2)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('FQPO_PHASE_MAX_ATTEMPTS=0 disables the guardrail (100 calls still do not throw)', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a')
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: '0' }, async () => {
        for (let i = 0; i < 100; i++) {
          await callSpawnPhase(runDir, 'phase4a')
        }
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(100)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('FQPO_PHASE_MAX_ATTEMPTS="" (empty string) falls back to default ceiling of 5', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a', { phase4a_attempts: 5 })
    try {
      let caught
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: '' }, async () => {
        try {
          await callSpawnPhase(runDir, 'phase4a')
        } catch (err) {
          caught = err
        }
      })
      expect(caught).toBeInstanceOf(OrchestratorMaxAttemptsError)
      expect(caught.ceiling).toBe(5)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('FQPO_PHASE_MAX_ATTEMPTS=notanumber falls back to default ceiling of 5', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a', { phase4a_attempts: 5 })
    try {
      let caught
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: 'notanumber' }, async () => {
        try {
          await callSpawnPhase(runDir, 'phase4a')
        } catch (err) {
          caught = err
        }
      })
      expect(caught).toBeInstanceOf(OrchestratorMaxAttemptsError)
      expect(caught.ceiling).toBe(5)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Defect A: a cached-output resume entry (post-validation, no real spawn) must
  // NOT consume an attempt — otherwise every completed round costs 2 attempts and
  // a 3-round loop is unreachable under the default ceiling of 5.
  it('does not increment attempts when the round output is already cached (no real spawn)', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a', { phase4a_attempts: 2 })
    try {
      // Pre-seed the round-1 agent output so runSingleAgent returns cached (no OrchestratorSpawnSignal).
      writeFileSync(join(runDir, 'phase4a_output_r1.md'), '# cached round-1 output', 'utf8')
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: undefined }, async () => {
        await callSpawnPhase(runDir, 'phase4a')
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(2)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('increments attempts on a real spawn entry (no cached output present)', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a', { phase4a_attempts: 2 })
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: undefined }, async () => {
        await callSpawnPhase(runDir, 'phase4a')
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(3)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('writePhase4aBreakdown', () => {
  const FIXTURE_DRAFT = `Feature QA Plan (FEAT-TEST)

- Login
    * <P1> Valid credentials allow sign-in
        - Open login page
            - Enter valid credentials
                - Dashboard loads
    * <P2> Invalid password shows error
        - Open login page
            - Enter invalid password
                - Error message appears
- Settings
    * <P1> User can update profile
        - Open settings page
            - Edit display name
                - Save changes
`

  it('phase4a writes phase4a_subcategory_breakdown.json to runDir with correct structure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'write-breakdown-test-'))
    try {
      // Set up minimal state (task.json) so loadState succeeds
      writeFileSync(
        join(runDir, 'task.json'),
        JSON.stringify({ feature_id: 'FEAT-TEST', run_key: 'rk-1' }),
        'utf8'
      )
      // Write the phase4a draft
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), FIXTURE_DRAFT, 'utf8')

      await writePhase4aBreakdown('FEAT-TEST', runDir, 60000)

      const outPath = join(runDir, 'phase4a_subcategory_breakdown.json')
      expect(existsSync(outPath)).toBe(true)

      const rows = JSON.parse(readFileSync(outPath, 'utf8'))
      expect(rows).toHaveLength(2)
      expect(rows[0].subcategory).toBe('Login')
      expect(rows[0].scenario_count).toBe(2)
      expect(rows[1].subcategory).toBe('Settings')
      expect(rows[1].scenario_count).toBe(1)

      const sum = rows.reduce((acc, r) => acc + r.estimated_duration_ms, 0)
      expect(sum).toBe(60000)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does not write the file when the draft is missing', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'write-breakdown-no-draft-'))
    try {
      writeFileSync(
        join(runDir, 'task.json'),
        JSON.stringify({ feature_id: 'FEAT-TEST', run_key: 'rk-1' }),
        'utf8'
      )
      // No drafts directory — no draft file
      await writePhase4aBreakdown('FEAT-TEST', runDir, 60000)
      expect(existsSync(join(runDir, 'phase4a_subcategory_breakdown.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Defect B — validation failure re-spawns instead of re-validating cached output
// ─────────────────────────────────────────────────────────────────────────────

describe('runValidations — validation-failure repair protocol (Defect B)', () => {
  function makeRunDir() {
    const runDir = mkdtempSync(join(tmpdir(), 'runvalidations-defectb-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'FEAT-B', phase5a_round: 0 }), 'utf8')
    return runDir
  }

  it('archives the failed round output file to a .rejected suffix so the next resume re-spawns', async () => {
    const runDir = makeRunDir()
    try {
      // The round-numbered agent output produced by the just-completed (failed) spawn.
      const outputFile = join(runDir, 'phase5a_review_output_r1.md')
      writeFileSync(outputFile, '# stale review output', 'utf8')

      let threw = false
      try {
        await runValidations('phase5a', runDir, [
          { label: 'always fails', result: { ok: false, failures: ['boom'] } },
        ], { failedOutputFile: outputFile })
      } catch { threw = true }

      expect(threw).toBe(true)
      // Original cached output is gone (renamed), so readExistingOutputIfReady returns null next resume.
      expect(existsSync(outputFile)).toBe(false)
      const rejected = readdirSync(runDir).filter((n) => n.startsWith('phase5a_review_output_r1.md.rejected'))
      expect(rejected.length).toBe(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes <phaseId>_round_feedback.md that prependRoundFeedback consumes on the next spawn', async () => {
    const runDir = makeRunDir()
    try {
      const outputFile = join(runDir, 'phase5a_review_output_r1.md')
      writeFileSync(outputFile, '# stale', 'utf8')
      try {
        await runValidations('phase5a', runDir, [
          { label: 'missing section', result: { ok: false, failures: ['section X absent'] } },
        ], { failedOutputFile: outputFile })
      } catch { /* expected halt */ }
      const feedbackPath = join(runDir, 'context', 'phase5a_round_feedback.md')
      expect(existsSync(feedbackPath)).toBe(true)
      expect(readFileSync(feedbackPath, 'utf8')).toContain('section X absent')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('still throws and writes validator feedback when no failedOutputFile is supplied (back-compat)', async () => {
    const runDir = makeRunDir()
    try {
      let threw = false
      try {
        await runValidations('phase4a', runDir, [
          { label: 'always fails', result: { ok: false, failures: ['boom'] } },
        ])
      } catch { threw = true }
      expect(threw).toBe(true)
      expect(existsSync(join(runDir, 'halt_phase4a.md'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Defect C — selectPromotionSource fallback recovers the phase4_5 draft
// ─────────────────────────────────────────────────────────────────────────────

describe('selectPromotionSource — phase4_5 fallback (Defect C)', () => {
  it('promotes the phase4_5 draft (not the older phase4b draft) when task.json is lost', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'select-promo-phase45-'))
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    try {
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# 4b', 'utf8')
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), '# 4.5', 'utf8')
      // task=null forces the phase-scan fallback (task.json lost).
      const source = await selectPromotionSource(runDir, null)
      expect(source).toBe(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Merged from the colocated lib/runPhase.test.mjs (directory-restructure
// stage 1, commit 3). Tests the OrchestratorSpawnSignal propagation through
// runPhaseCli's outer catch: mocks runSourceFamilyAgents (the spawn function,
// mocked via the vi.mock('../lib/spawnAgents.mjs', ...) declared above) to
// throw OrchestratorSpawnSignal, then spies on process.stdout.write and
// process.exit to verify the catch handler behavior.
// ─────────────────────────────────────────────────────────────────────────────

describe('runPhaseCli — OrchestratorSpawnSignal outer catch', () => {
  let exitSpy
  let stdoutSpy

  beforeEach(() => {
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      // Prevent actual process exit; throw so async chain stops
      throw new Error('process.exit called')
    })
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('emits SPAWN_MANIFEST to stdout and calls process.exit(0) when OrchestratorSpawnSignal is thrown', async () => {
    // Import the module under test (the proxy re-export, for mock isolation)
    // and the spawn module (mocked above).
    const { runPhaseCli } = await import('./runPhase.mjs')
    const spawnModule = await import('../lib/spawnAgents.mjs')

    // Make the spawn function throw OrchestratorSpawnSignal with a known manifest path
    const testManifestPath = '/tmp/test-orch-manifest.json'
    vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockRejectedValue(
      new OrchestratorSpawnSignal(testManifestPath)
    )

    // Use a fresh temp dir so the max-attempts counter starts at 0 every run.
    // A fixed path (/tmp/test-rundir) accumulates phase1_attempts across runs and
    // triggers the guardrail after 5 invocations.
    const runDir = mkdtempSync(join(tmpdir(), 'orch-spawn-test-'))
    try {
      // runPhaseCli will call process.exit — we mock it to throw so the test can catch it
      await expect(
        runPhaseCli(['phase1', 'TEST-123', runDir])
      ).rejects.toThrow('process.exit called')

      // Verify the signal was emitted to stdout
      const writeCalls = stdoutSpy.mock.calls.map((c) => c[0])
      expect(writeCalls.some((s) => s === `SPAWN_MANIFEST: ${testManifestPath}\n`)).toBe(true)

      // Verify process.exit(0) was called — not exit(1)
      expect(exitSpy).toHaveBeenCalledWith(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Batch-8 step 22 — characterization tests for signal propagation through
// repairPoisonedCacheOnError, written BEFORE any catch-block extraction (the
// batch-8 brief's mandatory ordering: "Add characterization tests for signal
// propagation BEFORE moving any catch block"). repairPoisonedCacheOnError
// wraps spawnPhase4aShards/spawnPhase4cAgents to repair a POISONED CACHED
// spawn result (see its own header comment above its definition in
// ../lib/runPhase.mjs) — but a fresh OrchestratorSpawnSignal or an
// already-decided OrchestratorMaxAttemptsError must pass through completely
// untouched even when cachedResume looks true, because re-wrapping either
// would double-count an attempt or convert a real spawn dispatch into a false
// "poisoned cache" repair. This is exactly the class of bug a moved/re-nested
// catch could introduce silently, per this project's playbook. Reuses the
// candidate-draft fixture from runPhase.poisonCacheRepair.test.mjs (two
// near-identical scenarios -> one compress group "g0").
// ─────────────────────────────────────────────────────────────────────────────

const SIGNAL_BYPASS_CANDIDATE_DRAFT = [
  '- Sorting', '    - Ascending',
  '        - <P1> sort ascending — currency',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type-rows = currency',
  '            - open and sort',
  '        - <P1> sort ascending — date',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type-rows = date',
  '            - open and sort',
  '',
].join('\n')

function buildSignalBypassFixture(featureId, { cachedOutput = null, phase4c_attempts = 3 } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase4c-signal-bypass-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), SIGNAL_BYPASS_CANDIDATE_DRAFT)
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), '# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n')
  if (cachedOutput !== null) {
    writeFileSync(join(runDir, 'compress_group_g0_r1.json'), cachedOutput)
  }
  const task = {
    feature_id: featureId,
    current_phase: 'phase_4a_subcategory_draft',
    overall_status: 'in_progress',
    compress_groups: [{ gid: 'g0', members: ['<P1> sort ascending — currency', '<P1> sort ascending — date'] }],
    phase4c_attempts,
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ updated_at: new Date().toISOString() }, null, 2))
  return runDir
}

describe('repairPoisonedCacheOnError — OrchestratorSpawnSignal/OrchestratorMaxAttemptsError bypass (characterization, pre-extraction)', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('a fresh OrchestratorSpawnSignal thrown over a cachedResume=true entry passes through untouched: no archive, no attempt increment, no round feedback', async () => {
    const featureId = 'TEST-SIGNAL-BYPASS-1'
    // Non-empty cached output -> isCachedOutputResume(...) reports true, so the
    // OUTER attempt increment in runSpawnPhase is skipped and any repair inside
    // repairPoisonedCacheOnError would be the ONLY thing that could increment.
    const runDir = buildSignalBypassFixture(featureId, { cachedOutput: '{"disposition":"keep-separate"}' })
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
        const spawnModule = await import('../lib/spawnAgents.mjs')
        const testManifestPath = '/fake/signal-bypass-manifest.json'
        vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockRejectedValue(
          new OrchestratorSpawnSignal(testManifestPath)
        )

        let caught = null
        try {
          await runSpawnPhase(featureId, runDir, 'phase4c')
        } catch (err) {
          caught = err
        }

        expect(caught).toBeInstanceOf(OrchestratorSpawnSignal)
        expect(caught.manifestPath).toBe(testManifestPath)
      })

      // No repair side effects: the cached file was NOT archived...
      expect(existsSync(join(runDir, 'compress_group_g0_r1.json'))).toBe(true)
      expect(readdirSync(runDir).filter((n) => n.startsWith('compress_group_g0_r1.json.rejected-')).length).toBe(0)
      // ...no attempt was consumed by the repair path (cachedResume=true already
      // skipped the outer increment; the catch must not add its own)...
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4c_attempts).toBe(3)
      // ...and no round feedback was written (nothing to repair).
      expect(existsSync(join(runDir, 'context', 'phase4c_round_feedback.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('an OrchestratorMaxAttemptsError thrown over a cachedResume=true entry passes through untouched (not re-wrapped, no repair side effects)', async () => {
    const featureId = 'TEST-SIGNAL-BYPASS-2'
    const runDir = buildSignalBypassFixture(featureId, { cachedOutput: '{"disposition":"keep-separate"}' })
    try {
      const innerError = new OrchestratorMaxAttemptsError('phase4c', 5, featureId)
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
        const spawnModule = await import('../lib/spawnAgents.mjs')
        vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockRejectedValue(innerError)

        let caught = null
        try {
          await runSpawnPhase(featureId, runDir, 'phase4c')
        } catch (err) {
          caught = err
        }

        // The EXACT same error instance, not a new wrapping OrchestratorMaxAttemptsError.
        expect(caught).toBe(innerError)
      })

      expect(existsSync(join(runDir, 'compress_group_g0_r1.json'))).toBe(true)
      expect(readdirSync(runDir).filter((n) => n.startsWith('compress_group_g0_r1.json.rejected-')).length).toBe(0)
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4c_attempts).toBe(3)
      expect(existsSync(join(runDir, 'context', 'phase4c_round_feedback.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a plain Error thrown over a cachedResume=true entry IS repaired (archived + attempt incremented + feedback written) and the ORIGINAL error is rethrown unmodified', async () => {
    const featureId = 'TEST-SIGNAL-BYPASS-3'
    const runDir = buildSignalBypassFixture(featureId, { cachedOutput: 'this is not json' })
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
        const spawnModule = await import('../lib/spawnAgents.mjs')
        vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockRejectedValue(new Error('PHASE_4C_AGENT_FAILED: boom'))

        let caught = null
        try {
          await runSpawnPhase(featureId, runDir, 'phase4c')
        } catch (err) {
          caught = err
        }

        expect(caught).not.toBeNull()
        expect(caught).not.toBeInstanceOf(OrchestratorSpawnSignal)
        expect(caught).not.toBeInstanceOf(OrchestratorMaxAttemptsError)
        expect(caught.message).toBe('PHASE_4C_AGENT_FAILED: boom')
      })

      // Repaired: archived, attempt incremented, feedback written.
      expect(existsSync(join(runDir, 'compress_group_g0_r1.json'))).toBe(false)
      expect(readdirSync(runDir).filter((n) => n.startsWith('compress_group_g0_r1.json.rejected-')).length).toBe(1)
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4c_attempts).toBe(4)
      expect(existsSync(join(runDir, 'context', 'phase4c_round_feedback.md'))).toBe(true)
      expect(readFileSync(join(runDir, 'context', 'phase4c_round_feedback.md'), 'utf8')).toContain('PHASE_4C_AGENT_FAILED: boom')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('end-to-end through runPhaseCli: a fresh OrchestratorSpawnSignal from the WRAPPED phase4c path still emits SPAWN_MANIFEST and exits 0 (both catch sites intact)', async () => {
    const featureId = 'TEST-SIGNAL-BYPASS-4'
    // No cached output -> cachedResume=false -> a genuinely fresh dispatch.
    const runDir = buildSignalBypassFixture(featureId, { cachedOutput: null, phase4c_attempts: 0 })
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called')
    })
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
        const { runPhaseCli } = await import('./runPhase.mjs')
        const spawnModule = await import('../lib/spawnAgents.mjs')
        const testManifestPath = '/fake/signal-bypass-e2e-manifest.json'
        vi.spyOn(spawnModule, 'runSourceFamilyAgents').mockRejectedValue(
          new OrchestratorSpawnSignal(testManifestPath)
        )

        await expect(
          runPhaseCli(['phase4c', featureId, runDir])
        ).rejects.toThrow('process.exit called')

        const writeCalls = stdoutSpy.mock.calls.map((c) => c[0])
        expect(writeCalls.some((s) => s === `SPAWN_MANIFEST: ${testManifestPath}\n`)).toBe(true)
        expect(exitSpy).toHaveBeenCalledWith(0)
      })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
