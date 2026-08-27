// Subprocess tests for Task 9's object-artifact migration: the objects
// sub-migrator (migrateObjectsArtifact.mjs), the combined run-artifact
// orchestrator (migrateRunArtifacts.mjs), and run.sh's `migrate-run-artifacts`
// verb. Each module is exercised across a real process boundary — a real spawn,
// like markCheckCli.test.mjs and runShDryRun.test.mjs — because the contract
// that matters is the one the CLI/process boundary enforces, not the one the
// module happens to export. See docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md
// decision 8 and plan-shared-context.md's on-disk contract.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { createHash } from 'node:crypto'
import {
  mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'
import { writeObjectsStagingSnapshot, readObjectsDirectory } from '../../lib/object-provisioning/objectsStore.mjs'
import { promoteObjectsStaging, canonicalObjectsDirectory } from '../../lib/object-provisioning/objectsRecovery.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(HERE, '..', '..', '..')
const REPO_ROOT = resolve(HERE, '..', '..', '..', '..', '..')
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-browser-test', 'scripts', 'run.sh')
const OBJECTS_CLI = join('scripts', 'lib', 'run-artifacts', 'migrateObjectsArtifact.mjs')
const RUN_ARTIFACTS_CLI = join('scripts', 'lib', 'run-artifacts', 'migrateRunArtifacts.mjs')

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')

const legacyPathOf = (runDir) => join(runDir, 'objects_to_create.json')
const canonicalDirOf = (runDir) => join(runDir, 'objects_to_create')
const archivePathOf = (runDir) => join(runDir, 'archive', 'objects_to_create.v1.json')
const evidencePathOf = (runDir) => join(runDir, 'archive', 'run-artifact-migration.json')

// Every subprocess below goes through spawnResilient rather than raw spawnSync,
// and each one is now BOUNDED where it previously had no `timeout` at all.
//
// WHY. These suites failed only under load from CONCURRENT worktrees, never in
// isolation. The cause is not this repo: on a saturated host every external
// `exec` costs ~0.25s (measured under two concurrent full-suite runs), and a
// `bash run.sh <verb>` invocation execs several processes, so a spawn that takes
// 50ms idle can take seconds. run.sh's prologue was cut from five execs to two,
// and spawnResilient covers the remaining tail by retrying ONLY when the child
// produced no exit status at all — a child that ran and exited non-zero is never
// retried, so a genuine failure can never be retried into a pass.
//
// An UNBOUNDED spawn (this file's previous shape) does not avoid the problem: it
// converts a slow child into a vitest testTimeout failure whose message names the
// test rather than the spawn, which is strictly harder to diagnose. A named
// bound plus one retry says which of the two actually happened.
//
// BUDGETS. A retry multiplies the worst case, so a test's vitest budget must be
// spawns x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS, which
// lib/spawnTimeoutBudget.mjs enforces — including the spawns made through the
// module-level helpers below, which it could not see when these numbers were
// first sized by hand.
const SPAWN_TIMEOUT_MS = 15000
// 2 x MAX_ATTEMPTS x NODE_TIMEOUT_MS + SETUP_HEADROOM_MS
const TWO_SPAWN_BUDGET_MS = 85000

function runObjectsCli(runDir) {
  return spawnResilient(process.execPath, [OBJECTS_CLI, runDir], {
    cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

function runMigrateCli(runDir) {
  return spawnResilient(process.execPath, [RUN_ARTIFACTS_CLI, runDir], {
    cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

function runBashMigrate(args) {
  return spawnResilient('bash', [RUN_SH, 'migrate-run-artifacts', ...args], {
    encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS,
  })
}

// Deliberately NOT canonical-lean bytes (2-space pretty print) — proves the
// archive step preserves whatever formatting the legacy monolith actually
// had, rather than reformatting it.
function writeLegacyMonolith(runDir, aggregate) {
  const bytes = Buffer.from(`${JSON.stringify(aggregate, null, 2)}\n`, 'utf8')
  writeFileSync(legacyPathOf(runDir), bytes)
  return bytes
}

function writeLegacyMonolithRawBytes(runDir, bytes) {
  writeFileSync(legacyPathOf(runDir), bytes)
  return bytes
}

// Idiosyncratic raw bytes — mixed tab/space indentation, irregular spacing
// around colons/commas, and NO trailing newline — that no standard
// JSON.stringify(x, null, N) re-serialization would ever reproduce. Used by
// the byte-fidelity tests below (exact archive SHA, same-byte pre-existing
// archive) specifically so a hypothetical parse-then-re-pretty-print
// impostor implementation (one that discards the original bytes and
// reserializes with a pretty-printer) cannot pass them by accident the way
// it could against writeLegacyMonolith's uniform 2-space output — those
// tests additionally assert the archived bytes differ from every such
// reserialization. Parses to the exact same aggregate as LEGACY_FIXTURE, so
// reconstructed-aggregate assertions can still compare against it.
const LEGACY_FIXTURE_IDIOSYNCRATIC_BYTES = Buffer.from(
  '{\n\t"strategy_objects":[{"name":  "A",   "status":"pending"}],\n  "standalone_files": [\n{"name":"B.csv","status":"pending"}],"iteration_fixture_bindings":[]}',
  'utf8',
)

// Test-only setup helper: builds a canonical objects_to_create/ directory
// directly via the store's own staging+promotion primitives (the SAME ones
// migrateObjectsArtifact.mjs's performFreshMigration uses), independent of
// the migrator under test — used to construct "canonical already exists"
// preconditions (coexistence, already-migrated) that the migrator itself
// would refuse to construct via its own public entry point.
async function installCanonical(runDir, aggregate) {
  return withCommitLock(runDir, async () => {
    const staging = await writeObjectsStagingSnapshot(runDir, aggregate)
    await promoteObjectsStaging(runDir, staging)
    return readObjectsDirectory(canonicalObjectsDirectory(runDir))
  })
}

const LEGACY_FIXTURE = {
  strategy_objects: [{ name: 'A', status: 'pending' }],
  standalone_files: [{ name: 'B.csv', status: 'pending' }],
  iteration_fixture_bindings: [],
}

const SUB_OBJECT_V1_FIXTURE = {
  schema_version: 'sub-object-v1',
  objects: [{ id: 'DB1', type: 'dashboard', status: 'pending', created: false }],
  chapters: [{
    n: 1, name: 'Chapter 1', kind: 'content', scope: 'chapter',
    pages: [{ id: '1.1', label: 'Page', placement: 'main', layout: 'grid', operations: ['create'], objects: ['DB1'] }],
  }],
}

const dirs = []
function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'migrate-objects-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop(), { recursive: true, force: true })
  }
})

describe('migrateObjectsArtifact CLI — successful migration', () => {
  it('migrates a legacy strategy_objects/standalone_files aggregate to the canonical directory', { timeout: 90000 }, async () => {
    const runDir = makeRunDir()
    writeLegacyMonolith(runDir, LEGACY_FIXTURE)

    const res = runObjectsCli(runDir)

    expect(res.status).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result).toMatchObject({ artifact: 'objects', status: 'migrated', verification: { deep_equal: true } })
    expect(typeof result.source_sha256).toBe('string')
    expect(typeof result.snapshot_sha256).toBe('string')
    expect(existsSync(legacyPathOf(runDir))).toBe(false)
    expect(existsSync(canonicalDirOf(runDir))).toBe(true)
  })

  it('migrates a sub-object-v1 aggregate to the canonical directory', { timeout: 60000 }, async () => {
    const runDir = makeRunDir()
    writeLegacyMonolith(runDir, SUB_OBJECT_V1_FIXTURE)

    const res = runObjectsCli(runDir)

    expect(res.status).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result.status).toBe('migrated')
    const reconstructed = await readObjectsDirectory(canonicalDirOf(runDir))
    expect(reconstructed).toEqual(SUB_OBJECT_V1_FIXTURE)
  })

  it('archives the EXACT legacy bytes (idiosyncratic formatting a reserializer could not reproduce) — source_sha256 matches both the original bytes and the archived file', { timeout: 120000 }, () => {
    const runDir = makeRunDir()
    const bytes = writeLegacyMonolithRawBytes(runDir, LEGACY_FIXTURE_IDIOSYNCRATIC_BYTES)
    const expectedSha = sha256(bytes)

    const res = runObjectsCli(runDir)

    expect(res.status).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result.source_sha256).toBe(expectedSha)
    const archived = readFileSync(archivePathOf(runDir))
    expect(archived.equals(bytes)).toBe(true)
    expect(sha256(archived)).toBe(expectedSha)
    // Regression guard against a parse-then-re-pretty-print impostor: no
    // standard JSON.stringify re-serialization of the parsed aggregate
    // reproduces these exact bytes, so a byte-fidelity check that passed
    // only because it re-derived the same pretty-printer output would fail
    // here — this proves the archive is a RAW copy, not a reserialization.
    for (const indent of [0, 2, 4, '\t']) {
      const reserialized = Buffer.from(JSON.stringify(JSON.parse(bytes.toString('utf8')), null, indent), 'utf8')
      expect(archived.equals(reserialized)).toBe(false)
    }
  })

  it('deep-equal reconstruction — the assembled canonical aggregate equals the original, with an omitted collection key materialized back as []', { timeout: 60000 }, async () => {
    const runDir = makeRunDir()
    const omittingBindings = { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] }
    writeLegacyMonolith(runDir, omittingBindings)

    const res = runObjectsCli(runDir)

    expect(res.status).toBe(0)
    const reconstructed = await readObjectsDirectory(canonicalDirOf(runDir))
    expect(reconstructed.strategy_objects).toEqual(omittingBindings.strategy_objects)
    expect(reconstructed.standalone_files).toEqual([])
    expect(reconstructed.iteration_fixture_bindings).toEqual([])
  })

  it('is idempotent — a second run reports already_migrated with the same hashes', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const runDir = makeRunDir()
    writeLegacyMonolith(runDir, LEGACY_FIXTURE)
    const first = JSON.parse(runObjectsCli(runDir).stdout)

    const res2 = runObjectsCli(runDir)

    expect(res2.status).toBe(0)
    const second = JSON.parse(res2.stdout)
    expect(second.status).toBe('already_migrated')
    expect(second.source_sha256).toBe(first.source_sha256)
    expect(second.snapshot_sha256).toBe(first.snapshot_sha256)
  })
})

