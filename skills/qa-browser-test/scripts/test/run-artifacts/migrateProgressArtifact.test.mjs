// Subprocess tests for Task 18's progress-artifact migration: the progress
// sub-migrator (migrateProgressArtifact.mjs) and its wiring into the combined
// run-artifact orchestrator (migrateRunArtifacts.mjs). Mirrors Task 9's
// migrateObjectsArtifact.test.mjs shape — every CLI contract is exercised
// across a real process boundary (spawnResilient), with direct store imports used
// only to CONSTRUCT preconditions (coexistence, runtime mutation) and to
// verify canonical state, never to drive the migration under test.
//
// Archive byte-fidelity follows the Task 9 LEGACY_FIXTURE_IDIOSYNCRATIC_BYTES
// precedent: the CRLF fixture below carries line endings and trailing
// whitespace no canonical writer in this codebase ever emits, so a
// hypothetical parse-then-re-render impostor (one that discards the original
// bytes and re-assembles) cannot pass the exact-byte archive assertions.

import { describe, it, expect, afterEach } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { createHash } from 'node:crypto'
import {
  mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, copyFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { buildProgressHeader, renderUnitScaffold } from '../../lib/test-plan/progressScaffold.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { validateCanonicalProgress, mutateProgressUnit, initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000
// 2 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const TWO_SPAWN_BUDGET_MS = 120000

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(HERE, '..', '..', '..')
const PROGRESS_CLI = join('scripts', 'lib', 'run-artifacts', 'migrateProgressArtifact.mjs')
const RUN_ARTIFACTS_CLI = join('scripts', 'lib', 'run-artifacts', 'migrateRunArtifacts.mjs')

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')

const legacyPathOf = (runDir) => join(runDir, 'test_progress.md')
const canonicalDirOf = (runDir) => join(runDir, 'test_progress')
const archivePathOf = (runDir) => join(runDir, 'archive', 'test_progress.v1.md')
const evidencePathOf = (runDir) => join(runDir, 'archive', 'run-artifact-migration.json')
const objectsLegacyPathOf = (runDir) => join(runDir, 'objects_to_create.json')

function runProgressCli(runDir) {
  return spawnResilient(process.execPath, [PROGRESS_CLI, runDir], { timeout: SPAWN_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
}

function runMigrateCli(runDir) {
  return spawnResilient(process.execPath, [RUN_ARTIFACTS_CLI, runDir], { timeout: SPAWN_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
}

// ── Fixture manifest / context ──────────────────────────────────────────────

const U_LIB_1 = 'scenario-001--Library-Dashboard--view'
const U_BIWEB = 'scenario-001--BIWeb-Document--view'
const U_LIB_2 = 'scenario-002--Library-Dashboard--edit'

function manifest() {
  return {
    coverage_contract_version: 2,
    expected_counts: { browser_units: 3, checks: 4 },
    source_scenarios: [
      { id: 'scenario-001', title: 'Login flow', priority: 'P1' },
      { id: 'scenario-002', title: 'Grid sort', priority: 'P2' },
    ],
    execution_units: [
      { id: U_LIB_1, source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: U_BIWEB, source_scenario_id: 'scenario-001', surface: 'BIWeb-Document', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: U_LIB_2, source_scenario_id: 'scenario-002', surface: 'Library-Dashboard', mode: 'edit', kind: 'browser', coverage_depth: 'master' },
      { id: 'scenario-002--Workstation-Report--view', source_scenario_id: 'scenario-002', surface: 'Workstation-Report', mode: 'view', kind: 'unsupported' },
    ],
    checks: [
      { check_id: 'chk-001a', unit_id: U_LIB_1, dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
      { check_id: 'chk-001b', unit_id: U_LIB_1, dimension: 'title', value: 'Login flow', fixture_name: 'QA-Dash' },
      { check_id: 'chk-002a', unit_id: U_BIWEB, dimension: 'title', value: 'Login flow', fixture_name: 'QA-Doc' },
      { check_id: 'chk-003a', unit_id: U_LIB_2, dimension: 'edit', value: 'saves', fixture_name: 'QA-Dash' },
    ],
    dependencies: [{ from: U_LIB_1, to: U_LIB_2, type: 'fixture' }],
  }
}

const ENV_INFO = {
  project: 'CC-MIGRATE',
  envs: {
    library: { urls: { default: 'https://env/MicroStrategyLibrary' }, users: { admin: 'u' } },
    webstation: { urls: {}, users: {} },
    bi_web: { urls: {}, users: {} },
  },
}

const OBJECTS = {
  strategy_objects: [{ name: 'QA-Dash', status: 'pending' }],
  standalone_files: [{ name: 'B.csv', status: 'pending' }],
  iteration_fixture_bindings: [],
}

// Pure test helper: the exact legacy v2 monolith shape the pre-sharding
// pipeline persisted — deterministic header, a PERSISTED Status Summary
// block (canonical assembly derives its own), a `## Scenarios` heading, then
// the unit blocks in manifest order.
function legacyDocument({ summary, mutateBlock, objects = OBJECTS } = {}) {
  const m = manifest()
  const header = buildProgressHeader({ manifest: m, envInfo: ENV_INFO, objects })
  const blocks = m.execution_units
    .filter((u) => u.kind === 'browser')
    .map((u) => {
      const text = renderUnitScaffold(u, m)
      return mutateBlock ? mutateBlock(u.id, text) : text
    })
  const summaryBlock = summary
    ?? '## Status Summary\n- Total: 3\n- Completed: 0\n- Failed: 0\n- Blocked: 0\n- Skipped: 0\n- Pending: 3\n'
  return `${header}\n${summaryBlock}\n## Scenarios\n\n${blocks.join('\n')}`
}

function seedRun({ legacyText = legacyDocument(), withObjects = true } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'migrate-progress-'))
  dirs.push(runDir)
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_INFO))
  if (withObjects) writeFileSync(objectsLegacyPathOf(runDir), `${JSON.stringify(OBJECTS, null, 2)}\n`)
  if (legacyText !== null) writeFileSync(legacyPathOf(runDir), legacyText)
  return runDir
}

const dirs = []
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true })
})

