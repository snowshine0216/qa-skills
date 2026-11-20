// ADR 0055: `validate --mode approved-draft` checks the approved-draft plan gate (no human digests; the
// automation-review approval reference instead; no assertion change, delete or config change) and then the
// same source / path / reuse / hook / checker validation. Without --mode nothing changes.
import { rmSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { SPEC, approvedDraftFixture, createValidationFixture, readJson, runFix, validateArgs, writeJson } from './fixture.mjs'

const fixtures = []
const track = (value) => {
  fixtures.push(value)
  return value
}
const output = (result) => JSON.parse(result.stdout)
const modeArgs = (input) => [...validateArgs(input), '--mode', 'approved-draft']

afterEach(() => {
  for (const item of fixtures.splice(0)) {
    rmSync(item.worktree, { recursive: true, force: true })
    rmSync(item.runDir, { recursive: true, force: true })
  }
})

describe('validate --mode approved-draft', () => {
  it('accepts an approved-draft plan without human digests and echoes the mode and proposals', () => {
    const input = track(approvedDraftFixture())
    const result = runFix(input, modeArgs(input))
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(output(result)).toMatchObject({ ok: true, mode: 'approved-draft', changedPaths: [{ path: SPEC, action: 'modify' }], proposals: [{ kind: 'assertion' }] })
  })

  it('refuses a plan that implements an assertion change (it belongs in proposals)', () => {
    const input = track(approvedDraftFixture())
    const plan = readJson(input.planPath)
    writeJson(input.planPath, { ...plan, authorization: { ...plan.authorization, assertion_changes: [{ tc: 'TC_FIX_01', path: SPEC, flags: [], before: 'a', after: 'b', reason: 'r' }] } })
    const result = runFix(input, modeArgs(input))
    expect(result.status).toBe(3)
    expect(output(result).errors.join('\n')).toMatch(/approved-draft implements no assertion or flagged change/)
  })

  it('refuses a human-approved plan in approved-draft mode', () => {
    const input = track(createValidationFixture())
    const result = runFix(input, modeArgs(input))
    expect(result.status).toBe(3)
    expect(output(result).errors.join('\n')).toMatch(/invalid top-level fields|approval has invalid fields/)
  })

  it('keeps the human path: an approved-draft plan without --mode has no authority', () => {
    const input = track(approvedDraftFixture())
    const result = runFix(input, validateArgs(input))
    expect(result.status).toBe(3)
    expect(output(result).errors.join('\n')).toMatch(/invalid top-level fields/)
  })

  it('refuses an unknown mode as usage (exit 1)', () => {
    const input = track(approvedDraftFixture())
    const result = runFix(input, [...validateArgs(input), '--mode', 'implement'])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--mode must be approved-draft/)
  })
})
