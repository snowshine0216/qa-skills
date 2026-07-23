// Task 9 — frozen BCIN-8194 compatibility suite (release gate for A1-A3: manifest
// identity authority, fail-closed v2 contract + shared eligibility + blocked
// persistence, schema-versioned tagged checks with a legacy freeze path).
//
// This is a heavyweight, machine-local E2E contract test: it drives the REAL
// pipeline entry points (reconcileCli.mjs, showStatus.mjs, runStage.mjs) against
// a REAL run dir frozen before this feature's work started, proving the new
// manifest-schema-versioning machinery makes resuming that run byte-identical
// and staleness-free rather than silently rewriting or fatally hash-mismatching
// it. Every prior fixture in this suite (coverageContractRealPlanSmoke.test.mjs)
// commits its fixture bytes to git and refuses to skip. This file deliberately
// does NOT: the source is `output/qa-browser-test/BCIN-8194/`, a live production
// run directory (1.5MB, real env/credential shape) that must never be committed
// — so `describe.skipIf` here is the correct choice, not the anti-pattern that
// precedent warns against, and `QA_BCIN8194_RUN_DIR` lets any machine that DOES
// have a copy point at it.
//
// READ-ONLY SOURCE CONSTRAINT: everything below operates on `cpSync` TEMP
// COPIES. The frozen source directory is hashed (whole-tree, byte-for-byte)
// before this suite does anything and again after everything below has run —
// asserted equal, proving the original was never touched.
//
// ENV DRIFT — WHY THIS SUITE USES TWO DIFFERENT TEMP COPIES OF THE SAME SOURCE:
// the frozen fixture's `context/environment.json` carries REAL drift — three
// `qa8194-*` library user slots were added to the shared tec-l-1183620 test-user
// inventory AFTER `coverage_execution_manifest.json` was frozen (verified in
// Task 6). `env_build_identity` is embedded verbatim inside the manifest body
// and is covered by `content_hash` (manifestBuilder.mjs's `buildManifestBody`),
// so re-deriving the manifest against the CURRENT (drifted) environment.json
// throws a real "stale manifest" error for a genuine environmental reason —
// nothing to do with schema versioning. The "full re-derivation" describe block
// below neutralizes ONLY its own temp copy's library user slots back to exactly
// what the frozen manifest's own `env_build_identity` recorded, so what it
// asserts is actually "given identical inputs, does a v1 manifest re-derive
// byte-identically via buildManifestLegacy?" — not "does this suite tolerate an
// unrelated environment change?". The negative-control test right below it
// proves the distinction is real: the SAME manifest against the un-neutralized
// drift throws, and the thrown message is about staleness, never schema.
//
// The main reconcile/status/execution-dry-entry describe block below
// deliberately does NOT neutralize its copy's environment.json: this run's
// `test_progress/header.md` (Environment Pool table) was regenerated AFTER the
// drift and depends on the CURRENT environment.json for its own header-parity
// check (progressStore.mjs's `assertHeaderParity`) — neutralizing there would
// swap one unrelated failure for another. Confirmed by hand: none of
// reconcileCli.mjs / showStatus.mjs / `runStage.mjs execution` ever call
// `generateCoverageExecutionManifest` (only the `test_plan` stage handler
// does), so that whole pass never re-derives or re-hashes the manifest at all —
// which is exactly why the manifest bytes must never move under it.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import {
  existsSync, mkdtempSync, rmSync, cpSync, readFileSync, writeFileSync, readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

import { generateCoverageExecutionManifest } from '../lib/pipeline/runStage.mjs'
import { resolveManifestSchemaVersion } from '../lib/coverage-contract/manifestSchemaVersion.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = join(SCRIPT_DIR, '..', 'lib', 'pipeline', 'runStage.mjs')
const RECONCILE_CLI = join(SCRIPT_DIR, '..', 'lib', 'progress-tracking', 'reconcileCli.mjs')
const SHOW_STATUS = join(SCRIPT_DIR, '..', 'lib', 'run-context', 'showStatus.mjs')

const DEFAULT_FROZEN_RUN_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194'
const FROZEN_RUN_DIR = process.env.QA_BCIN8194_RUN_DIR || DEFAULT_FROZEN_RUN_DIR

const MANIFEST_NAME = 'coverage_execution_manifest.json'
const TASK_NAME = 'task.json'
const EVENTS_NAME = 'events.jsonl'
const QUARANTINE_NAME = 'quarantined_scenarios.json'
const SUBPROCESS_TIMEOUT_MS = 30000

// ---------------------------------------------------------------------------
// Read-only I/O helpers — no writes, ever. Kept at the I/O boundary per repo
// convention: each does exactly one filesystem-reading thing.
// ---------------------------------------------------------------------------

function listFilesRecursive(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return listFilesRecursive(full, base)
    if (entry.isFile()) return [relative(base, full).split(sep).join('/')]
    return []
  })
}