// ── Successful migration ────────────────────────────────────────────────────

describe('migrateProgressArtifact CLI — successful migration', () => {
  it('migrates a v2 legacy monolith into the canonical test_progress/ directory with full verification', { timeout: ONE_SPAWN_BUDGET_MS }, async () => {
    const runDir = seedRun()
    const bytes = readFileSync(legacyPathOf(runDir))

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result).toMatchObject({ artifact: 'progress', status: 'migrated' })
    expect(result.source_sha256).toBe(sha256(bytes))
    expect(typeof result.snapshot_sha256).toBe('string')
    expect(result.verification).toMatchObject({
      header_semantics_equal: true,
      unit_bodies_equal: true,
      parsed_deep_equal: true,
      counts: { total: 3, completed: 0, failed: 0, blocked: 0, no_result: 0, skipped: 0, pending: 3 },
      // No context/qa_plan_input.md in this fixture -> both projections gate
      // identically with one unresolved_oracle per browser-backed source
      // scenario (scenario-001, scenario-002). What matters for migration is
      // `identical: true`; ok:false here is the fixture's property, not a
      // migration defect.
      gate: { ok: false, violations: 2, identical: true },
    })
    expect(result.verification.unit_ids).toEqual([U_LIB_1, U_BIWEB, U_LIB_2])
    expect(result.verification.check_count).toBe(4)
    expect(existsSync(legacyPathOf(runDir))).toBe(false)
    expect(readFileSync(archivePathOf(runDir)).equals(bytes)).toBe(true)

    // The canonical tree passes the store's own full read-time validation and
    // parses deep-equal to the original monolith.
    const validation = await validateCanonicalProgress(runDir)
    expect(canonicalLeanJson(validation.parsed)).toBe(canonicalLeanJson(parseTestProgress(bytes.toString('utf8'))))
  })

  it('preserves planner Setup text and runtime statuses/glyphs through migration', { timeout: ONE_SPAWN_BUDGET_MS }, async () => {
    const legacyText = legacyDocument({
      mutateBlock: (id, text) => {
        if (id !== U_LIB_1) return text
        return text
          .replace('**Status:** ⏳ Pending', '**Status:** ✅ Pass')
          .replace('1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>', '1. [x] Open QA-Dash and wait for the grid')
          .replace('- [ ] `chk-001a`', '- [x] `chk-001a`')
      },
      summary: '## Status Summary\n- Total: 3\n- Completed: 1\n- Failed: 0\n- Blocked: 0\n- Skipped: 0\n- Pending: 2\n',
    })
    const runDir = seedRun({ legacyText })

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const validation = await validateCanonicalProgress(runDir)
    const unit = validation.parsed.scenarios.find((s) => s.id === U_LIB_1)
    expect(unit.status).toBe('pass')
    expect(unit.setup_steps).toEqual([{ action: 'Open QA-Dash and wait for the grid', done: true }])
    expect(unit.checks.find((c) => c.check_id === 'chk-001a').status).toBe('pass')
    expect(validation.parsed.status_summary).toEqual({
      total: 3, completed: 1, failed: 0, blocked: 0, no_result: 0, skipped: 0, pending: 2,
    })
  })

  it('normalizes a STALE persisted Status Summary deterministically instead of refusing (summaries are derived)', { timeout: ONE_SPAWN_BUDGET_MS }, async () => {
    const runDir = seedRun({
      legacyText: legacyDocument({ summary: '## Status Summary\n- Total: 999\n- Completed: 999\n- Pending: 0\n' }),
    })

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result.verification.counts).toEqual({
      total: 3, completed: 0, failed: 0, blocked: 0, no_result: 0, skipped: 0, pending: 3,
    })
    const validation = await validateCanonicalProgress(runDir)
    expect(validation.assembledText).toContain('## Status Summary\n- Total: 3\n- Completed: 0')
    expect(validation.assembledText).not.toContain('- Total: 999')
  })

  it('tolerates pure header formatting drift (extra blank lines, trailing spaces) when semantics are equal', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const base = legacyDocument()
    const reformatted = base
      .replace('## Status Summary', '\n## Status Summary')
      .replace('# Test Progress — CC-MIGRATE', '# Test Progress — CC-MIGRATE  ')
      .replace('## Environment Pool', '\n\n## Environment Pool')
    const runDir = seedRun({ legacyText: reformatted })

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    expect(JSON.parse(res.stdout).status).toBe('migrated')
  })

  it('archives a CRLF source byte-exactly while every canonical file uses LF', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const crlfText = legacyDocument().replace(/\n/g, '\r\n')
    const bytes = Buffer.from(crlfText, 'utf8')
    const runDir = seedRun({ legacyText: null })
    writeFileSync(legacyPathOf(runDir), bytes)

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result.status).toBe('migrated')
    expect(result.source_sha256).toBe(sha256(bytes))
    const archived = readFileSync(archivePathOf(runDir))
    expect(archived.equals(bytes)).toBe(true)
    expect(archived.toString('utf8')).toContain('\r\n')
    // Canonical shards + header are LF-only — the archive is a RAW byte copy,
    // not a re-render (no canonical writer ever emits CRLF).
    const shardDir = join(canonicalDirOf(runDir), 'shards')
    for (const file of readdirSync(shardDir)) {
      expect(readFileSync(join(shardDir, file), 'utf8')).not.toContain('\r')
    }
    expect(readFileSync(join(canonicalDirOf(runDir), 'header.md'), 'utf8')).not.toContain('\r')
  })

  it('a canonical-from-birth run (no legacy source ever existed) reports already_migrated with source_sha256 null', { timeout: ONE_SPAWN_BUDGET_MS }, async () => {
    const runDir = seedRun({ legacyText: null })
    const store = await initializeProgressStore(runDir, {})

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result.status).toBe('already_migrated')
    // Truthful evidence: there is no archive and never was a source monolith —
    // a fabricated source hash would be indistinguishable from a real one.
    expect(result.source_sha256).toBeNull()
    expect(result.snapshot_sha256).toBe(sha256Bytes(store.assembledText))
  })

  it('is idempotent — a second run reports already_migrated with the same snapshot hash', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRun()
    const first = JSON.parse(runProgressCli(runDir).stdout)

    const res2 = runProgressCli(runDir)

    expect(res2.status, res2.stderr).toBe(0)
    const second = JSON.parse(res2.stdout)
    expect(second.status).toBe('already_migrated')
    expect(second.source_sha256).toBe(first.source_sha256)
    expect(second.snapshot_sha256).toBe(first.snapshot_sha256)
  })
})

