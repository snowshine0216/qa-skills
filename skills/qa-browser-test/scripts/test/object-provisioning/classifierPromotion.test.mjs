// I/O boundary tests for classifierPromotion.mjs (Task 8 of run-dir-sharding,
// ADR 0027 decision 4). The qa-dep-classifier subagent now writes ONE flat
// JSON file to a staging path this module owns; promoteClassifierOutput
// parses/validates it OUTSIDE any lock, then delegates the actual mutation
// to repository installObjectsManifest (the only thing allowed to touch
// objects_to_create/, always under withCommitLock). See plan-shared-context.md
// Global Constraints: "warn at 128 KiB aggregate classifier output and fail
// at 256 KiB."

import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import {
  promoteClassifierOutput,
  classifierArchivedOutputPath,
  classifierStagingOutputPath,
} from '../../lib/object-provisioning/classifierPromotion.mjs'
import { readObjectsManifest, replaceObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { canonicalObjectsDirectory } from '../../lib/object-provisioning/objectsRecovery.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

// BCIN-8194 Phase 3a Step 1: every promotion now stamps `source_plan_sha256`
// (see the new "plan provenance stamp" describe block below), using the same
// createHash('sha256').update(planBytes ?? '').digest('hex') pattern
// verifyPlanDigest (executionContractV3.mjs) already uses. None of the
// makeRunDir() fixtures below create a context/qa_plan_input.md file, so
// every pre-existing aggregate-equality assertion in this file must expect
// the hash of an ABSENT plan — sha256("") — folded in.
const EMPTY_PLAN_SHA256 = createHash('sha256').update('').digest('hex')

function writePlanContext(runDir, text) {
  const planPath = join(runDir, 'context', 'qa_plan_input.md')
  mkdirSync(dirname(planPath), { recursive: true })
  writeFileSync(planPath, text, 'utf8')
  return planPath
}

const dirs = []
function makeRunDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop(), { recursive: true, force: true })
  }
})

// Writes `text` (already-serialized JSON — pretty or lean) to `stagingPath`,
// creating parent directories first (mirrors the subagent's Write tool).
function writeStagingRaw(stagingPath, text) {
  mkdirSync(dirname(stagingPath), { recursive: true })
  writeFileSync(stagingPath, text, 'utf8')
}

function writeStaging(stagingPath, aggregate, { pretty = false } = {}) {
  writeStagingRaw(stagingPath, JSON.stringify(aggregate, null, pretty ? 2 : undefined))
}

const FIXTURE = {
  strategy_objects: [{ name: 'A', object_type: 'dashboard', source: 'derived_from_plan' }],
  standalone_files: [],
  iteration_fixture_bindings: [],
}

// Pure: append ~20 KB entries to a throwaway aggregate until its canonical
// lean JSON crosses `targetBytes` — deterministic byte-size fixture builder
// for the warn/ceiling policy tests below. Spread across MANY entries
// (rather than one giant one) so no single entry ever approaches
// objectsLayout.mjs's own unrelated 64 KiB per-shard-entry hard ceiling —
// this builder is exercising the classifier's AGGREGATE size policy only.
function buildAggregateAtLeastBytes(targetBytes) {
  const strategy_objects = []
  let aggregate = { strategy_objects, standalone_files: [], iteration_fixture_bindings: [] }
  let bytes = Buffer.byteLength(canonicalLeanJson(aggregate), 'utf8')
  let i = 0
  while (bytes < targetBytes) {
    i += 1
    strategy_objects.push({ name: `Big-${i}`, object_type: 'dashboard', source: 'derived_from_plan', filler: 'x'.repeat(20000) })
    bytes = Buffer.byteLength(canonicalLeanJson(aggregate), 'utf8')
  }
  return aggregate
}

describe('classifierStagingOutputPath', () => {
  it('is <runDir>/.staging/objects-to-create/classifier-output.json', () => {
    expect(classifierStagingOutputPath('/run/abc')).toBe(join('/run/abc', '.staging', 'objects-to-create', 'classifier-output.json'))
  })
})

