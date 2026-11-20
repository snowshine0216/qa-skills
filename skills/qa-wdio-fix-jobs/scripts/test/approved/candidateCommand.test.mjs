// ADR 0055: `run.sh candidate --mode approved-draft`: validate (mode gate) → commit the candidate in the fix
// worktree → scan → work/safety_scan.json + work/candidate.json. A flagged scan or an assertion line is
// proposal-only (exit 3); a failed validation commits nothing (exit 3, failed).
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { SPEC, approvedDraftFixture, runFix, write } from '../validation/fixture.mjs'

const fixtures = []
const fixture = () => {
  const value = approvedDraftFixture()
  fixtures.push(value)
  return { ...value, base: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: value.worktree, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim() }
}
const head = (input) => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: input.worktree, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
const candidate = (input, extra = []) => runFix(input, ['candidate', '--mode', 'approved-draft', '--run-dir', input.runDir, '--worktree', input.worktree, '--base', input.base, ...extra])
const output = (result) => JSON.parse(result.stdout)
const saved = (input, name) => JSON.parse(readFileSync(join(input.runDir, 'work', name), 'utf8'))

afterEach(() => {
  for (const item of fixtures.splice(0)) {
    rmSync(item.worktree, { recursive: true, force: true })
    rmSync(item.runDir, { recursive: true, force: true })
  }
})

describe('run.sh candidate --mode approved-draft', () => {
  it('commits a clean locator / interaction-step candidate, saves the scan and reports candidate (exit 0)', () => {
    const input = fixture()
    const result = candidate(input)
    expect(result.status, result.stderr || result.stdout).toBe(0)
    const body = output(result)
    expect(body).toMatchObject({ ok: true, status: 'candidate', candidateRevision: head(input), proposals: [{ kind: 'assertion' }] })
    expect(head(input)).not.toBe(input.base)
    expect(saved(input, 'safety_scan.json')).toMatchObject({ ok: true, safetyScan: { flags: 'none', candidateRevision: head(input) } })
    expect(saved(input, 'candidate.json')).toMatchObject({ status: 'candidate', candidateRevision: head(input) })
  })

  it('an added sleep is flagged → proposal-only (exit 3), the flag listed as a proposal', () => {
    const input = fixture()
    write(input.worktree, SPEC, 'editor.existingMethod(); browser.pause(5000)\n')
    const result = candidate(input)
    expect(result.status).toBe(3)
    expect(output(result)).toMatchObject({ ok: false, status: 'proposal-only', proposals: [{ kind: 'assertion' }, { kind: 'flagged', flag: 'wait_or_sleep_added' }] })
  })

  it('a changed assertion line → proposal-only (exit 3)', () => {
    const input = fixture()
    write(input.worktree, SPEC, 'editor.existingMethod(); await expect(editor.title).toHaveText("B")\n')
    const result = candidate(input)
    expect(result.status).toBe(3)
    expect(output(result)).toMatchObject({ status: 'proposal-only', reason: expect.stringMatching(/changes an assertion line/) })
  })

  it('a change outside the plan fails validation and commits nothing', () => {
    const input = fixture()
    write(input.worktree, 'tests/wdio/specs/feature/other.spec.js', 'editor.other()\n')
    const result = candidate(input)
    expect(result.status).toBe(3)
    expect(output(result)).toMatchObject({ status: 'failed', reason: expect.stringMatching(/^validate: /) })
    expect(head(input)).toBe(input.base)
    expect(existsSync(join(input.runDir, 'work', 'candidate.json'))).toBe(true)
  })

  it('refuses without --mode approved-draft (usage, exit 1)', () => {
    const input = fixture()
    const result = runFix(input, ['candidate', '--run-dir', input.runDir, '--worktree', input.worktree, '--base', input.base])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--mode approved-draft is required/)
    expect(head(input)).toBe(input.base)
  })
})