// ── Header semantic gate ────────────────────────────────────────────────────

describe('migrateProgressArtifact CLI — semantic header gate', () => {
  it('refuses with PROGRESS_HEADER_MISMATCH when a header table row differs semantically, leaving everything untouched', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const tampered = legacyDocument().replace(
      '| library | default | admin |',
      '| library | default | admin, extra_slot |',
    )
    const runDir = seedRun({ legacyText: tampered })
    const bytes = readFileSync(legacyPathOf(runDir))

    const res = runProgressCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_HEADER_MISMATCH/)
    expect(readFileSync(legacyPathOf(runDir)).equals(bytes)).toBe(true) // source never rewritten
    expect(existsSync(canonicalDirOf(runDir))).toBe(false) // no half-migrated side effect
    expect(existsSync(archivePathOf(runDir))).toBe(false)
  })

  it('refuses an unmappable legacy header section (unknown ## heading with content)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const tampered = legacyDocument().replace(
      '## Scenarios',
      '## Operator Annotations\n\nfree-hand notes the canonical header cannot represent\n\n## Scenarios',
    )
    const runDir = seedRun({ legacyText: tampered })

    const res = runProgressCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_HEADER_MISMATCH/)
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
  })
})

// ── Refusals and non-goals ──────────────────────────────────────────────────