describe('promoteClassifierOutput — happy path', () => {
  it('promotes valid staged JSON into objects_to_create/ and removes the staging file', async () => {
    const runDir = makeRunDir('classifier-promo-happy-')
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStaging(stagingPath, FIXTURE)

    const result = await promoteClassifierOutput(runDir, stagingPath, { attempt: 2 })

    expect(result.canonicalDirectory).toBe(canonicalObjectsDirectory(runDir))
    expect(result.artifactPaths.map((path) => path.slice(result.canonicalDirectory.length + 1))).toEqual([
      'manifest.json',
      'metadata.json',
      'shards/strategy_objects-01.json',
    ])
    expect(result.aggregate).toEqual({ ...FIXTURE, source_plan_sha256: EMPTY_PLAN_SHA256 })
    expect(await readObjectsManifest(runDir)).toEqual({ ...FIXTURE, source_plan_sha256: EMPTY_PLAN_SHA256 })
    expect(existsSync(stagingPath)).toBe(false)
    expect(JSON.parse(readFileSync(classifierArchivedOutputPath(runDir), 'utf8'))).toEqual(FIXTURE)
    const observed = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(observed.map((row) => row.path)).toEqual([
      ...result.artifactPaths,
      classifierArchivedOutputPath(runDir),
    ])
    expect(observed.every((row) => row.stage === 'dependency_classification' && row.attempt === 2)).toBe(true)
  })

  it('accepts pretty-printed JSON from the agent — canonical bytes still come from the store', async () => {
    const runDir = makeRunDir('classifier-promo-pretty-')
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStaging(stagingPath, FIXTURE, { pretty: true })

    await promoteClassifierOutput(runDir, stagingPath)

    expect(await readObjectsManifest(runDir)).toEqual({ ...FIXTURE, source_plan_sha256: EMPTY_PLAN_SHA256 })
    // The canonical store's own bytes are lean, regardless of the staging file's whitespace.
    const manifestJson = readFileSync(join(canonicalObjectsDirectory(runDir), 'manifest.json'), 'utf8')
    expect(manifestJson).toBe(manifestJson.trim() + '\n')
    expect(manifestJson).not.toContain('  ')
  })

  it('never invokes the store promotion API directly — installing over a pre-existing legacy monolith still fails OBJECTS_ALREADY_EXISTS', async () => {
    const runDir = makeRunDir('classifier-promo-legacy-conflict-')
    await replaceObjectsManifest(runDir, FIXTURE)
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStaging(stagingPath, { ...FIXTURE, strategy_objects: [{ name: 'DIFFERENT', object_type: 'dashboard', source: 'derived_from_plan' }] })

    await expect(promoteClassifierOutput(runDir, stagingPath)).rejects.toMatchObject({ code: 'OBJECTS_ALREADY_EXISTS' })
    // Loser's staging output is preserved for diagnosis.
    expect(existsSync(stagingPath)).toBe(true)
  })
})

describe('promoteClassifierOutput — malformed staging output', () => {
  it('leaves malformed JSON in staging and throws rather than silently promoting', async () => {
    const runDir = makeRunDir('classifier-promo-malformed-')
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStagingRaw(stagingPath, '{ this is not valid json')

    await expect(promoteClassifierOutput(runDir, stagingPath)).rejects.toThrow()
    expect(existsSync(stagingPath)).toBe(true)
    expect(await readObjectsManifest(runDir).catch((err) => err.code)).toBe('OBJECTS_MISSING')
  })
})

describe('promoteClassifierOutput — size policy (plan-shared-context.md: warn 128 KiB / fail 256 KiB)', () => {
  it('promotes normally and does not warn for output well under the 128 KiB threshold', async () => {
    const runDir = makeRunDir('classifier-promo-small-')
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStaging(stagingPath, FIXTURE)

    await promoteClassifierOutput(runDir, stagingPath)

    const events = await readEvents(runDir)
    expect(events.some((e) => e.kind === 'classifier_output_size_warning')).toBe(false)
  })

  it('emits a warning event and still promotes when the aggregate reaches 128 KiB', async () => {
    const runDir = makeRunDir('classifier-promo-warn-')
    const stagingPath = classifierStagingOutputPath(runDir)
    const big = buildAggregateAtLeastBytes(128 * 1024)
    writeStaging(stagingPath, big)

    const result = await promoteClassifierOutput(runDir, stagingPath)

    expect(result.aggregate).toEqual({ ...big, source_plan_sha256: EMPTY_PLAN_SHA256 })
    expect(existsSync(stagingPath)).toBe(false)
    const events = await readEvents(runDir)
    const warning = events.find((e) => e.kind === 'classifier_output_size_warning')
    expect(warning).toBeTruthy()
    expect(warning.stage).toBe('dependency_classification')
    expect(warning.bytes).toBeGreaterThanOrEqual(128 * 1024)
  })

  it('throws CLASSIFIER_OUTPUT_TOO_LARGE at 256 KiB and never installs or deletes staging', async () => {
    const runDir = makeRunDir('classifier-promo-toolarge-')
    const stagingPath = classifierStagingOutputPath(runDir)
    const huge = buildAggregateAtLeastBytes(256 * 1024)
    writeStaging(stagingPath, huge)

    await expect(promoteClassifierOutput(runDir, stagingPath)).rejects.toMatchObject({ code: 'CLASSIFIER_OUTPUT_TOO_LARGE' })

    expect(existsSync(stagingPath)).toBe(true)
    expect(await readObjectsManifest(runDir).catch((err) => err.code)).toBe('OBJECTS_MISSING')
  })
})

