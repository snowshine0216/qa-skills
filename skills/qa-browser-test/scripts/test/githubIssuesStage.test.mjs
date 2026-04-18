import { describe, it, expect } from 'vitest'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGithubIssuesStage } from '../lib/githubIssuesStage.mjs'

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
  '## 2. Second',
  '<!-- suggestion-meta',
  'category: reliability',
  'severity: significant',
  'suggested_issue_title: Fix second',
  '-->',
  '**Finding:** f2',
  '',
].join('\n')

describe('runGithubIssuesStage', () => {
  it('writes github_issues_filed.json with the selected issues (dry run)', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'all',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed.filed).toHaveLength(2)
    expect(filed.failed).toEqual([])
    await rm(runDir, { recursive: true, force: true })
  })

  it('skips gracefully when improvement_suggestions.md is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'all',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed).toEqual({ filed: [], failed: [], skipped: 'no-suggestions' })
    await rm(runDir, { recursive: true, force: true })
  })

  it('skips when selection is "none"', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'github-stage-'))
    await writeFile(join(runDir, 'improvement_suggestions.md'), suggestions, 'utf8')
    await runGithubIssuesStage({
      runId: 'R1',
      runDir,
      selectionInput: 'none',
      dryRun: true,
    })
    const filed = JSON.parse(await readFile(join(runDir, 'github_issues_filed.json'), 'utf8'))
    expect(filed).toEqual({ filed: [], failed: [], skipped: 'user-declined' })
    await rm(runDir, { recursive: true, force: true })
  })
})