describe('migrateProgressArtifact CLI — refusal and absence', () => {
  it('malformed input (duplicate unit anchor) refuses and leaves the on-disk state untouched', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const doubled = `${legacyDocument()}\n${renderUnitScaffold(manifest().execution_units[0], manifest())}`
    const runDir = seedRun({ legacyText: doubled })
    const bytes = readFileSync(legacyPathOf(runDir))

    const res = runProgressCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_FRAGMENT_DUPLICATE_ANCHOR/)
    expect(readFileSync(legacyPathOf(runDir)).equals(bytes)).toBe(true)
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
  })

  it('a legacy monolith whose unit set does not match the manifest refuses with a verification error', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const m = manifest()
    const missingOne = legacyDocument().replace(renderUnitScaffold(m.execution_units[2], m), '')
    const runDir = seedRun({ legacyText: missingOne })

    const res = runProgressCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_MIGRATION_VERIFICATION_FAILED/)
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
  })

  it('absent: a run with no test_progress artifact at all reports absent with null hashes', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRun({ legacyText: null })

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    expect(JSON.parse(res.stdout)).toEqual({
      artifact: 'progress', status: 'absent', source_sha256: null, snapshot_sha256: null, verification: null,
    })
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
  })

  it('a v1 monolith reports absent and stays untouched — v1 progress remains monolithic (explicit non-goal)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const v1Text = '# Test Progress — V1\n\n### scenario-01 — Login (P1)\n**Status:** ⏳ Pending\n**Steps:**\n1. [ ] open\n'
    const runDir = seedRun({ legacyText: v1Text })

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    expect(JSON.parse(res.stdout).status).toBe('absent')
    expect(readFileSync(legacyPathOf(runDir), 'utf8')).toBe(v1Text)
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
    expect(existsSync(archivePathOf(runDir))).toBe(false)
  })
})

// ── Coexistence and archive handling ────────────────────────────────────────

describe('migrateProgressArtifact CLI — coexistence recovery and refusal', () => {
  it('interruption recovery (equal coexistence): completes by verifying equality then archiving', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRun()
    const bytes = readFileSync(legacyPathOf(runDir))
    expect(runProgressCli(runDir).status).toBe(0)
    // Simulate a crash between canonical promotion and source removal.
    copyFileSync(archivePathOf(runDir), legacyPathOf(runDir))

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    expect(JSON.parse(res.stdout).status).toBe('migrated')
    expect(existsSync(legacyPathOf(runDir))).toBe(false)
    expect(readFileSync(archivePathOf(runDir)).equals(bytes)).toBe(true)
  })

  it('unequal coexistence: refuses and touches neither the legacy monolith nor the canonical directory', { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const runDir = seedRun()
    expect(runProgressCli(runDir).status).toBe(0)
    // Runtime moves the canonical store forward, THEN the legacy monolith reappears.
    await mutateProgressUnit(runDir, U_LIB_1, 'runtime', (text) => text.replace('**Status:** ⏳ Pending', '**Status:** ✅ Pass'))
    copyFileSync(archivePathOf(runDir), legacyPathOf(runDir))
    const legacyBytes = readFileSync(legacyPathOf(runDir))

    const res = runProgressCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_MIGRATION_COEXISTENCE_MISMATCH/)
    expect(readFileSync(legacyPathOf(runDir)).equals(legacyBytes)).toBe(true)
    // Canonical untouched: the runtime-authored pass survives.
    const shardDir = join(canonicalDirOf(runDir), 'shards')
    const shardTexts = readdirSync(shardDir).map((f) => readFileSync(join(shardDir, f), 'utf8')).join('\n')
    expect(shardTexts).toContain('**Status:** ✅ Pass')
  })

  it('accepts a same-byte pre-existing archive and proceeds to migrate', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRun()
    const bytes = readFileSync(legacyPathOf(runDir))
    mkdirSync(join(runDir, 'archive'), { recursive: true })
    writeFileSync(archivePathOf(runDir), bytes)

    const res = runProgressCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    expect(JSON.parse(res.stdout).status).toBe('migrated')
    expect(existsSync(legacyPathOf(runDir))).toBe(false)
    expect(readFileSync(archivePathOf(runDir)).equals(bytes)).toBe(true)
  })

  it('refuses a conflicting pre-existing archive BEFORE any canonical mutation', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRun()
    const bytes = readFileSync(legacyPathOf(runDir))
    mkdirSync(join(runDir, 'archive'), { recursive: true })
    const conflicting = Buffer.from('# Test Progress — SOMETHING ELSE\n', 'utf8')
    writeFileSync(archivePathOf(runDir), conflicting)

    const res = runProgressCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_MIGRATION_ARCHIVE_CONFLICT/)
    expect(existsSync(canonicalDirOf(runDir))).toBe(false) // never promoted
    expect(readFileSync(legacyPathOf(runDir)).equals(bytes)).toBe(true)
    expect(readFileSync(archivePathOf(runDir)).equals(conflicting)).toBe(true)
  })
})

