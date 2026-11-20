// ADR 0055 / security audit: `run.sh validate --mode approved-draft --case <caseId>`: the worktree, plan and evidence
// paths derived from the case; the plan bound to it (case, run, the source revision the worktree verb recorded);
// declared changes limited to the selected specs and page objects (reviewer #4); an out-of-scope edit never runs
// the worktree's own checker scripts (attack: an agent-edited checker would run as the user).
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CHECKER, SPEC } from '../validation/fixture.mjs'
import { createAreviewFixture, readJson, runApproved, writeAgentWork, writeJson } from './areviewFixture.mjs'

const BUDGET_MS = 60000
const roots = []
const prepared = (work = {}) => {
  const f = createAreviewFixture()
  roots.push(f.root)
  runApproved(f, 'worktree')
  writeAgentWork(f, work)
  return f
}
const validate = (f, env) => runApproved(f, 'validate', [], env)
const errorsOf = (result) => JSON.parse(result.stdout).errors.join('\n')

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('run.sh validate --mode approved-draft --case', () => {
  it('accepts the locator change of a plan bound to the case', () => {
    const f = prepared()
    const result = validate(f)
    expect(result.status, result.stderr || result.stdout).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, mode: 'approved-draft', changedPaths: [{ path: SPEC, action: 'modify' }] })
  }, BUDGET_MS)

  it('refuses a plan that implements an assertion change', () => {
    const f = prepared({ plan: (p) => ({ ...p, authorization: { ...p.authorization, assertion_changes: [{ tc: 'TC_FIX_01', path: SPEC, flags: [], before: 'a', after: 'b', reason: 'r' }] } }) })
    expect(errorsOf(validate(f))).toMatch(/approved-draft implements no assertion or flagged change/)
  }, BUDGET_MS)

  it('attack: refuses a plan bound to another case, another run or another source revision', () => {
    const f = prepared()
    const plan = readJson(join(f.fixDir, 'work', 'fix_plan.json'))
    const variants = [
      [{ ...plan, approval: { ...plan.approval, case_id: 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC_OTHER' } }, /approval\.case_id must be/],
      [{ ...plan, approval: { ...plan.approval, areview_run: join(f.root, 'evil') } }, /approval\.areview_run must be/],
      [{ ...plan, authorization: { ...plan.authorization, source_revision: 'b'.repeat(40) } }, /source_revision must be the worktree's/],
    ]
    for (const [variant, error] of variants) {
      writeJson(join(f.fixDir, 'work', 'fix_plan.json'), variant)
      const result = validate(f)
      expect(result.status).toBe(3)
      expect(errorsOf(result)).toMatch(error)
    }
  }, BUDGET_MS)

  it('reviewer #4: a declared path that is not a selected spec or a page object is refused (config → proposals)', () => {
    const f = prepared({ plan: (p) => ({ ...p, authorization: { ...p.authorization, declared_changes: [...p.authorization.declared_changes, { path: 'tests/wdio/wdio.conf.ts', action: 'modify' }] } }) })
    expect(errorsOf(validate(f))).toMatch(/tests\/wdio\/wdio\.conf\.ts is not a selected spec or a page object/)
  }, BUDGET_MS)

  it('attack: an undeclared edit of the worktree\'s checker script is refused and the script never runs', () => {
    const f = prepared()
    const marker = join(f.root, 'checker-ran')
    writeFileSync(join(f.worktree, CHECKER), `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(marker)}, 'x')\n`)
    const result = validate(f)
    expect(result.status).toBe(3)
    expect(errorsOf(result)).toMatch(/check\.mjs/)
    expect(existsSync(marker)).toBe(false)
  }, BUDGET_MS)

  it('usage: --mode approved-draft takes --case only (no path argument), exit 1', () => {
    const f = prepared()
    expect(runApproved(f, 'validate', ['--worktree', f.root]).status).toBe(1)
  }, BUDGET_MS)
})