describe('migrateObjectsArtifact CLI — coexistence recovery and refusal', () => {
  it('interruption after promotion (equal coexistence): completes by verifying equality then archiving', { timeout: 150000 }, async () => {
    const runDir = makeRunDir()
    const bytes = writeLegacyMonolith(runDir, LEGACY_FIXTURE)
    // Simulate a crash between "canonical promoted" and "monolith archived" —
    // build the SAME content directly via the store, bypassing the migrator.
    await installCanonical(runDir, JSON.parse(bytes.toString('utf8')))
    expect(existsSync(canonicalDirOf(runDir))).toBe(true)
    expect(existsSync(legacyPathOf(runDir))).toBe(true)

    const res = runObjectsCli(runDir)

    expect(res.status).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result.status).toBe('migrated')
    expect(existsSync(legacyPathOf(runDir))).toBe(false)
    expect(readFileSync(archivePathOf(runDir)).equals(bytes)).toBe(true)
  })

  it('unequal coexistence: refuses and touches neither the legacy monolith nor the canonical directory', { timeout: 120000 }, async () => {
    const runDir = makeRunDir()
    const bytes = writeLegacyMonolith(runDir, LEGACY_FIXTURE)
    const different = { ...LEGACY_FIXTURE, strategy_objects: [{ name: 'ZZZ', status: 'pending' }] }
    await installCanonical(runDir, different)

    const res = runObjectsCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/OBJECTS_MIGRATION_COEXISTENCE_MISMATCH/)
    expect(readFileSync(legacyPathOf(runDir)).equals(bytes)).toBe(true) // untouched
    const canonical = await readObjectsDirectory(canonicalDirOf(runDir))
    expect(canonical.strategy_objects).toEqual(different.strategy_objects) // untouched
    expect(existsSync(archivePathOf(runDir))).toBe(false)
  })

  it('malformed input: refuses and leaves the on-disk state untouched', { timeout: 150000 }, () => {
    const runDir = makeRunDir()
    writeFileSync(legacyPathOf(runDir), '{ this is not json', 'utf8')

    const res = runObjectsCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/OBJECTS_MIGRATION_MALFORMED_SOURCE/)
    expect(readFileSync(legacyPathOf(runDir), 'utf8')).toBe('{ this is not json')
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
    expect(existsSync(archivePathOf(runDir))).toBe(false)
  })

  it('absent: a run with no legacy monolith and no canonical directory reports absent with null hashes', { timeout: 90000 }, () => {
    const runDir = makeRunDir()

    const res = runObjectsCli(runDir)

    expect(res.status).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result).toEqual({ artifact: 'objects', status: 'absent', source_sha256: null, snapshot_sha256: null, verification: null })
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
    expect(existsSync(archivePathOf(runDir))).toBe(false)
  })
})

