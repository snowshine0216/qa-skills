import { describe, it, expect } from 'vitest'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGithubIssuesStage, selectionForInput } from '../stageRunner.mjs'

const suggestions = [
  '# Improvements',
  '',
  '## 1. First',
  '<!-- suggestion-meta',
  'category: performance',
  'severity: minor',
  'suggested_issue_title: Fix first',
  '-->',
  '**Finding:** f1',
  '',
].join('\n')

describe('runGithubIssuesStage (shared)', () => {
  it('declines issue filing on closed non-interactive stdin unless an override was supplied', () => {
    expect(selectionForInput({ override: undefined, isTTY: false })).toBe('none')
    expect(selectionForInput({ override: 'all', isTTY: false })).toBe('all')
    expect(selectionForInput({ override: undefined, isTTY: true })).toBeNull()
  })

  it('writes github_issues_filed.json with selected issues (dry run)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'stage-runner-'))
    try {
      await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        runReportRelPath: 'output/demo/final_report.md',
        selectionInput: 'all',
        dryRun: true,
      })
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.filed).toHaveLength(1)
      expect(filed.filed[0].dryRunCommand).toMatch(/^gh issue create/)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('writes no-suggestions skip when improvement_suggestions.md is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'stage-runner-'))
    try {
      await runGithubIssuesStage({
        runId: 'R1',
        runDir,
        runReportRelPath: 'output/demo/final_report.md',
        selectionInput: 'all',
        dryRun: true,
      })
      const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
      expect(filed.skipped).toBe('no-suggestions')
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })

  it('requires runReportRelPath (no default)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'stage-runner-'))
    try {
      await expect(
        runGithubIssuesStage({ runId: 'R1', runDir, selectionInput: 'none', dryRun: true })
      ).rejects.toThrow(/runReportRelPath/)
    } finally {
      await rm(runDir, { recursive: true, force: true })
    }
  })
})
