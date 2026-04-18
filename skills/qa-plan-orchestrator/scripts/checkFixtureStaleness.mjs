#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
// SKILL_ROOT_OVERRIDE lets tests redirect all paths to an isolated tmp dir so
// `--seed` doesn't rewrite the real baseline file under version control.
const SKILL_ROOT = process.env.SKILL_ROOT_OVERRIDE || join(__dirname, '..')
const BASELINE_PATH = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', '.fixture-baseline.json')
const VALIDATOR_PATH = join(SKILL_ROOT, 'scripts', 'lib', 'qaPlanValidators.mjs')
const FIXTURE_PATH = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'fixtures', 'BCIN-7289', 'expected', 'drafts', 'qa_plan_phase6_r1.md')

// Pure: compute sha256 hex of file contents
function sha256(filePath) {
  const content = readFileSync(filePath)
  return createHash('sha256').update(content).digest('hex')
}

// Pure: determine pass/fail result given hash comparison
function checkStaleness({ storedValidatorHash, storedFixtureHash, currentValidatorHash, currentFixtureHash }) {
  const validatorChanged = storedValidatorHash !== currentValidatorHash
  const fixtureChanged = storedFixtureHash !== currentFixtureHash
  if (!validatorChanged) return { ok: true, reason: 'validator unchanged' }
  if (fixtureChanged) return { ok: true, reason: 'coordinated update' }
  return {
    ok: false,
    reason: 'qaPlanValidators.mjs changed but expected fixture did not. Either (a) update the fixture if the validator change affects output format, OR (b) update .fixture-baseline.json validator_hash with commit message citing why validator change does not require fixture update (e.g. refactor-only, unreachable-branch addition).',
  }
}

// I/O: get current git HEAD hash
function getGitHead() {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: SKILL_ROOT, encoding: 'utf8' })
  return (r.stdout || '').trim() || 'unknown'
}

// I/O: main entry point
function main() {
  const seed = process.argv.includes('--seed')
  const currentValidatorHash = sha256(VALIDATOR_PATH)
  const currentFixtureHash = sha256(FIXTURE_PATH)

  if (seed) {
    const baseline = { validator_hash: currentValidatorHash, fixture_hash: currentFixtureHash, baseline_commit: getGitHead() }
    writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n')
    console.log('[check:fixtures] Baseline seeded:', BASELINE_PATH)
    return
  }

  if (!existsSync(BASELINE_PATH)) {
    console.error('[check:fixtures] No fixture baseline found. Run: node scripts/checkFixtureStaleness.mjs --seed to create baseline.')
    process.exit(1)
  }

  const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
  const result = checkStaleness({
    storedValidatorHash: baseline.validator_hash,
    storedFixtureHash: baseline.fixture_hash,
    currentValidatorHash,
    currentFixtureHash,
  })

  if (result.ok) {
    console.log('[check:fixtures] PASS:', result.reason)
  } else {
    console.error('[check:fixtures] FAIL:', result.reason)
    process.exit(1)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
}

export { checkStaleness, sha256 }