describe('promoteClassifierOutput — concurrent promotions (Task 7 locked-install semantics)', () => {
  it('both succeed idempotently when concurrent staging content is identical', async () => {
    const runDir = makeRunDir('classifier-promo-concurrent-identical-')
    const stagingPathA = join(runDir, '.staging', 'objects-to-create', 'classifier-output-a.json')
    const stagingPathB = join(runDir, '.staging', 'objects-to-create', 'classifier-output-b.json')
    writeStaging(stagingPathA, FIXTURE)
    writeStaging(stagingPathB, FIXTURE)

    const [a, b] = await Promise.allSettled([
      promoteClassifierOutput(runDir, stagingPathA),
      promoteClassifierOutput(runDir, stagingPathB),
    ])

    expect(a.status).toBe('fulfilled')
    expect(b.status).toBe('fulfilled')
    expect(await readObjectsManifest(runDir)).toEqual({ ...FIXTURE, source_plan_sha256: EMPTY_PLAN_SHA256 })
    expect(existsSync(stagingPathA)).toBe(false)
    expect(existsSync(stagingPathB)).toBe(false)
  })

  it('exactly one wins when concurrent staging content differs — the loser fails OBJECTS_ALREADY_EXISTS and its staging is preserved', async () => {
    const runDir = makeRunDir('classifier-promo-concurrent-conflict-')
    const stagingPathA = join(runDir, '.staging', 'objects-to-create', 'classifier-output-a.json')
    const stagingPathB = join(runDir, '.staging', 'objects-to-create', 'classifier-output-b.json')
    const aggregateA = { ...FIXTURE, strategy_objects: [{ name: 'A', object_type: 'dashboard', source: 'derived_from_plan' }] }
    const aggregateB = { ...FIXTURE, strategy_objects: [{ name: 'B', object_type: 'dashboard', source: 'derived_from_plan' }] }
    writeStaging(stagingPathA, aggregateA)
    writeStaging(stagingPathB, aggregateB)

    const [a, b] = await Promise.allSettled([
      promoteClassifierOutput(runDir, stagingPathA),
      promoteClassifierOutput(runDir, stagingPathB),
    ])

    const fulfilled = [a, b].filter((r) => r.status === 'fulfilled')
    const rejected = [a, b].filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason).toMatchObject({ code: 'OBJECTS_ALREADY_EXISTS' })

    // The winner's staging file is gone; the loser's staging file remains for diagnosis.
    const aWon = a.status === 'fulfilled'
    expect(existsSync(stagingPathA)).toBe(!aWon)
    expect(existsSync(stagingPathB)).toBe(aWon)
  })
})

