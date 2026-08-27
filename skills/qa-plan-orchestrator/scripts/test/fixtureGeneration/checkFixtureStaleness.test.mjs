import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { checkStaleness } from '../../checkFixtureStaleness.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..', '..')
const SCRIPT = join(SKILL_ROOT, 'scripts', 'checkFixtureStaleness.mjs')

function runScript(args, env = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, ...env },
  })
}

describe('checkStaleness pure function', () => {
  const base = {
    storedSourceHashes: { 'scripts/lib/qaPlanValidators.mjs': 'aaa' },
    storedFixtureHashes: { 'FEAT-1/baseline': 'bbb' },
  }

  it('source hashes unchanged + fixture hashes unchanged → pass', () => {
    const r = checkStaleness({
      ...base,
      currentSourceHashes: { 'scripts/lib/qaPlanValidators.mjs': 'aaa' },
      currentFixtureHashes: { 'FEAT-1/baseline': 'bbb' },
    })
    expect(r.ok).toBe(true)
  })

  it('source hashes changed + fixture hashes changed → pass', () => {
    const r = checkStaleness({
      ...base,
      currentSourceHashes: { 'scripts/lib/qaPlanValidators.mjs': 'ccc' },
      currentFixtureHashes: { 'FEAT-1/baseline': 'ddd' },
    })
    expect(r.ok).toBe(true)
  })

  it('source hashes changed + fixture hashes unchanged → fail with message', () => {
    const r = checkStaleness({
      ...base,
      currentSourceHashes: { 'scripts/lib/qaPlanValidators.mjs': 'xxx' },
      currentFixtureHashes: { 'FEAT-1/baseline': 'bbb' },
    })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('fixture hashes did not change')
  })
})

function setupTmpSkillRoot() {
  const dir = mkdtempSync(join(tmpdir(), 'staleness-test-'))
  mkdirSync(join(dir, 'scripts', 'lib', 'fixtureGeneration'), { recursive: true })
  mkdirSync(join(dir, 'scripts', 'lib', 'eval'), { recursive: true })
  mkdirSync(join(dir, 'scripts', 'lib', 'reviewContracts'), { recursive: true })
  mkdirSync(join(dir, 'benchmarks', 'qa-plan-v2', 'perPhase'), { recursive: true })
  mkdirSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'baseline', 'context'), { recursive: true })
  mkdirSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'baseline', 'expected'), { recursive: true })
  mkdirSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'phases', 'phase3', 'input'), { recursive: true })
  mkdirSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'phases', 'phase3', 'expected'), { recursive: true })
  writeFileSync(join(dir, 'scripts', 'generate-fixture.sh'), '#!/usr/bin/env bash\n')
  writeFileSync(join(dir, 'scripts', 'lib', 'fixtureGeneration', 'generateFixture.mjs'), '// generator\n')
  writeFileSync(join(dir, 'scripts', 'lib', 'eval', 'evalFixtures.mjs'), '// fixture utils\n')
  writeFileSync(join(dir, 'scripts', 'lib', 'reviewContracts', 'qaPlanValidators.mjs'), '// validator\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'perPhase', 'coverageMatch.mjs'), '// coverage match\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'baseline', 'task.json'), '{"feature_id":"FEAT-1"}\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'baseline', 'run.json'), '{"run_key":"run-1"}\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'baseline', 'context', 'jira_issue_FEAT-1.md'), '# Jira Issue\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'baseline', 'expected', 'golden_qa_plan.md'), '# Golden\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'phases', 'phase3', 'input', 'task.json'), '{"feature_id":"FEAT-1"}\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'phases', 'phase3', 'expected', 'context.md'), '# Coverage\n')
  writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'phases', 'phase3', 'fixture_manifest.json'), '{"generated_at":"2026-04-24T00:00:00Z"}\n')
  return dir
}

describe('checkFixtureStaleness.mjs subprocess behavior', () => {
  it('pure fn sanity: checkStaleness returns ok:true when all hashes match', () => {
    const r = checkStaleness({
      storedSourceHashes: { a: '1' },
      currentSourceHashes: { a: '1' },
      storedFixtureHashes: { b: '2' },
      currentFixtureHashes: { b: '2' },
    })
    expect(r.ok).toBe(true)
  })

  it('exits 0 after --seed creates a schema-version-2 baseline', () => {
    const dir = setupTmpSkillRoot()
    try {
      const r = runScript(['--seed'], { SKILL_ROOT_OVERRIDE: dir })
      expect(r.status).toBe(0)
      expect(r.stdout).toContain('Baseline seeded')
      const baseline = JSON.parse(readFileSync(join(dir, 'benchmarks', 'qa-plan-v2', '.fixture-baseline.json'), 'utf8'))
      expect(baseline.schema_version).toBe(2)
      expect(Object.keys(baseline.source_hashes)).toContain('scripts/generate-fixture.sh')
      expect(Object.keys(baseline.fixture_hashes)).toContain('FEAT-1/baseline')
      expect(Object.keys(baseline.fixture_hashes)).toContain('FEAT-1/phases/phase3')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails when a tracked source hash changes without a fixture hash change', { timeout: 45000 }, () => {
    const dir = setupTmpSkillRoot()
    try {
      runScript(['--seed'], { SKILL_ROOT_OVERRIDE: dir })
      writeFileSync(join(dir, 'scripts', 'lib', 'reviewContracts', 'qaPlanValidators.mjs'), '// validator changed\n')
      const r = runScript([], { SKILL_ROOT_OVERRIDE: dir })
      expect(r.status).toBe(1)
      expect(r.stderr).toContain('fixture hashes did not change')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('passes when tracked source hashes and fixture hashes change together', { timeout: 45000 }, () => {
    const dir = setupTmpSkillRoot()
    try {
      runScript(['--seed'], { SKILL_ROOT_OVERRIDE: dir })
      writeFileSync(join(dir, 'scripts', 'lib', 'reviewContracts', 'qaPlanValidators.mjs'), '// validator changed\n')
      writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', 'fixtures', 'FEAT-1', 'baseline', 'expected', 'golden_qa_plan.md'), '# Golden updated\n')
      const r = runScript([], { SKILL_ROOT_OVERRIDE: dir })
      expect(r.status).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails fast when the stored baseline schema is unsupported', () => {
    const dir = setupTmpSkillRoot()
    try {
      writeFileSync(join(dir, 'benchmarks', 'qa-plan-v2', '.fixture-baseline.json'), JSON.stringify({
        schema_version: 1,
        source_hashes: {},
        fixture_hashes: {},
      }, null, 2))
      const r = runScript([], { SKILL_ROOT_OVERRIDE: dir })
      expect(r.status).toBe(1)
      expect(r.stderr).toContain('Unsupported fixture baseline schema')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
