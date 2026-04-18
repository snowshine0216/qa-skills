import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { checkStaleness } from '../checkFixtureStaleness.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..')
const SCRIPT = join(SKILL_ROOT, 'scripts', 'checkFixtureStaleness.mjs')

function runScript(args, env = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: 10000,
    env: { ...process.env, ...env },
  })
}

describe('checkStaleness pure function', () => {
  const base = { storedValidatorHash: 'aaa', storedFixtureHash: 'bbb' }

  it('validator unchanged + fixture unchanged → pass', () => {
    const r = checkStaleness({ ...base, currentValidatorHash: 'aaa', currentFixtureHash: 'bbb' })
    expect(r.ok).toBe(true)
  })

  it('validator unchanged + fixture changed → pass', () => {
    const r = checkStaleness({ ...base, currentValidatorHash: 'aaa', currentFixtureHash: 'ccc' })
    expect(r.ok).toBe(true)
  })

  it('both changed → pass', () => {
    const r = checkStaleness({ ...base, currentValidatorHash: 'xxx', currentFixtureHash: 'yyy' })
    expect(r.ok).toBe(true)
  })

  it('validator changed + fixture unchanged → fail with message', () => {
    const r = checkStaleness({ ...base, currentValidatorHash: 'xxx', currentFixtureHash: 'bbb' })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('qaPlanValidators.mjs changed')
  })
})

function setupTmpSkillRoot() {
  const dir = mkdtempSync(join(tmpdir(), 'staleness-test-'))
  mkdirSync(join(dir, 'scripts', 'lib'), { recursive: true })
  mkdirSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'BCIN-7289', 'expected', 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'scripts', 'lib', 'qaPlanValidators.mjs'), '// validator\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'BCIN-7289', 'expected', 'drafts', 'qa_plan_phase6_r1.md'), '# fixture\n')
  return dir
}

describe('checkFixtureStaleness.mjs subprocess behavior', () => {
  it('pure fn sanity: checkStaleness returns ok:true when all hashes match', () => {
    const r = checkStaleness({ storedValidatorHash: 'aaa', storedFixtureHash: 'bbb', currentValidatorHash: 'aaa', currentFixtureHash: 'bbb' })
    expect(r.ok).toBe(true)
  })

  it('exits 0 after --seed creates baseline', () => {
    const dir = setupTmpSkillRoot()
    try {
      const r = runScript(['--seed'], { SKILL_ROOT_OVERRIDE: dir })
      expect(r.status).toBe(0)
      expect(r.stdout).toContain('Baseline seeded')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('exits 0 on current repo (validator and fixture in sync)', () => {
    const dir = setupTmpSkillRoot()
    try {
      runScript(['--seed'], { SKILL_ROOT_OVERRIDE: dir })
      const r = runScript([], { SKILL_ROOT_OVERRIDE: dir })
      expect(r.status).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