describe('migrateObjectsArtifact CLI — pre-existing archive handling', () => {
  it('accepts a same-byte pre-existing archive (idiosyncratic bytes) and proceeds to migrate', { timeout: 150000 }, () => {
    const runDir = makeRunDir()
    const bytes = writeLegacyMonolithRawBytes(runDir, LEGACY_FIXTURE_IDIOSYNCRATIC_BYTES)
    mkdirSync(join(runDir, 'archive'), { recursive: true })
    writeFileSync(archivePathOf(runDir), bytes) // identical bytes, pre-seeded

    const res = runObjectsCli(runDir)

    expect(res.status).toBe(0)
    const result = JSON.parse(res.stdout)
    expect(result.status).toBe('migrated')
    expect(existsSync(legacyPathOf(runDir))).toBe(false)
    expect(existsSync(canonicalDirOf(runDir))).toBe(true)
    expect(readFileSync(archivePathOf(runDir)).equals(bytes)).toBe(true)
  })

  it('refuses a conflicting pre-existing archive BEFORE mutating the canonical directory', { timeout: 150000 }, () => {
    const runDir = makeRunDir()
    const bytes = writeLegacyMonolith(runDir, LEGACY_FIXTURE)
    mkdirSync(join(runDir, 'archive'), { recursive: true })
    const conflicting = Buffer.from('{"strategy_objects":[],"standalone_files":[]}\n', 'utf8')
    writeFileSync(archivePathOf(runDir), conflicting)

    const res = runObjectsCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/OBJECTS_MIGRATION_ARCHIVE_CONFLICT/)
    expect(existsSync(canonicalDirOf(runDir))).toBe(false) // never promoted
    expect(readFileSync(legacyPathOf(runDir)).equals(bytes)).toBe(true) // untouched
    expect(readFileSync(archivePathOf(runDir)).equals(conflicting)).toBe(true) // untouched
  })
})

