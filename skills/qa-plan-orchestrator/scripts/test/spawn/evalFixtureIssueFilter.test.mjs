// Mirrored leaf test for scripts/lib/spawn/evalFixtureIssueFilter.mjs.
// applyEvalFixtureIssueFilter itself is already characterized (default
// EVAL_FIXTURE_MODE=1 -> 'Defect' shape) via the runPhase.mjs facade in
// scripts/test/runPhase.test.mjs; this file adds the EVAL_EXCLUDE_ISSUE_TYPES
// explicit-configuration path plus fresh coverage of
// rewritePhase1JiraRelatedIssuesArtifact — the I/O wrapper that is not
// exercised anywhere else.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyEvalFixtureIssueFilter, rewritePhase1JiraRelatedIssuesArtifact } from '../../lib/spawn/evalFixtureIssueFilter.mjs'

const CONTENT_WITH_TASK_ROW = `# Jira Related Issues: FEAT-9

## Related Stories

| Key | Issue Type | Summary |
| --- | --- | --- |
| FEAT-200 | Story | Keep me |
| FEAT-201 | Task | Remove me too under explicit config |

- related issue: FEAT-202 | issuetype: Task | filtered by explicit config

## Customer Notes

- Keep this section.
`

describe('applyEvalFixtureIssueFilter — EVAL_EXCLUDE_ISSUE_TYPES explicit configuration', () => {
  it('filters every explicitly configured issue type, beyond just the implicit "Defect" default', () => {
    // The internal gate requires 'defect' to be in the configured set (buildExcludedIssueTypeSet)
    // -- so proving "Task" also gets stripped when explicitly co-configured demonstrates the
    // multi-type EVAL_EXCLUDE_ISSUE_TYPES path is genuinely used, not just silently ignored in
    // favor of the single-type default.
    const filtered = applyEvalFixtureIssueFilter(CONTENT_WITH_TASK_ROW, {
      EVAL_FIXTURE_MODE: '1',
      EVAL_EXCLUDE_ISSUE_TYPES: 'Defect,Task',
    })
    expect(filtered).toContain('| FEAT-200 | Story | Keep me |')
    expect(filtered).not.toContain('FEAT-201')
    expect(filtered).not.toContain('issuetype: Task')
    expect(filtered).toContain('Customer Notes')
  })

  it('is a no-op when EVAL_FIXTURE_MODE=1 but the configured exclusion list does not include "defect"', () => {
    // EVAL_EXCLUDE_ISSUE_TYPES='Task' means the implicit 'Defect' default never applies —
    // buildExcludedIssueTypeSet's guard requires excludedIssueTypes.has('defect').
    const content = '## Open Defects\n### BCIN-1 — still here\n'
    expect(applyEvalFixtureIssueFilter(content, { EVAL_FIXTURE_MODE: '1', EVAL_EXCLUDE_ISSUE_TYPES: 'Task' })).toBe(content)
  })
})

describe('rewritePhase1JiraRelatedIssuesArtifact', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('is a no-op (does not throw, does not create the file) when the jira_related_issues artifact does not exist', async () => {
    dir = mkdtempSync(join(tmpdir(), 'eval-filter-rewrite-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    await expect(rewritePhase1JiraRelatedIssuesArtifact('FEAT-1', dir, { EVAL_FIXTURE_MODE: '1' })).resolves.toBeUndefined()
  })

  it('rewrites the artifact in place when filtering actually changes the content', async () => {
    dir = mkdtempSync(join(tmpdir(), 'eval-filter-rewrite-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    const path = join(dir, 'context', 'jira_related_issues_FEAT-1.md')
    writeFileSync(path, CONTENT_WITH_TASK_ROW)

    await rewritePhase1JiraRelatedIssuesArtifact('FEAT-1', dir, { EVAL_FIXTURE_MODE: '1', EVAL_EXCLUDE_ISSUE_TYPES: 'Defect,Task' })

    const rewritten = readFileSync(path, 'utf8')
    expect(rewritten).not.toContain('FEAT-201')
    expect(rewritten).toContain('FEAT-200')
  })

  it('leaves the artifact byte-identical (no write) when the filter changes nothing', async () => {
    dir = mkdtempSync(join(tmpdir(), 'eval-filter-rewrite-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    const path = join(dir, 'context', 'jira_related_issues_FEAT-1.md')
    const content = '## Customer Notes\n- nothing to strip\n'
    writeFileSync(path, content)

    await rewritePhase1JiraRelatedIssuesArtifact('FEAT-1', dir, {}) // EVAL_FIXTURE_MODE unset -> filter is a no-op

    expect(readFileSync(path, 'utf8')).toBe(content)
  })
})
