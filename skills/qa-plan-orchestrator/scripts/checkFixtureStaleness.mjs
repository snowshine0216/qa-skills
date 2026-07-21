#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectFixtureHashes } from './lib/fixtureGeneration/fixtureDirectoryHash.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
// SKILL_ROOT_OVERRIDE lets tests redirect all paths to an isolated tmp dir so
// `--seed` doesn't rewrite the real baseline file under version control.
const SKILL_ROOT = process.env.SKILL_ROOT_OVERRIDE || join(__dirname, '..')
const BASELINE_PATH = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', '.fixture-baseline.json')
const TRACKED_SOURCE_FILES = [
  'scripts/generate-fixture.sh',
  'scripts/lib/fixtureGeneration/generateFixture.mjs',
  'scripts/lib/eval/evalFixtures.mjs',
  'scripts/lib/reviewContracts/qaPlanValidators.mjs',
]

function sha256(filePath) {
  const content = readFileSync(filePath)
  return createHash('sha256').update(content).digest('hex')
}

function collectSourceHashes() {
  return Object.fromEntries(
    TRACKED_SOURCE_FILES
      .filter((relPath) => existsSync(join(SKILL_ROOT, relPath)))
      .map((relPath) => [relPath, sha256(join(SKILL_ROOT, relPath))]),
  )
}

function diffHashes(stored = {}, current = {}) {
  return [...new Set([...Object.keys(stored), ...Object.keys(current)])]
    .filter((key) => stored[key] !== current[key])
    .sort((left, right) => left.localeCompare(right))
}

// Pure: determine pass/fail result given hash comparison
function checkStaleness({
  storedSourceHashes = {},
  currentSourceHashes = {},
  storedFixtureHashes = {},
  currentFixtureHashes = {},
}) {
  const changedSources = diffHashes(storedSourceHashes, currentSourceHashes)
  if (changedSources.length === 0) {
    return { ok: true, reason: 'tracked source hashes unchanged', changedSources, changedFixtures: [] }
  }

  const changedFixtures = diffHashes(storedFixtureHashes, currentFixtureHashes)
  if (changedFixtures.length > 0) {
    return { ok: true, reason: 'tracked sources and fixture hashes changed together', changedSources, changedFixtures }
  }

  return {
    ok: false,
    reason: `Tracked source hashes changed (${changedSources.join(', ')}) but fixture hashes did not change.`,
    changedSources,
    changedFixtures,
  }
}

// I/O: get current git HEAD hash
function getGitHead() {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: SKILL_ROOT, encoding: 'utf8' })
  return (r.stdout || '').trim() || 'unknown'
}

async function main() {
  const seed = process.argv.includes('--seed')
  const currentSourceHashes = collectSourceHashes()
  const currentFixtureHashes = await collectFixtureHashes(SKILL_ROOT)

  if (seed) {
    const baseline = {
      schema_version: 2,
      baseline_commit: getGitHead(),
      source_hashes: currentSourceHashes,
      fixture_hashes: currentFixtureHashes,
    }
    writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n')
    console.log('[check:fixtures] Baseline seeded:', BASELINE_PATH)
    return
  }

  if (!existsSync(BASELINE_PATH)) {
    console.error('[check:fixtures] No fixture baseline found. Run: node scripts/checkFixtureStaleness.mjs --seed to create baseline.')
    process.exit(1)
  }

  const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
  if (baseline.schema_version !== 2) {
    console.error('[check:fixtures] Unsupported fixture baseline schema. Re-run with --seed.')
    process.exit(1)
  }

  const result = checkStaleness({
    storedSourceHashes: baseline.source_hashes,
    currentSourceHashes,
    storedFixtureHashes: baseline.fixture_hashes,
    currentFixtureHashes,
  })

  if (result.ok) {
    console.log('[check:fixtures] PASS:', result.reason)
  } else {
    console.error('[check:fixtures] FAIL:', result.reason)
    process.exit(1)
  }
}

if (isMainModule(import.meta.url)) {
  main()
}

export { checkStaleness, sha256 }