describe('migrateRunArtifacts CLI — evidence merge', () => {
  it('writes archive/run-artifact-migration.json as canonical lean JSON with the objects result', { timeout: 60000 }, () => {
    const runDir = makeRunDir()
    writeLegacyMonolith(runDir, LEGACY_FIXTURE)

    const res = runMigrateCli(runDir)

    expect(res.status).toBe(0)
    const raw = readFileSync(evidencePathOf(runDir), 'utf8')
    const parsed = JSON.parse(raw)
    expect(raw).toBe(canonicalLeanJson(parsed)) // lean, sorted, single trailing LF
    expect(parsed.layout_version).toBe(1)
    expect(parsed.artifacts.objects.status).toBe('migrated')
    // Task 18 wired the progress sub-migrator into the same CLI: an
    // object-only run now records an explicit `progress: absent` entry.
    expect(Object.keys(parsed.artifacts).sort()).toEqual(['objects', 'progress'])
    expect(parsed.artifacts.progress.status).toBe('absent')
  })

  it('records an absent objects entry for a run with no objects artifact at all', { timeout: 60000 }, () => {
    const runDir = makeRunDir()

    const res = runMigrateCli(runDir)

    expect(res.status).toBe(0)
    const evidence = JSON.parse(readFileSync(evidencePathOf(runDir), 'utf8'))
    expect(evidence.artifacts.objects).toEqual({ artifact: 'objects', status: 'absent', source_sha256: null, snapshot_sha256: null, verification: null })
  })

  it('atomically merges the objects result without deleting or rewriting an existing progress entry', { timeout: 90000 }, () => {
    const runDir = makeRunDir()
    writeLegacyMonolith(runDir, LEGACY_FIXTURE)
    const preexistingProgress = {
      artifact: 'progress',
      status: 'migrated',
      source_sha256: 'deadbeef'.repeat(8),
      snapshot_sha256: 'beadfeed'.repeat(8),
      verification: { deep_equal: true },
    }
    mkdirSync(join(runDir, 'archive'), { recursive: true })
    writeFileSync(evidencePathOf(runDir), canonicalLeanJson({ layout_version: 1, artifacts: { progress: preexistingProgress } }))
    // Task 18: the combined CLI now ALSO runs the progress sub-migrator,
    // which would truthfully re-record its own entry. Make it REFUSE before
    // its own evidence write (a v2-marked monolith with no coverage manifest
    // to verify against), so the surviving entry proves the OBJECTS merge —
    // and a progress refusal — never deletes or rewrites the other entry.
    writeFileSync(join(runDir, 'test_progress.md'), '<!-- coverage_contract_version: 2 -->\n', 'utf8')

    const res = runMigrateCli(runDir)

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/PROGRESS_VALIDATION_CONTEXT_MISSING/)
    const evidence = JSON.parse(readFileSync(evidencePathOf(runDir), 'utf8'))
    expect(evidence.artifacts.progress).toEqual(preexistingProgress) // byte-for-byte untouched
    expect(evidence.artifacts.objects.status).toBe('migrated')
  })
})