// Deterministic whole-tree content hash: sha256 of every file's bytes, joined
// by its relative path in sorted order, then sha256'd again. Two directories
// hash equal iff every relative path and every byte of every file matches.
function hashTree(dir) {
  const files = listFilesRecursive(dir).sort()
  const manifest = files
    .map((relPath) => `${relPath}:${createHash('sha256').update(readFileSync(join(dir, relPath))).digest('hex')}`)
    .join('\n')
  return createHash('sha256').update(manifest).digest('hex')
}

// Pure: drop every dispatch-credential var (including the placeholder values
// test-setup/dispatch-credentials.mjs installs repo-wide for every vitest
// worker) so the execution dry entry deterministically hits the SAME
// "missing required env for dispatch" failure this suite documents, instead of
// silently succeeding under whatever ambient placeholders happen to be set.
function stripCredentialEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !/^QA_(LIBRARY|WEBSTATION|BI)_/.test(key)))
}

// Pure: parse reconcileCli.mjs's `[reconcile] counts: k=v k=v ...` summary line
// into a plain object of numbers, for a before/after totals comparison.
function parseReconcileCounts(stdout) {
  const match = /\[reconcile\] counts: (.+)/.exec(stdout)
  if (!match) return null
  return Object.fromEntries(
    match[1].trim().split(/\s+/).map((pair) => {
      const [key, value] = pair.split('=')
      return [key, Number(value)]
    }),
  )
}