// ── Combined orchestration (migrateRunArtifacts) ────────────────────────────

describe('migrateRunArtifacts CLI — combined objects + progress evidence', () => {
  it('migrates both artifacts and records both entries in one lean evidence file', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRun()

    const res = runMigrateCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const raw = readFileSync(evidencePathOf(runDir), 'utf8')
    const evidence = JSON.parse(raw)
    expect(raw).toBe(canonicalLeanJson(evidence))
    expect(evidence.layout_version).toBe(1)
    expect(evidence.artifacts.objects.status).toBe('migrated')
    expect(evidence.artifacts.progress.status).toBe('migrated')
    expect(existsSync(legacyPathOf(runDir))).toBe(false)
    expect(existsSync(objectsLegacyPathOf(runDir))).toBe(false)
  })

  it('progress-only run: objects reports absent, progress migrates (evidence merge keeps both)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    // No objects artifact at all -> the legacy header was rendered with no
    // Prerequisites content either (objects: null), matching the canonical
    // re-render for this run.
    const runDir = seedRun({ withObjects: false, legacyText: legacyDocument({ objects: null }) })

    const res = runMigrateCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const evidence = JSON.parse(readFileSync(evidencePathOf(runDir), 'utf8'))
    expect(evidence.artifacts.objects.status).toBe('absent')
    expect(evidence.artifacts.progress.status).toBe('migrated')
  })

  it('objects-only run: progress reports absent alongside the migrated objects entry', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRun({ legacyText: null })

    const res = runMigrateCli(runDir)

    expect(res.status, res.stderr).toBe(0)
    const evidence = JSON.parse(readFileSync(evidencePathOf(runDir), 'utf8'))
    expect(evidence.artifacts.objects.status).toBe('migrated')
    expect(evidence.artifacts.progress).toEqual({
      artifact: 'progress', status: 'absent', source_sha256: null, snapshot_sha256: null, verification: null,
    })
  })

  it('object success + progress failure: exits non-zero but keeps the verified objects evidence intact', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tampered = legacyDocument().replace('| library | default | admin |', '| library | default | admin, ghost |')
    const runDir = seedRun({ legacyText: tampered })

    const res = runMigrateCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_HEADER_MISMATCH/)
    const evidence = JSON.parse(readFileSync(evidencePathOf(runDir), 'utf8'))
    expect(evidence.artifacts.objects.status).toBe('migrated') // objects half committed + recorded
    expect(evidence.artifacts.progress).toBeUndefined() // no partial/failed progress entry is ever recorded
    expect(existsSync(join(runDir, 'objects_to_create'))).toBe(true)

    // Rerun after the partial failure: objects reports already_migrated, the
    // progress refusal repeats, and the objects evidence is never truncated.
    const res2 = runMigrateCli(runDir)
    expect(res2.status).not.toBe(0)
    const evidence2 = JSON.parse(readFileSync(evidencePathOf(runDir), 'utf8'))
    expect(evidence2.artifacts.objects.status).toBe('already_migrated')
    expect(evidence2.artifacts.progress).toBeUndefined()
  })
})