describe('run.sh migrate-run-artifacts dispatch', () => {
  it('dispatches to the node CLI and produces the same merged evidence on disk', { timeout: 60000 }, () => {
    const runDir = makeRunDir()
    writeLegacyMonolith(runDir, LEGACY_FIXTURE)

    const res = runBashMigrate([runDir])

    expect(res.status).toBe(0)
    const evidence = JSON.parse(readFileSync(evidencePathOf(runDir), 'utf8'))
    expect(evidence.artifacts.objects.status).toBe('migrated')
  })

  it('requires a runDir argument', () => {
    const res = runBashMigrate([])

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/requires a runDir/)
  })

  it('errors on a nonexistent runDir rather than creating one', () => {
    const ghostDir = join(tmpdir(), `migrate-objects-ghost-${Date.now()}`)

    const res = runBashMigrate([ghostDir])

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/No run found/)
    expect(existsSync(ghostDir)).toBe(false)
  })

  // Hard rule: migration has no --force escape hatch. An extra CLI argument
  // is a usage error, never a silently-accepted (and silently ignored, or
  // worse — silently honored) option.
  it('has no --force option — an extra argument is a usage error and never reaches the migrator', { timeout: 90000 }, () => {
    const runDir = makeRunDir()
    const bytes = writeLegacyMonolith(runDir, LEGACY_FIXTURE)

    const res = runBashMigrate([runDir, '--force'])

    expect(res.status).not.toBe(0)
    expect(res.stderr).toMatch(/takes no options/)
    expect(readFileSync(legacyPathOf(runDir)).equals(bytes)).toBe(true) // never touched
    expect(existsSync(canonicalDirOf(runDir))).toBe(false)
  })
})