function readJsonFile(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readEventLines(runDir) {
  return readFileSync(join(runDir, EVENTS_NAME), 'utf8').split('\n').filter(Boolean)
}

describe.skipIf(!existsSync(FROZEN_RUN_DIR))('BCIN-8194 frozen-run compatibility (Task 9 release gate)', () => {
  let sourceHashBeforeSuite

  beforeAll(() => {
    sourceHashBeforeSuite = hashTree(FROZEN_RUN_DIR)
  })

  afterAll(() => {
    // The one invariant this entire file exists to prove: nothing above ever
    // wrote to the read-only frozen source, no matter what it did to its copies.
    expect(hashTree(FROZEN_RUN_DIR)).toBe(sourceHashBeforeSuite)
  })

  describe('full manifest re-derivation — env drift neutralized (see file-header doc comment)', () => {
    let neutralDir
    let driftedDir

    beforeAll(() => {
      neutralDir = mkdtempSync(join(tmpdir(), 'bcin8194-manifest-neutral-'))
      cpSync(FROZEN_RUN_DIR, neutralDir, { recursive: true })
      const manifest = readJsonFile(join(neutralDir, MANIFEST_NAME))
      const envPath = join(neutralDir, 'context', 'environment.json')
      const env = readJsonFile(envPath)
      // Neutralize ONLY this copy's library user slots back to exactly what the
      // frozen manifest's own env_build_identity recorded at freeze time.
      env.envs.library.users = manifest.env_build_identity.envs.library.users
      writeFileSync(envPath, JSON.stringify(env, null, 2))

      driftedDir = mkdtempSync(join(tmpdir(), 'bcin8194-manifest-drifted-'))
      cpSync(FROZEN_RUN_DIR, driftedDir, { recursive: true })
    })

    afterAll(() => {
      rmSync(neutralDir, { recursive: true, force: true })
      rmSync(driftedDir, { recursive: true, force: true })
    })

    it('resumes with ZERO staleness once env drift is neutralized: schema v1, matching content_hash, byte-identical manifest', async () => {
      const manifestPath = join(neutralDir, MANIFEST_NAME)
      const before = readFileSync(manifestPath, 'utf8')
      const beforeParsed = JSON.parse(before)

      const result = await generateCoverageExecutionManifest(neutralDir)

      expect(resolveManifestSchemaVersion(result)).toBe(1)
      expect(result.content_hash).toBe(beforeParsed.content_hash)
      expect(readFileSync(manifestPath, 'utf8')).toBe(before)
    })

    it('documents WHY neutralization is required: the SAME manifest against the REAL un-neutralized env drift throws — and it is a legitimate staleness error, never a schema one', async () => {
      let caught = null
      try {
        await generateCoverageExecutionManifest(driftedDir)
      } catch (err) {
        caught = err
      }
      expect(caught).not.toBeNull()
      expect(caught.message).toMatch(/stale manifest/)
      expect(caught.message.toLowerCase()).not.toMatch(/schema/)
      // And the drifted copy's manifest file itself was never touched by the throw.
      expect(readJsonFile(join(driftedDir, MANIFEST_NAME)).content_hash)
        .toBe(readJsonFile(join(FROZEN_RUN_DIR, MANIFEST_NAME)).content_hash)
    })
  })

  describe('reconcile-progress + status + execution dry entry — one shared temp copy', () => {
    let runDir
    let before
    let reconcilePass1Stdout
    let statusResult
    let executionResult
    let reconcilePass2Stdout

    beforeAll(() => {
      runDir = mkdtempSync(join(tmpdir(), 'bcin8194-compat-'))
      cpSync(FROZEN_RUN_DIR, runDir, { recursive: true })

      before = {
        manifestBytes: readFileSync(join(runDir, MANIFEST_NAME)),
        task: readJsonFile(join(runDir, TASK_NAME)),
        eventLines: readEventLines(runDir),
      }

      // 1. A full --reconcile-progress pass.
      const reconcile1 = spawnSync(process.execPath, [RECONCILE_CLI, runDir], {
        encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS,
      })
      reconcilePass1Stdout = reconcile1.stdout

      // 2. A status invocation.
      statusResult = spawnSync(process.execPath, [SHOW_STATUS, runDir], {
        encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS,
      })

      // 3. One runStage.mjs execution dry entry — credentials deliberately
      // stripped so this deterministically hits the real "missing env" gate
      // (manifestPreflight.mjs's assertRequiredEnv) rather than an ambient
      // placeholder happening to satisfy it.
      executionResult = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
        encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS, env: stripCredentialEnv(process.env),
      })

      // A second reconcile pass, run AFTER status + execution have already
      // materialized/mutated task.json — for the totals-stability assertion.
      const reconcile2 = spawnSync(process.execPath, [RECONCILE_CLI, runDir], {
        encoding: 'utf8', timeout: SUBPROCESS_TIMEOUT_MS,
      })
      reconcilePass2Stdout = reconcile2.stdout
    })

    afterAll(() => {
      rmSync(runDir, { recursive: true, force: true })
    })

    it('classifies the frozen (pre-existing) manifest as legacy schema v1', () => {
      const manifest = JSON.parse(before.manifestBytes.toString('utf8'))
      expect(manifest.manifest_schema_version).toBeUndefined()
      expect(resolveManifestSchemaVersion(manifest)).toBe(1)
    })

    it('reconcile-progress and status both run cleanly (sanity: the pass this suite pins actually executed)', () => {
      expect(reconcilePass1Stdout).toMatch(/\[reconcile\] scenarios updated:/)
      expect(statusResult.status).toBe(0)
    })

    it('the execution dry entry legitimately fails on missing credentials, never on schema staleness', () => {
      expect(executionResult.status).not.toBe(0)
      expect(executionResult.stderr).toMatch(/Missing required env for dispatch/)
    })

    it('never mentions schema staleness across reconcile, status, or the execution dry entry', () => {
      const combined = [
        reconcilePass1Stdout, statusResult.stdout, statusResult.stderr,
        executionResult.stdout, executionResult.stderr, reconcilePass2Stdout,
      ].join('\n')
      expect(combined).not.toMatch(/stale manifest/i)
    })

    it('coverage_execution_manifest.json bytes are byte-for-byte unchanged after the full pass', () => {
      const after = readFileSync(join(runDir, MANIFEST_NAME))
      expect(after.equals(before.manifestBytes)).toBe(true)
    })

    it('events.jsonl is append-only: every prior line stays byte-identical, nothing is ever rewritten', () => {
      const afterLines = readEventLines(runDir)
      expect(afterLines.length).toBeGreaterThanOrEqual(before.eventLines.length)
      expect(afterLines.slice(0, before.eventLines.length)).toEqual(before.eventLines)
    })

    it('no scenario_start event is appended for any unit that was already terminal before this pass', () => {
      const beforeTerminalIds = new Set(
        (before.task.scenarios || [])
          .filter((s) => s.status !== 'pending' && s.status !== 'error')
          .map((s) => s.id),
      )
      const afterLines = readEventLines(runDir)
      const newEvents = afterLines.slice(before.eventLines.length).map((line) => JSON.parse(line))
      const scenarioStartIds = newEvents.filter((e) => e.kind === 'scenario_start').map((e) => e.scenario_id)
      expect(scenarioStartIds.some((id) => beforeTerminalIds.has(id))).toBe(false)
      // This fixture froze before Stage 6 ever dispatched a single unit (task.json's
      // execution stage is still "pending"), so there are zero terminal units to
      // begin with — the stronger, fixture-specific fact is that NO scenario_start
      // fires at all without real credentials.
      expect(scenarioStartIds.length).toBe(0)
    })

    it('every task.stages entry that was already completed stays byte-identical (status + timestamps)', () => {
      const afterTask = readJsonFile(join(runDir, TASK_NAME))
      const completedStageNames = Object.entries(before.task.stages)
        .filter(([, stage]) => stage.status === 'completed')
        .map(([name]) => name)
      // Sanity: the fixture actually carries completed stages to protect —
      // otherwise this check would pass vacuously and prove nothing.
      expect(completedStageNames.length).toBeGreaterThan(0)
      for (const name of completedStageNames) {
        expect(afterTask.stages[name]).toEqual(before.task.stages[name])
      }
    })

    it('no quarantined_scenarios.json is created — every materialized unit belongs to the frozen manifest', () => {
      expect(existsSync(join(runDir, QUARANTINE_NAME))).toBe(false)
    })

    it('status totals are stable: a reconcile-progress pass run before vs. after the status+execution sequence reports identical counts', () => {
      const countsBefore = parseReconcileCounts(reconcilePass1Stdout)
      const countsAfter = parseReconcileCounts(reconcilePass2Stdout)
      expect(countsBefore).not.toBeNull()
      expect(countsAfter).toEqual(countsBefore)
    })
  })
})
