// I/O boundary tests for classifierPromotion.mjs (Task 8 of run-dir-sharding,
// ADR 0027 decision 4). The qa-dep-classifier subagent now writes ONE flat
// JSON file to a staging path this module owns; promoteClassifierOutput
// parses/validates it OUTSIDE any lock, then delegates the actual mutation
// to repository installObjectsManifest (the only thing allowed to touch
// objects_to_create/, always under withCommitLock). See plan-shared-context.md
// Global Constraints: "warn at 128 KiB aggregate classifier output and fail
// at 256 KiB."

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  promoteClassifierOutput,
  classifierStagingOutputPath,
} from '../../lib/object-provisioning/classifierPromotion.mjs'
import { readObjectsManifest, replaceObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { canonicalObjectsDirectory } from '../../lib/object-provisioning/objectsRecovery.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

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

    const result = await promoteClassifierOutput(runDir, stagingPath)

    expect(result.canonicalDirectory).toBe(canonicalObjectsDirectory(runDir))
    expect(result.aggregate).toEqual(FIXTURE)
    expect(await readObjectsManifest(runDir)).toEqual(FIXTURE)
    expect(existsSync(stagingPath)).toBe(false)
  })

  it('accepts pretty-printed JSON from the agent — canonical bytes still come from the store', async () => {
    const runDir = makeRunDir('classifier-promo-pretty-')
    const stagingPath = classifierStagingOutputPath(runDir)
    writeStaging(stagingPath, FIXTURE, { pretty: true })

    await promoteClassifierOutput(runDir, stagingPath)

    expect(await readObjectsManifest(runDir)).toEqual(FIXTURE)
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

    expect(result.aggregate).toEqual(big)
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
    expect(await readObjectsManifest(runDir)).toEqual(FIXTURE)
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