// BCIN-8194 Phase 3a Step 1 (plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md,
// Steps #1): stamp objects_to_create with the plan provenance it was derived
// from, at promotion time, so a later step can compare it against the frozen
// v3 manifest's plan_sha256. Reuses verifyPlanDigest's exact hash pattern
// (executionContractV3.mjs) — createHash('sha256').update(planBytes ?? '').
describe('promoteClassifierOutput — plan provenance stamp (BCIN-8194 Phase 3a Step 1)', () => {
  it('stamps source_plan_sha256 matching sha256(context/qa_plan_input.md), built via spread (never mutating aggregate)', async () => {
    const runDir = makeRunDir('classifier-promo-stamp-')
    const planPath = writePlanContext(runDir, '# QA Plan\n\nScenario: does a thing.\n')
    const expectedHash = createHash('sha256').update(readFileSync(planPath)).digest('hex')
    const stagingPath = classifierStagingOutputPath(runDir)
    const stagingSourceJson = JSON.stringify(FIXTURE)
    writeStaging(stagingPath, FIXTURE)

    const result = await promoteClassifierOutput(runDir, stagingPath)

    // The shared FIXTURE constant (used across this whole file) must never
    // be mutated in place — the stamp is added via spread onto a new object.
    expect(JSON.stringify(FIXTURE)).toBe(stagingSourceJson)
    expect(FIXTURE.source_plan_sha256).toBeUndefined()

    expect(result.aggregate.source_plan_sha256).toBe(expectedHash)
    expect(result.aggregate).toEqual({ ...FIXTURE, source_plan_sha256: expectedHash })
  })

  it('never mutates the INTERNAL aggregate object parsed from the staging bytes — the stamp must land via spread onto a new object, not an in-place write', async () => {
    // The previous test's "never mutating aggregate" proof only observed the
    // external FIXTURE constant, which promoteClassifierOutput never gets a
    // reference to — it re-parses the staging file's own bytes into its own
    // `aggregate` object via JSON.parse, so mutating THAT internal object in
    // place (e.g. `aggregate.source_plan_sha256 = hash; return aggregate`
    // instead of `{ ...aggregate, source_plan_sha256: hash }`) could never
    // touch the external FIXTURE and would slip past that assertion. Spy on
    // the global JSON.parse to capture the actual return value of the parse
    // call that reads the staging bytes, then assert THAT object was left
    // untouched.
    const runDir = makeRunDir('classifier-promo-stamp-nomutate-internal-')
    writePlanContext(runDir, '# QA Plan\n\nScenario: does a thing.\n')
    const stagingPath = classifierStagingOutputPath(runDir)
    const stagingSourceJson = JSON.stringify(FIXTURE)
    writeStagingRaw(stagingPath, stagingSourceJson)

    const originalParse = JSON.parse.bind(JSON)
    const parsedFromStagingBytes = []
    const parseSpy = vi.spyOn(JSON, 'parse').mockImplementation((text, reviver) => {
      const value = originalParse(text, reviver)
      // Only capture the specific call parsing the exact staging bytes this
      // test wrote — every other JSON.parse call in the promotion path
      // (e.g. re-reading the installed canonical store) parses different,
      // already-stamped text and must not be confused with it.
      if (text === stagingSourceJson) parsedFromStagingBytes.push(value)
      return value
    })

    let result
    try {
      result = await promoteClassifierOutput(runDir, stagingPath)
    } finally {
      parseSpy.mockRestore()
    }

    expect(parsedFromStagingBytes).toHaveLength(1)
    const internalAggregate = parsedFromStagingBytes[0]
    // This is the object a mutate-in-place implementation would have
    // written the stamp onto directly — proving it is untouched is the
    // actual "never mutating aggregate" guarantee.
    expect(internalAggregate.source_plan_sha256).toBeUndefined()
    expect(result.aggregate.source_plan_sha256).toBeTruthy()
  })

  it('the post-install verification comparison still passes — installed store and returned aggregate agree, stamp included', async () => {
    const runDir = makeRunDir('classifier-promo-stamp-verify-')
    const planPath = writePlanContext(runDir, 'plan revision A')
    const expectedHash = createHash('sha256').update(readFileSync(planPath)).digest('hex')
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStaging(stagingPath, FIXTURE)

    const result = await promoteClassifierOutput(runDir, stagingPath)
    const installed = await readObjectsManifest(runDir)

    expect(installed.source_plan_sha256).toBe(expectedHash)
    expect(canonicalLeanJson(result.aggregate)).toBe(canonicalLeanJson(installed))
  })

  it('falls back to sha256("") when context/qa_plan_input.md is absent — same planBytes ?? \'\' fallback verifyPlanDigest uses', async () => {
    const runDir = makeRunDir('classifier-promo-stamp-noplan-')
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStaging(stagingPath, FIXTURE)

    const result = await promoteClassifierOutput(runDir, stagingPath)

    expect(result.aggregate.source_plan_sha256).toBe(EMPTY_PLAN_SHA256)
  })

  it('is idempotent: re-promoting identical staged content against the same plan bytes succeeds for both callers', async () => {
    const runDir = makeRunDir('classifier-promo-stamp-idempotent-')
    const planPath = writePlanContext(runDir, 'stable plan bytes, unchanged between both promotions')
    const expectedHash = createHash('sha256').update(readFileSync(planPath)).digest('hex')
    const stagingPathA = join(runDir, '.staging', 'objects-to-create', 'classifier-output-a.json')
    const stagingPathB = join(runDir, '.staging', 'objects-to-create', 'classifier-output-b.json')
    writeStaging(stagingPathA, FIXTURE)
    writeStaging(stagingPathB, FIXTURE)

    const [a, b] = await Promise.allSettled([
      promoteClassifierOutput(runDir, stagingPathA),
      promoteClassifierOutput(runDir, stagingPathB),
    ])

    expect(a.status).toBe('fulfilled')
    expect(b.status).toBe('fulfilled')
    expect(a.value.aggregate.source_plan_sha256).toBe(expectedHash)
    expect(b.value.aggregate.source_plan_sha256).toBe(expectedHash)
    expect(await readObjectsManifest(runDir)).toEqual({ ...FIXTURE, source_plan_sha256: expectedHash })
    expect(existsSync(stagingPathA)).toBe(false)
    expect(existsSync(stagingPathB)).toBe(false)
  })
})
