// SPEC-verify-areview-cost §4.3 capture 1: in approved-draft mode (`--mode approved-draft --case <caseId>`) the run
// folder of a fix is the case's handoff/fix/<slug>/, resolved by the same code the verbs use (context.mjs /
// lib/qa-review/fixContextIo.mjs), so run.sh's stamps and trace records land there. Anything else resolves to nothing.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { caseRunDir } from '../../lib/approved/runDirCli.mjs'
import { createAreviewFixture, runApproved } from './areviewFixture.mjs'

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '../../lib/approved/runDirCli.mjs')
// The fixture builds a checkout with an origin (about 8 bounded git spawns); the worktree case adds the verb.
const BUDGET_MS = 60000
const roots = []
const fixture = () => {
  const f = createAreviewFixture()
  roots.push(f.root)
  return f
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const caseArgs = (f) => ['--mode', 'approved-draft', '--case', f.caseId]

describe('caseRunDir', () => {
  it('resolves the case fix folder for --mode approved-draft --case', async () => {
    const f = fixture()
    expect(await caseRunDir(caseArgs(f), f.env)).toBe(f.fixDir)
  }, BUDGET_MS)

  it('resolves nothing for direct-mode argv, extra flags, an unknown case or another session case', async () => {
    const f = fixture()
    expect(await caseRunDir(['--run-dir', f.fixDir], f.env)).toBe('')
    expect(await caseRunDir([...caseArgs(f), '--run-dir', f.fixDir], f.env)).toBe('')
    expect(await caseRunDir(['--mode', 'approved-draft', '--case', `${f.caseId}_X`], f.env)).toBe('')
    expect(await caseRunDir(caseArgs(f), { ...f.env, AUTOMATION_REVIEW_SESSION_CASE: 'afternoon:2026-11-19:other' })).toBe('')
  }, BUDGET_MS)
})

describe('runDirCli.mjs', () => {
  const cli = (f, args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: f.env, timeout: NODE_TIMEOUT_MS })

  it('prints the case fix folder and exits 0', () => {
    const f = fixture()
    const r = cli(f, caseArgs(f))
    expect(r.status).toBe(0)
    expect(r.stdout).toBe(f.fixDir)
  }, BUDGET_MS)

  it('prints nothing and exits 0 when it cannot resolve', () => {
    const f = fixture()
    const r = cli(f, ['--worktree', '/w'])
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('')
  }, BUDGET_MS)
})

describe('run.sh worktree --mode approved-draft --case stamps the fix folder', () => {
  it('writes the session receipt and the worktree step records into handoff/fix/<slug>/', () => {
    const f = fixture()
    mkdirSync(f.fixDir, { recursive: true })
    const r = runApproved(f, 'worktree', [], { CLAUDE_CODE_SESSION_ID: 'fix-session-1' })
    expect(r.status, r.stderr || r.stdout).toBe(0)
    expect(r.stdout.trim().split('\n')).toHaveLength(1)
    expect(readdirSync(join(f.fixDir, 'receipts'))).toEqual(['session-claude-fix-session-1.json'])
    const records = readFileSync(join(f.fixDir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(records.map((x) => [x.schema_version, x.kind, x.stage, x.lifecycle])).toEqual([[1, 'stage', 'worktree', 'open'], [1, 'stage', 'worktree', 'close']])
    expect(records.every((x) => !Number.isNaN(Date.parse(x.ts)) && x.ts.endsWith('Z'))).toBe(true)
  }, BUDGET_MS)

  it('records fail for a refused verb and writes nothing when the case does not resolve', () => {
    const f = fixture()
    mkdirSync(f.fixDir, { recursive: true })
    const refused = runApproved(f, 'candidate', [], { CLAUDE_CODE_SESSION_ID: 'fix-session-1' })
    expect(refused.status).toBe(3)
    const stages = readFileSync(join(f.fixDir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(stages.map((x) => `${x.stage}:${x.lifecycle}`)).toEqual(['candidate:open', 'candidate:fail'])
    rmSync(f.fixDir, { recursive: true, force: true })
    expect(runApproved(f, 'worktree', [], { AUTOMATION_REVIEW_SESSION_CASE: 'afternoon:2026-11-19:other' }).status).toBe(3)
    expect(existsSync(f.fixDir)).toBe(false)
  }, BUDGET_MS)
})
