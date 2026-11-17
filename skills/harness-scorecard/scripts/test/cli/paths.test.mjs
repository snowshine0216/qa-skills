// jiraWriteAllowed: the preview guard is by path, not by variable. The schedule wrapper sets
// QA_SKILLS_MAIN_ROOT to the real root, so only a root that differs from the git-resolved primary
// checkout counts as a preview. Real git and real temp dirs; nothing is written.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { dataPaths, jiraWriteAllowed } from '../../lib/cli/paths.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

describe('dataPaths', () => {
  it('names jira-writes.jsonl next to corrections.jsonl', () => {
    expect(dataPaths('/x').jiraWrites).toBe(join('/x', 'output', 'harness-scorecard', 'jira-writes.jsonl'))
  })
})

describe('jiraWriteAllowed (real git, real temp dirs)', () => {
  let real, scratch
  beforeAll(() => {
    real = resolveMainRepoRoot({ cwd: HERE, env: {} })
    scratch = mkdtempSync(join(tmpdir(), 'hs-preview-'))
  })
  afterAll(() => rmSync(scratch, { recursive: true, force: true }))

  it('allows the primary checkout, even when QA_SKILLS_MAIN_ROOT names it (the schedule wrapper case)', () => {
    expect(jiraWriteAllowed({ root: real, cwd: HERE, env: { QA_SKILLS_MAIN_ROOT: real } })).toBe(true)
    expect(jiraWriteAllowed({ root: real, cwd: HERE, env: {} })).toBe(true)
  })

  it('refuses a different root, even when QA_SKILLS_MAIN_ROOT points at it (a preview)', () => {
    expect(jiraWriteAllowed({ root: scratch, cwd: HERE, env: { QA_SKILLS_MAIN_ROOT: scratch } })).toBe(false)
  })

  it('refuses when either side cannot be resolved', () => {
    expect(jiraWriteAllowed({ root: join(scratch, 'missing'), cwd: HERE, env: {} })).toBe(false)
    expect(jiraWriteAllowed({ root: real, cwd: scratch, env: { QA_SKILLS_MAIN_ROOT: real } })).toBe(false)
  })
})
