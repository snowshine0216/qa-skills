import { describe, it, expect, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyEvalFixtureIssueFilter,
  isPhase3ResumeAfterDispatch,
  logBypassEntries,
  runValidations,
  seedOutputDraftCopy,
  writeXmindmarkCompanion,
} from '../lib/runPhase.mjs'
import { defaultRun } from '../lib/workflowState.mjs'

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
        .rejects.toThrow(/phase4a subcategory draft validation failed: missing top layer/)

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
  it('first run: writes qa_plan_final.xmindmark and appends section to finalization record', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmindmark-companion-test-'))
    try {
      const finalPath = join(runDir, 'qa_plan_final.md')
      const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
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
      const recordContent = readFileSync(recordPath, 'utf8')
      expect(recordContent).toContain('## XMindMark companion')
      expect(recordContent).toContain('markxmind.js.org')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('re-run: archives existing xmindmark then writes a fresh one', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmindmark-companion-rerun-'))
    try {
      const finalPath = join(runDir, 'qa_plan_final.md')
      const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
      const recordPath = join(runDir, 'finalization_record.md')
      const archiveTimestamp = '20260427T130000'

      writeFileSync(finalPath, '# Updated Plan\n\n## New Section\n', 'utf8')
      writeFileSync(xmindmarkPath, 'old xmindmark content', 'utf8')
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
      expect(existsSync(xmindmarkPath)).toBe(true)
      expect(readFileSync(xmindmarkPath, 'utf8')).toContain('Updated Plan')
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
