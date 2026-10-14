import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, statSync, readdirSync, symlinkSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { deflateSync } from 'node:zlib'
import { commitUnit } from '../../lib/unit-commit/atomicUnitCommit.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { appendUnitEndEvent } from '../../lib/unit-commit/commitUnitEvents.mjs'
import { installObjectsManifest, replaceObjectsManifest, readObjectsManifest as repoReadObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

const VALID_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

const pngCrc32 = (bytes) => {
  let crc = 0xffffffff
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)) }
  return (crc ^ 0xffffffff) >>> 0
}
const pngChunk = (type, data) => {
  const name = Buffer.from(type); const length = Buffer.alloc(4); const checksum = Buffer.alloc(4)
  length.writeUInt32BE(data.length); checksum.writeUInt32BE(pngCrc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, checksum])
}
const indexedPng = ({ palette, index = 0 }) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 3
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('PLTE', palette),
    pngChunk('IDAT', deflateSync(Buffer.from([0, index]))), pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'auc-'))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({
    run_id: 'R', started_at: '2026-05-04T00:00:00Z',
  }))
  return dir
}

// Task 8b: Task 8 activated the canonical objects_to_create/ directory store
// for all new runs — seed fixtures through it (installObjectsManifest)
// rather than the legacy objects_to_create.json monolith, so this suite
// exercises the SAME path production runs now take. A dedicated legacy-run
// test below seeds the monolith explicitly (via replaceObjectsManifest) to
// prove the fail-closed OBJECTS_MIGRATION_REQUIRED behavior instead.
async function seedObject(runDir, name, status = 'created') {
  mkdirSync(join(runDir, 'objects', name), { recursive: true })
  writeFileSync(join(runDir, 'objects', name, 'result.json'), JSON.stringify({
    object_name: name, status,
    started_at: '2026-05-04T00:00:00Z',
    completed_at: '2026-05-04T00:01:00Z',
  }))
  await installObjectsManifest(runDir, {
    strategy_objects: [{ name, status: 'in_progress' }],
    standalone_files: [],
  }, { expectedFormat: 'missing' })
  writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-object-creator',
        args: {
          label: `create-object-1-${name}`,
          task: 'x'.repeat(40),
          output_file: join(runDir, 'objects', name, 'result.json'),
        },
        env: { QA_BROWSER_UNIT_ID: name },
      },
    }],
  }))
}

function seedScenario(runDir, id, status = 'pass') {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({
    scenario_id: id, status,
    started_at: '2026-05-04T00:00:00Z',
    completed_at: '2026-05-04T00:01:00Z',
    steps_total: 4, steps_pass: 4,
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-scenario-executor',
        args: {
          label: `execute-${id}`,
          task: 'y'.repeat(40),
          output_file: join(runDir, 'scenarios', id, 'result.json'),
        },
        env: { QA_BROWSER_UNIT_ID: id },
      },
    }],
  }))
}

const subscriptionScenario = (id) => ({
  id,
  subscription_navigation_contract_version: 1,
  v3: { surface: 'Library-SubscriptionList' },
  steps: [{
    action: 'Open the Library subscription list',
    expected_result: 'The subscription list renders without an authentication or environment error',
  }],
})

const subscriptionObservations = (id) => [
  { phase: 'before', status: 'blocked', oracle: 'sidebar_hidden', screenshot: `scenarios/${id}/screenshots/001-subscription-list.png` },
  { phase: 'action', status: 'attempted', oracle: 'sidebar_retry', screenshot: `scenarios/${id}/screenshots/002-subscription-entry-hidden.png` },
  {
    phase: 'final', status: 'pass', oracle: 'no_subscriptions',
    authentication_error_visible: false, environment_error_visible: false,
    screenshot: `scenarios/${id}/screenshots/003-subscription-list-recovered.png`,
  },
]

function seedSubscriptionRecovery(runDir, { id = 'campaign_fcaab110:master', scenario = subscriptionScenario(id), observations = subscriptionObservations(id), createScreenshots = true } = {}) {
  const container = join(runDir, 'scenarios', id)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [scenario] }))
  mkdirSync(join(container, 'screenshots'), { recursive: true })
  if (createScreenshots) {
    for (const observation of observations) {
      if (observation.screenshot.startsWith(`scenarios/${id}/screenshots/`)
          && observation.screenshot.split('/').length === 4) {
        writeFileSync(join(runDir, observation.screenshot), VALID_PNG)
      }
    }
  }
  writeFileSync(join(container, 'result.json'), JSON.stringify({
    scenario_id: id,
    status: 'blocked',
    started_at: '2026-08-02T12:38:00.000Z',
    completed_at: '2026-08-02T12:39:07.000Z',
    steps_total: 1,
    steps_pass: 0,
    subscription_navigation: {
      contract_version: 1,
      surface: 'Library-SubscriptionList', scope: 'navigation-only', recovery_attempts: 1, observations,
    },
    errors: [{ code: 'UI_CONTROL_ABSENT', detail: 'Earlier hidden sidebar diagnostic' }],
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-scenario-executor',
        args: { label: `execute-${id}`, task: 'y'.repeat(40), output_file: join(container, 'result.json') },
        env: { QA_BROWSER_UNIT_ID: id },
      },
    }],
  }))
  return { container, observations }
}

describe('commitUnit — object', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes meta.json into the per-unit container', async () => {
    await seedObject(runDir, 'QA-Foo')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    expect(existsSync(join(runDir, 'objects/QA-Foo/meta.json'))).toBe(true)
    const meta = JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8'))
    expect(meta.object_name).toBe('QA-Foo')
    expect(meta.attempt).toBe(1)
  })

  it('appends object_end event to events.jsonl', async () => {
    await seedObject(runDir, 'QA-Foo')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    const events = await readEvents(runDir)
    const endEv = events.find(e => e.kind === 'object_end' && e.id === 'QA-Foo')
    expect(endEv).toBeDefined()
    expect(endEv.status).toBe('created')
  })

  it('mirrors status into the canonical objects store', async () => {
    await seedObject(runDir, 'QA-Foo', 'partial')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false) // never wrote a legacy monolith
    const manifest = await repoReadObjectsManifest(runDir)
    const entry = manifest.strategy_objects.find(o => o.name === 'QA-Foo')
    expect(entry.status).toBe('partial')
  })

  it('throws RESULT_INVALID when result.json is absent', async () => {
    mkdirSync(join(runDir, 'objects/QA-Missing'), { recursive: true })
    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-Missing', attempt: 1 }).catch(e => e)
    expect(err.code).toBe('RESULT_INVALID')
  })

  it('throws RESULT_INVALID when result.json has unknown status', async () => {
    mkdirSync(join(runDir, 'objects/QA-Bad'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Bad/result.json'), JSON.stringify({ object_name: 'QA-Bad', status: 'unknown_status' }))
    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-Bad', attempt: 1 }).catch(e => e)
    expect(err.code).toBe('RESULT_INVALID')
  })

  it('throws RESULT_INVALID when object result.json has scenario status (pass/fail/blocked)', async () => {
    mkdirSync(join(runDir, 'objects/QA-CrossStatus'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-CrossStatus/result.json'), JSON.stringify({ object_name: 'QA-CrossStatus', status: 'pass' }))
    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-CrossStatus', attempt: 1 }).catch(e => e)
    expect(err.code).toBe('RESULT_INVALID')
  })

  it('commits the orchestrator-owned blocked RETRY_EXHAUSTED object shape', async () => {
    await seedObject(runDir, 'QA-Exhausted')
    writeFileSync(join(runDir, 'objects/QA-Exhausted/result.json'), JSON.stringify({
      object_name: 'QA-Exhausted', status: 'blocked',
      status_reason: {
        code: 'RETRY_EXHAUSTED',
        detail: 'No valid output_path update for 45 minutes across 3 attempts',
      },
      observations: ['Executor exhausted after a Silent-child stall.'], errors: [],
    }))

    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Exhausted', attempt: 3, generation: 3 })

    const events = await readEvents(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    expect(events.find((event) => event.kind === 'object_end' && event.id === 'QA-Exhausted'))
      .toMatchObject({ status: 'blocked', attempt: 3 })
    expect(manifest.strategy_objects[0]).toMatchObject({ status: 'blocked', attempts: 3 })
  })

  it('is idempotent — two commitUnit calls produce exactly one object_end event', async () => {
    await seedObject(runDir, 'QA-Foo')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    const events = await readEvents(runDir)
    const endEvents = events.filter(e => e.kind === 'object_end' && e.id === 'QA-Foo')
    expect(endEvents).toHaveLength(1)
  })

  it('includes screenshots_count in meta.json', async () => {
    await seedObject(runDir, 'QA-Foo')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    const meta = JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/meta.json'), 'utf8'))
    expect(typeof meta.screenshots_count).toBe('number')
  })

  it('writes run_usage.json containing valid JSON after commit', async () => {
    await seedObject(runDir, 'QA-Foo')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    const raw = readFileSync(join(runDir, 'run_usage.json'), 'utf8')
    expect(() => JSON.parse(raw)).not.toThrow()
  })

  it('writes run_usage.json with estimator-derived totals at the top level', async () => {
    await seedObject(runDir, 'QA-Foo')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    // Prompt is 40 chars → 10 input tokens; result.json is small → small output tokens
    expect(usage.totals.total_tokens).toBeGreaterThanOrEqual(10)
    expect(usage.totals.tokens_source).toBe('estimated')
    expect(usage.canonical).toBeUndefined()
  })

  it('writes objects/<unit>/usage.json with estimator-derived shape', async () => {
    await seedObject(runDir, 'QA-Foo')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
    const sidecar = JSON.parse(readFileSync(join(runDir, 'objects/QA-Foo/usage.json'), 'utf8'))
    expect(sidecar.tokens_source).toBe('estimated_chars_div_4')
    expect(sidecar.rate_source).toBeDefined()
    expect(sidecar.input_tokens).toBe(10) // 40 chars / 4
    expect(sidecar.usd_estimate).toBeGreaterThan(0)
    expect(sidecar.duration_ms).toBe(60_000) // started_at → completed_at = 1 minute
  })

  it('writes a degraded sidecar with skip_reason when the spawn manifest is missing', async () => {
    mkdirSync(join(runDir, 'objects/QA-NoManifest'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-NoManifest/result.json'), JSON.stringify({
      object_name: 'QA-NoManifest', status: 'created',
      started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:00:01Z',
    }))
    await installObjectsManifest(runDir, {
      strategy_objects: [{ name: 'QA-NoManifest', status: 'in_progress' }],
      standalone_files: [],
    }, { expectedFormat: 'missing' })
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-NoManifest', attempt: 1 })
    const sidecar = JSON.parse(readFileSync(join(runDir, 'objects/QA-NoManifest/usage.json'), 'utf8'))
    expect(sidecar.tokens_source).toBe('estimator_skipped')
    expect(sidecar.skip_reason).toBe('prompt_not_found')
  })

  it('updates manifest error screenshots after auditing stray root screenshots', async () => {
    await seedObject(runDir, 'QA-Foo', 'partial')
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'), JSON.stringify({
      object_name: 'QA-Foo',
      status: 'partial',
      errors: [
        { code: 'E_SCREEN', message: 'boom', screenshot: 'screenshot-root.png' },
      ],
    }))
    writeFileSync(join(runDir, 'screenshot-root.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))

    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })

    const manifest = await repoReadObjectsManifest(runDir)
    const screenshot = manifest.strategy_objects[0].errors[0].screenshot
    expect(screenshot).toMatch(/^objects\/QA-Foo\/screenshots\/001-root\.png$/)
    expect(existsSync(join(runDir, screenshot))).toBe(true)
  })

  // Task 8b (gap-fix): a run whose only objects artifact is the legacy
  // monolith must fail closed (OBJECTS_MIGRATION_REQUIRED) at the
  // object-status commit rather than silently mutating it — "Any workflow
  // that would mutate a legacy artifact must require explicit migration"
  // (plan-shared-context.md Global Constraints). The monolith itself must be
  // left byte-for-byte untouched, and the .commit.lock released (not stranded).
  it('LEGACY run: commit rejects with OBJECTS_MIGRATION_REQUIRED and leaves the monolith untouched', async () => {
    mkdirSync(join(runDir, 'objects/QA-Legacy'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Legacy/result.json'), JSON.stringify({
      object_name: 'QA-Legacy', status: 'created',
      started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z',
    }))
    await replaceObjectsManifest(runDir, {
      strategy_objects: [{ name: 'QA-Legacy', status: 'in_progress' }],
      standalone_files: [],
    })
    const beforeBytes = readFileSync(join(runDir, 'objects_to_create.json'), 'utf8')

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-Legacy', attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECTS_MIGRATION_REQUIRED')
    expect(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8')).toBe(beforeBytes)
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })

  // Task 8b (gap-fix): existing skip semantics — a run with no objects
  // artifact at all must commit successfully with no manifest write at all
  // (mirrors the "writes a degraded sidecar..." case above, made explicit).
  it('MISSING manifest: commit succeeds and creates no objects artifact', async () => {
    mkdirSync(join(runDir, 'objects/QA-NoArtifact'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-NoArtifact/result.json'), JSON.stringify({
      object_name: 'QA-NoArtifact', status: 'created',
      started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z',
    }))

    await expect(commitUnit({ runDir, kind: 'object', unitId: 'QA-NoArtifact', attempt: 1 })).resolves.toBeDefined()

    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false)
    expect(existsSync(join(runDir, 'objects_to_create'))).toBe(false)
  })
})

describe('commitUnit — scenario', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes meta.json into the scenario container', async () => {
    seedScenario(runDir, 'scenario-01')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1 })
    expect(existsSync(join(runDir, 'scenarios/scenario-01/meta.json'))).toBe(true)
  })

  it('appends scenario_end event to events.jsonl', async () => {
    seedScenario(runDir, 'scenario-01')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1 })
    const events = await readEvents(runDir)
    const endEv = events.find(e => e.kind === 'scenario_end' && e.id === 'scenario-01')
    expect(endEv).toBeDefined()
    expect(endEv.status).toBe('pass')
  })

  it('commits the recovered Library-SubscriptionList final oracle as authoritative and retains the hidden diagnostic', async () => {
    const id = 'campaign_fcaab110:master'
    const { container, observations } = seedSubscriptionRecovery(runDir, { id })

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    const committed = JSON.parse(readFileSync(join(container, 'result.json'), 'utf8'))
    expect(committed.status).toBe('pass')
    expect(committed.subscription_navigation.observations).toEqual(observations)
    expect(committed.errors).toHaveLength(1)
    const events = await readEvents(runDir)
    expect(events.find((event) => event.kind === 'scenario_end' && event.id === id)?.status).toBe('pass')
  })

  it('keeps recovered navigation blocked when one cited screenshot does not exist', async () => {
    const id = 'campaign_missing_shot:master'
    const { container } = seedSubscriptionRecovery(runDir, { id, createScreenshots: false })

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(join(container, 'result.json'), 'utf8')).status).toBe('blocked')
  })

  it('keeps recovered navigation blocked when a cited screenshot traverses outside its unit container', async () => {
    const id = 'campaign_traversal:master'
    const observations = subscriptionObservations(id).map((observation) => (
      observation.phase === 'final'
        ? { ...observation, screenshot: `scenarios/${id}/screenshots/../../other/screenshots/003.png` }
        : observation
    ))
    const { container } = seedSubscriptionRecovery(runDir, { id, observations })

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(join(container, 'result.json'), 'utf8')).status).toBe('blocked')
  })

  it('accepts real absolute screenshot paths when they remain inside the dispatched unit container', async () => {
    const id = 'campaign_absolute_shots:master'
    const relativeObservations = subscriptionObservations(id)
    const observations = relativeObservations.map((observation) => ({
      ...observation, screenshot: join(runDir, observation.screenshot),
    }))
    const { container } = seedSubscriptionRecovery(runDir, { id, observations, createScreenshots: false })
    for (const observation of observations) {
      writeFileSync(observation.screenshot, VALID_PNG)
    }

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(join(container, 'result.json'), 'utf8')).status).toBe('pass')
  })

  it('keeps recovered navigation blocked when files contain only a PNG signature', async () => {
    const id = 'campaign_truncated_png:master'
    const { container, observations } = seedSubscriptionRecovery(runDir, { id, createScreenshots: false })
    for (const observation of observations) {
      writeFileSync(join(runDir, observation.screenshot), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    }

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(join(container, 'result.json'), 'utf8')).status).toBe('blocked')
  })

  it('keeps recovered navigation blocked for JPEG citations outside the hardened PNG contract', async () => {
    const id = 'campaign_jpeg:master'
    const { container } = seedSubscriptionRecovery(runDir, { id })
    const jpg = join(container, 'screenshots', '003-final.jpg')
    writeFileSync(jpg, Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
    const resultPath = join(container, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    const observations = result.subscription_navigation.observations.map((observation) => (
      observation.phase === 'final' ? { ...observation, screenshot: jpg } : observation
    ))
    writeFileSync(resultPath, JSON.stringify({
      ...result, subscription_navigation: { ...result.subscription_navigation, observations },
    }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(resultPath, 'utf8')).status).toBe('blocked')
  })

  it('keeps recovered navigation blocked when all three phases cite the same real image', async () => {
    const id = 'campaign_duplicate_shots:master'
    const same = `scenarios/${id}/screenshots/001-shared.png`
    const observations = subscriptionObservations(id).map((observation) => ({ ...observation, screenshot: same }))
    const { container } = seedSubscriptionRecovery(runDir, { id, observations })

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(join(container, 'result.json'), 'utf8')).status).toBe('blocked')
  })

  it.each([
    ['result.json', (run, container) => join(container, 'result.json')],
    ['a non-image PNG', (_run, container) => {
      const path = join(container, 'screenshots', '003-not-image.png')
      writeFileSync(path, 'not an image')
      return path
    }],
  ])('keeps recovered navigation blocked when final cites %s', async (_label, replacement) => {
    const id = `campaign_bad_image_${_label.replace(/\W/g, '_')}:master`
    const seeded = seedSubscriptionRecovery(runDir, { id })
    const observations = subscriptionObservations(id).map((observation) => (
      observation.phase === 'final' ? { ...observation, screenshot: replacement(runDir, seeded.container) } : observation
    ))
    const resultPath = join(seeded.container, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    writeFileSync(resultPath, JSON.stringify({
      ...result, subscription_navigation: { ...result.subscription_navigation, observations },
    }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(resultPath, 'utf8')).status).toBe('blocked')
  })

  it.each([
    ['an empty indexed palette', indexedPng({ palette: Buffer.alloc(0) })],
    ['a malformed indexed palette', indexedPng({ palette: Buffer.from([0, 0]) })],
    ['an out-of-range indexed pixel', indexedPng({ palette: Buffer.from([0, 0, 0]), index: 1 })],
  ])('keeps recovered navigation blocked for %s', async (_label, png) => {
    const id = `campaign_bad_palette_${_label.replace(/\W/g, '_')}:master`
    const seeded = seedSubscriptionRecovery(runDir, { id })
    const finalPath = join(seeded.container, 'screenshots', '003-indexed.png')
    writeFileSync(finalPath, png)
    const resultPath = join(seeded.container, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    const observations = result.subscription_navigation.observations.map((observation) => (
      observation.phase === 'final' ? { ...observation, screenshot: finalPath } : observation
    ))
    writeFileSync(resultPath, JSON.stringify({
      ...result, subscription_navigation: { ...result.subscription_navigation, observations },
    }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(resultPath, 'utf8')).status).toBe('blocked')
  })

  it('keeps recovered navigation blocked when an in-root symlink resolves outside screenshots', async () => {
    const id = 'campaign_symlink_escape:master'
    const seeded = seedSubscriptionRecovery(runDir, { id })
    const outside = join(runDir, 'outside.png')
    writeFileSync(outside, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    const link = join(seeded.container, 'screenshots', '003-escape.png')
    symlinkSync(outside, link)
    const observations = subscriptionObservations(id).map((observation) => (
      observation.phase === 'final' ? { ...observation, screenshot: link } : observation
    ))
    const resultPath = join(seeded.container, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    writeFileSync(resultPath, JSON.stringify({
      ...result, subscription_navigation: { ...result.subscription_navigation, observations },
    }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(resultPath, 'utf8')).status).toBe('blocked')
  })

  it('keeps recovered navigation blocked when the entire screenshots root is a symlink outside the unit', async () => {
    const id = 'campaign_screenshots_root_escape:master'
    const seeded = seedSubscriptionRecovery(runDir, { id, createScreenshots: false })
    const root = join(seeded.container, 'screenshots')
    rmSync(root, { recursive: true, force: true })
    const outside = join(runDir, 'outside-screenshots')
    mkdirSync(outside, { recursive: true })
    for (const observation of subscriptionObservations(id)) {
      writeFileSync(join(outside, observation.screenshot.split('/').at(-1)), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    }
    symlinkSync(outside, root)

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(join(seeded.container, 'result.json'), 'utf8')).status).toBe('blocked')
  })

  it('normalizes null/non-object current observations to blocked instead of throwing', async () => {
    const id = 'campaign_null_observation:master'
    const seeded = seedSubscriptionRecovery(runDir, { id })
    const resultPath = join(seeded.container, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    writeFileSync(resultPath, JSON.stringify({
      ...result,
      status: 'pass',
      subscription_navigation: {
        ...result.subscription_navigation,
        observations: [result.subscription_navigation.observations[0], null, 'bad'],
      },
    }))

    await expect(commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })).resolves.toBeDefined()
    expect(JSON.parse(readFileSync(resultPath, 'utf8')).status).toBe('blocked')
  })

  it('recommits a promoted current-version result idempotently', async () => {
    const id = 'campaign_recommit_current:master'
    const { container } = seedSubscriptionRecovery(runDir, { id })

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })
    const once = readFileSync(join(container, 'result.json'), 'utf8')
    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(readFileSync(join(container, 'result.json'), 'utf8')).toBe(once)
    expect(JSON.parse(once).status).toBe('pass')
  })

  it('preserves a legacy unversioned pass on recommit even without recovery evidence', async () => {
    const id = 'campaign_recommit_legacy:master'
    const current = subscriptionScenario(id)
    const { subscription_navigation_contract_version: _marker, ...legacyScenario } = current
    const { container } = seedSubscriptionRecovery(runDir, { id, scenario: legacyScenario, createScreenshots: false })
    const resultPath = join(container, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    const { contract_version: _version, recovery_attempts: _recovery, ...legacyNavigation } = result.subscription_navigation
    writeFileSync(resultPath, JSON.stringify({
      ...result, status: 'pass', subscription_navigation: legacyNavigation,
    }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(resultPath, 'utf8')).status).toBe('pass')
  })

  it('blocks a current dispatch that omits the result extension instead of bypassing validation', async () => {
    const id = 'campaign_current_omission:master'
    const { container } = seedSubscriptionRecovery(runDir, { id, createScreenshots: false })
    const resultPath = join(container, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    const { subscription_navigation: _ignored, ...omitted } = result
    writeFileSync(resultPath, JSON.stringify({ ...omitted, status: 'pass' }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(resultPath, 'utf8')).status).toBe('blocked')
  })

  it('does not normalize an unrelated dispatched scenario that spoofs subscription_navigation', async () => {
    const id = 'campaign_unrelated:master'
    const unrelated = { ...subscriptionScenario(id), v3: { surface: 'Library-Dashboard' } }
    const { container } = seedSubscriptionRecovery(runDir, { id, scenario: unrelated })

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    expect(JSON.parse(readFileSync(join(container, 'result.json'), 'utf8')).status).toBe('blocked')
  })
})

describe('commitUnit — timing normalization', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes started_at and completed_at from result.json when timestamps are valid', async () => {
    seedScenario(runDir, 'scenario-01')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1 })
    const meta = JSON.parse(readFileSync(join(runDir, 'scenarios/scenario-01/meta.json'), 'utf8'))
    expect(meta.started_at).toBe('2026-05-04T00:00:00Z')
    expect(meta.completed_at).toBe('2026-05-04T00:01:00Z')
    expect(meta.timing_anomaly).toBe(false)
  })

  it('clamps started_at to completed_at and sets timing_anomaly when timestamps are inverted', async () => {
    mkdirSync(join(runDir, 'scenarios/scenario-inverted'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/scenario-inverted/result.json'), JSON.stringify({
      scenario_id: 'scenario-inverted', status: 'pass',
      started_at: '2026-06-09T08:48:00Z',   // AFTER completed_at — inverted
      completed_at: '2026-06-09T01:00:00Z',
      steps_total: 1, steps_pass: 1,
    }))
    writeFileSync(join(runDir, 'spawn_manifest_exec_scenario-inverted.json'), JSON.stringify({
      requests: [{
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: { label: 'execute-scenario-inverted', task: 'y'.repeat(40), output_file: join(runDir, 'scenarios/scenario-inverted/result.json') },
          env: { QA_BROWSER_UNIT_ID: 'scenario-inverted' },
        },
      }],
    }))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-inverted', attempt: 1 })
    const meta = JSON.parse(readFileSync(join(runDir, 'scenarios/scenario-inverted/meta.json'), 'utf8'))
    expect(meta.timing_anomaly).toBe(true)
    // No prior meta.json → clamp to completed_at
    expect(meta.started_at).toBe('2026-06-09T01:00:00Z')
    expect(meta.completed_at).toBe('2026-06-09T01:00:00Z')
  })

  it('uses prior started_at from existing meta.json when it is <= completed_at (re-open scenario)', async () => {
    mkdirSync(join(runDir, 'scenarios/scenario-reopen'), { recursive: true })
    // Write an existing meta.json simulating a prior run with a valid earlier started_at
    writeFileSync(join(runDir, 'scenarios/scenario-reopen/meta.json'), JSON.stringify({
      scenario_id: 'scenario-reopen',
      started_at: '2026-06-09T00:30:00Z',  // valid: before completed_at
      completed_at: '2026-06-09T00:45:00Z',
    }))
    writeFileSync(join(runDir, 'scenarios/scenario-reopen/result.json'), JSON.stringify({
      scenario_id: 'scenario-reopen', status: 'pass',
      started_at: '2026-06-09T08:48:00Z',   // inverted — stale/corrupt
      completed_at: '2026-06-09T01:00:00Z',
      steps_total: 1, steps_pass: 1,
    }))
    writeFileSync(join(runDir, 'spawn_manifest_exec_scenario-reopen.json'), JSON.stringify({
      requests: [{
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: { label: 'execute-scenario-reopen', task: 'y'.repeat(40), output_file: join(runDir, 'scenarios/scenario-reopen/result.json') },
          env: { QA_BROWSER_UNIT_ID: 'scenario-reopen' },
        },
      }],
    }))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-reopen', attempt: 1 })
    const meta = JSON.parse(readFileSync(join(runDir, 'scenarios/scenario-reopen/meta.json'), 'utf8'))
    expect(meta.timing_anomaly).toBe(true)
    // Prior started_at (00:30) <= completed_at (01:00) → use prior
    expect(meta.started_at).toBe('2026-06-09T00:30:00Z')
    expect(meta.completed_at).toBe('2026-06-09T01:00:00Z')
  })

  it('applies the same timing normalization for object kind', async () => {
    mkdirSync(join(runDir, 'objects/QA-Inverted'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Inverted/result.json'), JSON.stringify({
      object_name: 'QA-Inverted', status: 'created',
      started_at: '2026-06-09T09:00:00Z',  // inverted
      completed_at: '2026-06-09T08:00:00Z',
    }))
    await installObjectsManifest(runDir, {
      strategy_objects: [{ name: 'QA-Inverted', status: 'in_progress' }],
      standalone_files: [],
    }, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
      requests: [{
        openclaw: {
          agentName: 'qa-object-creator',
          args: { label: 'create-object-1-QA-Inverted', task: 'x'.repeat(40), output_file: join(runDir, 'objects/QA-Inverted/result.json') },
          env: { QA_BROWSER_UNIT_ID: 'QA-Inverted' },
        },
      }],
    }))
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Inverted', attempt: 1 })
    const meta = JSON.parse(readFileSync(join(runDir, 'objects/QA-Inverted/meta.json'), 'utf8'))
    expect(meta.timing_anomaly).toBe(true)
    expect(meta.started_at).toBe('2026-06-09T08:00:00Z')
    expect(meta.completed_at).toBe('2026-06-09T08:00:00Z')
  })

  it('sets timing_anomaly: false in meta when timestamps are in order', async () => {
    await seedObject(runDir, 'QA-Normal')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Normal', attempt: 1 })
    const meta = JSON.parse(readFileSync(join(runDir, 'objects/QA-Normal/meta.json'), 'utf8'))
    expect(meta.timing_anomaly).toBe(false)
  })
})

describe('commitUnit — error code normalization', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('normalizes free-text error codes before persisting to the canonical objects store', async () => {
    // seedObject already installs the canonical manifest + spawn manifest for
    // this name; only the result.json content (with errors) differs here.
    await seedObject(runDir, 'QA-NormTest', 'partial')
    writeFileSync(join(runDir, 'objects/QA-NormTest/result.json'), JSON.stringify({
      object_name: 'QA-NormTest',
      status: 'partial',
      errors: [
        { component: 'step-1', code: 'MOVE_TO_ABSENT', message: 'missing', captured_at: '2026-01-01T00:00:00Z' },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))

    await commitUnit({ runDir, kind: 'object', unitId: 'QA-NormTest', attempt: 1 })

    const manifest = await repoReadObjectsManifest(runDir)
    const errors = manifest.strategy_objects.find(o => o.name === 'QA-NormTest').errors
    expect(errors[0].code).toBe('OPERATION_ABSENT')
    expect(errors[0].original_code).toBe('MOVE_TO_ABSENT')
  })

  it('emits a console.warn when an error code is coerced', async () => {
    await seedObject(runDir, 'QA-WarnTest', 'partial')
    writeFileSync(join(runDir, 'objects/QA-WarnTest/result.json'), JSON.stringify({
      object_name: 'QA-WarnTest',
      status: 'partial',
      errors: [
        { component: 'step-2', code: 'BLOCKED_BY_STEP_3', message: 'blocked', captured_at: '2026-01-01T00:00:00Z' },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-WarnTest', attempt: 1 })
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[atomicUnitCommit]'), expect.stringContaining('BLOCKED_BY_STEP_3'))
  })

  it('does NOT throw when error codes are invalid — coerces + records', async () => {
    await seedObject(runDir, 'QA-BadCode', 'partial')
    writeFileSync(join(runDir, 'objects/QA-BadCode/result.json'), JSON.stringify({
      object_name: 'QA-BadCode',
      status: 'partial',
      errors: [
        { component: 'x', code: '', message: 'empty code', captured_at: '2026-01-01T00:00:00Z' },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(commitUnit({ runDir, kind: 'object', unitId: 'QA-BadCode', attempt: 1 })).resolves.not.toThrow()

    const manifest = await repoReadObjectsManifest(runDir)
    const errors = manifest.strategy_objects.find(o => o.name === 'QA-BadCode').errors
    expect(errors[0].code).toBe('OTHER')
  })

  it('does NOT re-warn or re-write result.json on a second commit of an already-coerced unit', async () => {
    await seedObject(runDir, 'QA-Recommit', 'partial')
    writeFileSync(join(runDir, 'objects/QA-Recommit/result.json'), JSON.stringify({
      object_name: 'QA-Recommit',
      status: 'partial',
      errors: [
        { component: 'step-1', code: 'MOVE_TO_ABSENT', message: 'missing', captured_at: '2026-01-01T00:00:00Z' },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const resultPath = join(runDir, 'objects/QA-Recommit/result.json')

    // First commit: coerces MOVE_TO_ABSENT → OPERATION_ABSENT, warns, writes canonical back.
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Recommit', attempt: 1 })
    const coerceWarnsAfterFirst = warnSpy.mock.calls.filter(a => a[0]?.includes('error codes coerced'))
    expect(coerceWarnsAfterFirst).toHaveLength(1)
    // result.json now holds canonical OPERATION_ABSENT + original_code
    const afterFirst = JSON.parse(readFileSync(resultPath, 'utf8'))
    expect(afterFirst.errors[0].code).toBe('OPERATION_ABSENT')
    expect(afterFirst.errors[0].original_code).toBe('MOVE_TO_ABSENT')
    const mtimeAfterFirst = statSync(resultPath).mtimeMs

    warnSpy.mockClear()
    // Ensure any re-write would change mtime (mtime resolution can be coarse)
    await new Promise(r => setTimeout(r, 10))

    // Second commit: errors are already canonical → must NOT warn and must NOT re-write result.json.
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Recommit', attempt: 1 })
    const coerceWarnsAfterSecond = warnSpy.mock.calls.filter(a => a[0]?.includes('error codes coerced'))
    expect(coerceWarnsAfterSecond).toHaveLength(0)
    expect(statSync(resultPath).mtimeMs).toBe(mtimeAfterFirst)
  })

  it('does not warn when all error codes are canonical', async () => {
    await seedObject(runDir, 'QA-Clean', 'partial')
    writeFileSync(join(runDir, 'objects/QA-Clean/result.json'), JSON.stringify({
      object_name: 'QA-Clean',
      status: 'partial',
      errors: [
        { component: 'x', code: 'PRODUCT_GAP', message: 'known gap', captured_at: '2026-01-01T00:00:00Z' },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Clean', attempt: 1 })
    const coerceCalls = warnSpy.mock.calls.filter(args => args[0]?.includes('[atomicUnitCommit]') && args[0]?.includes('coerced'))
    expect(coerceCalls).toHaveLength(0)
  })
})

function seedScenarioAttempt(runDir, id, gen, status = 'pass') {
  const dir = join(runDir, 'scenarios', id, 'attempts', String(gen))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify({
    scenario_id: id, status,
    started_at: '2026-05-04T00:00:00Z',
    completed_at: '2026-05-04T00:01:00Z',
    steps_total: 4, steps_pass: 4,
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: `execute-${id}`, task: 'y'.repeat(40), output_file: join(dir, 'result.json') }, env: { QA_BROWSER_UNIT_ID: id } } }],
  }))
}

describe('commitUnit — findings_captured from per-scenario file (C2)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('counts findings_captured from the per-scenario findings.jsonl', async () => {
    seedScenario(runDir, 'scenario-10', 'pass')
    const sdir = join(runDir, 'scenarios', 'scenario-10')
    writeFileSync(join(sdir, 'findings.jsonl'),
      JSON.stringify({ captured_at: 't1', finding: 'a' }) + '\n' +
      JSON.stringify({ captured_at: 't2', finding: 'b' }) + '\n')
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-10' })
    expect(meta.findings_captured).toBe(2)
  })

  it('findings_captured is 0 when the per-scenario file is absent', async () => {
    seedScenario(runDir, 'scenario-11', 'pass')
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-11' })
    expect(meta.findings_captured).toBe(0)
  })
})

describe('commitUnit — hydrates per-unit findings from the SHARED store by unit_id (#7)', () => {
  let runDir
  let stRunDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => {
    if (stRunDir) rmSync(stRunDir, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('attributes the executor\'s live shared-store findings back to THIS unit and writes the per-unit file', async () => {
    // Production reality: the executor captures findings LIVE into the shared
    // strategyTestRunDir/findings.jsonl (never the per-unit path), tagging each with
    // its unit_id. Nothing wrote scenarios/<id>/findings.jsonl, so findings_captured
    // read 0 for every unit. The committer must hydrate the per-unit file from the
    // shared store, filtering by unit_id (race-safe under parallel lanes).
    stRunDir = mkdtempSync(join(tmpdir(), 'st-hydrate-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'),
      JSON.stringify({ unit_id: 'scenario-20', captured_at: 't1', finding: 'mine-1' }) + '\n' +
      JSON.stringify({ unit_id: 'scenario-21', captured_at: 't2', finding: 'other-lane' }) + '\n' +
      JSON.stringify({ unit_id: 'scenario-20', captured_at: 't3', finding: 'mine-2' }) + '\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_id: 'R', strategy_test_run_dir: stRunDir, started_at: '2026-05-04T00:00:00Z',
    }))
    seedScenario(runDir, 'scenario-20', 'pass')
    // before-cache == shared count so the sync path is not triggered (no real spawn)
    writeFileSync(join(runDir, 'scenarios', 'scenario-20', '.findings_before'), '3', 'utf8')

    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-20' })

    expect(meta.findings_captured).toBe(2)
    const perUnit = readFileSync(join(runDir, 'scenarios', 'scenario-20', 'findings.jsonl'), 'utf8')
      .split('\n').filter(l => l.trim()).map(l => JSON.parse(l))
    expect(perUnit.map(r => r.finding)).toEqual(['mine-1', 'mine-2'])
    // committer-assigned finding_id stamped on the hydrated records
    expect(perUnit.every(r => typeof r.finding_id === 'string' && r.finding_id.length > 0)).toBe(true)
  })

  it('does NOT clobber a per-unit file that already exists (resume / direct write)', async () => {
    stRunDir = mkdtempSync(join(tmpdir(), 'st-noclobber-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'), '') // empty shared store -> owned=0
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_id: 'R', strategy_test_run_dir: stRunDir, started_at: '2026-05-04T00:00:00Z',
    }))
    seedScenario(runDir, 'scenario-22', 'pass')
    writeFileSync(join(runDir, 'scenarios', 'scenario-22', 'findings.jsonl'),
      JSON.stringify({ captured_at: 't1', finding: 'preexisting' }) + '\n')

    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-22' })
    expect(meta.findings_captured).toBe(1)
  })
})

describe('commitUnit — fenced promote (C1)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('promotes the current generation attempt to canonical result.json', async () => {
    seedScenarioAttempt(runDir, 'scenario-01', 2, 'pass')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', generation: 2, attempt: 2 })
    const canonical = JSON.parse(readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8'))
    expect(canonical.status).toBe('pass')
  })

  it('rejects split retry identity before promoting an older generation', async () => {
    const id = 'scenario-split-retry-identity'
    seedScenarioAttempt(runDir, id, 1, 'pass')
    const generationOnePath = join(runDir, 'scenarios', id, 'attempts', '1', 'result.json')
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 2,
    }) + '\n')

    await expect(commitUnit({
      runDir, kind: 'scenario', unitId: id,
      attempt: 2, generation: 1, outputPath: generationOnePath,
    })).rejects.toMatchObject({ code: 'RETRY_IDENTITY_MISMATCH' })

    expect(existsSync(join(runDir, 'scenarios', id, 'result.json'))).toBe(false)
    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
    expect((await readEvents(runDir)).filter((event) => (
      event.kind === 'scenario_end' && event.id === id
    ))).toHaveLength(0)
  })

  it('records provenance for the final canonical result after screenshot auditing', async () => {
    const id = 'scenario-audited-attempt'
    seedScenarioAttempt(runDir, id, 2, 'pass')
    const attemptPath = join(runDir, 'scenarios', id, 'attempts', '2', 'result.json')
    const attempt = JSON.parse(readFileSync(attemptPath, 'utf8'))
    writeFileSync(attemptPath, JSON.stringify({
      ...attempt,
      errors: [{ code: 'PRODUCT_GAP', message: 'visible issue', screenshot: 'screenshot-root.png' }],
    }))
    writeFileSync(join(runDir, 'screenshot-root.png'), VALID_PNG)

    await commitUnit({ runDir, kind: 'scenario', unitId: id, generation: 2, attempt: 2 })

    const canonical = JSON.parse(readFileSync(join(runDir, 'scenarios', id, 'result.json'), 'utf8'))
    const terminal = (await readEvents(runDir)).find((event) => (
      event.kind === 'scenario_end' && event.id === id && event.attempt === 2
    ))
    expect(terminal.canonical_result_sha256).toBe(canonicalResultSha256(canonical))
  })

  it('rejects a stale attempt commit while a newer generation owns the active start', async () => {
    const id = 'scenario-stale-commit'
    seedScenarioAttempt(runDir, id, 1, 'pass')
    const outputPath = join(runDir, 'scenarios', id, 'attempts', '1', 'result.json')
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 1 },
      { kind: 'scenario_attempt_stalled', stage: 'execution', id, scenario_id: id, attempt: 1 },
      { kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 2 },
    ].map(JSON.stringify).join('\n') + '\n')

    await expect(commitUnit({
      runDir, kind: 'scenario', unitId: id, attempt: 1, generation: 1, outputPath,
    })).rejects.toMatchObject({ code: 'ATTEMPT_NOT_ACTIVE' })

    expect(existsSync(join(runDir, 'scenarios', id, 'result.json'))).toBe(false)
    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
    const events = await readEvents(runDir)
    expect(events.filter((event) => event.kind === 'scenario_end' && event.id === id)).toHaveLength(0)
  })

  it('rejects a stale attempt commit after the newer generation has terminally completed', async () => {
    const id = 'scenario-stale-after-terminal'
    seedScenarioAttempt(runDir, id, 1, 'pass')
    const outputPath = join(runDir, 'scenarios', id, 'attempts', '1', 'result.json')
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 1 },
      { kind: 'scenario_attempt_stalled', stage: 'execution', id, scenario_id: id, attempt: 1 },
      { kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 2 },
      { kind: 'scenario_end', stage: 'execution', id, scenario_id: id, attempt: 2, status: 'pass' },
    ].map(JSON.stringify).join('\n') + '\n')

    await expect(commitUnit({
      runDir, kind: 'scenario', unitId: id, attempt: 1, generation: 1, outputPath,
    })).rejects.toMatchObject({ code: 'ATTEMPT_NOT_ACTIVE' })

    expect(existsSync(join(runDir, 'scenarios', id, 'result.json'))).toBe(false)
    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
  })

  it('rejects same-generation recovery from a digestless terminal event', async () => {
    const id = 'scenario-same-generation-recovery'
    seedScenarioAttempt(runDir, id, 2, 'pass')
    const outputPath = join(runDir, 'scenarios', id, 'attempts', '2', 'result.json')
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 2 },
      { kind: 'scenario_end', stage: 'execution', id, scenario_id: id, attempt: 2, status: 'pass' },
    ].map(JSON.stringify).join('\n') + '\n')

    await expect(commitUnit({
      runDir, kind: 'scenario', unitId: id, attempt: 2, generation: 2, outputPath,
    })).rejects.toMatchObject({ code: 'PLANNED_TERMINAL_EVENT_INVALID' })

    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
    expect(existsSync(join(runDir, 'scenarios', id, 'attempts', '2',
      'planned_active_receipt.json'))).toBe(false)
    expect((await readEvents(runDir)).filter((event) => (
      event.kind === 'scenario_end' && event.id === id && event.attempt === 2
    ))).toHaveLength(1)
  })

  it('timestamps fallback end/meta/usage from the admitted attempt mtime, not late commit time', async () => {
    const id = 'scenario-output-time'
    const admittedAt = new Date('2026-08-25T09:17:30.000Z')
    seedScenarioAttempt(runDir, id, 2, 'pass')
    const attemptPath = join(runDir, 'scenarios', id, 'attempts', '2', 'result.json')
    const result = JSON.parse(readFileSync(attemptPath, 'utf8'))
    writeFileSync(attemptPath, JSON.stringify({ ...result, started_at: undefined, completed_at: undefined }))
    utimesSync(attemptPath, admittedAt, admittedAt)
    await readEvents(runDir)
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'scenario_start', stage: 'execution', attempt: 2, id, scenario_id: id,
      timestamp: '2026-08-25T09:00:00.000Z',
    }) + '\n')

    await commitUnit({ runDir, kind: 'scenario', unitId: id, generation: 2, attempt: 2, parallel: true })

    const events = await readEvents(runDir)
    expect(events.find((event) => event.kind === 'scenario_end' && event.id === id)?.timestamp).toBe(admittedAt.toISOString())
    const meta = JSON.parse(readFileSync(join(runDir, 'scenarios', id, 'meta.json'), 'utf8'))
    expect(meta.completed_at).toBe(admittedAt.toISOString())
    expect(meta.orchestrator_completed_at).toBe(admittedAt.toISOString())
    const usage = JSON.parse(readFileSync(join(runDir, 'scenarios', id, 'usage.json'), 'utf8'))
    expect(usage.duration_ms).toBe(17.5 * 60_000)
  })

  it('uses one executor completion timestamp for terminal event, meta, and usage', async () => {
    const id = 'scenario-executor-time'
    const executorCompletedAt = '2026-08-25T09:10:00.000Z'
    const lateMtime = new Date('2026-08-25T09:17:30.000Z')
    await seedScenario(runDir, id)
    const resultPath = join(runDir, 'scenarios', id, 'result.json')
    const result = JSON.parse(readFileSync(resultPath, 'utf8'))
    writeFileSync(resultPath, JSON.stringify({
      ...result,
      started_at: '2026-08-25T09:00:00.000Z',
      completed_at: executorCompletedAt,
    }))
    utimesSync(resultPath, lateMtime, lateMtime)

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1, generation: 1 })

    const events = await readEvents(runDir)
    const meta = JSON.parse(readFileSync(join(runDir, 'scenarios', id, 'meta.json'), 'utf8'))
    const usage = JSON.parse(readFileSync(join(runDir, 'scenarios', id, 'usage.json'), 'utf8'))
    expect(events.find((event) => event.kind === 'scenario_end' && event.id === id)?.timestamp)
      .toBe(executorCompletedAt)
    expect(meta.completed_at).toBe(executorCompletedAt)
    expect(meta.orchestrator_completed_at).toBe(executorCompletedAt)
    expect(usage.duration_ms).toBe(10 * 60_000)
  })

  it('does NOT promote a stale-generation attempt (zombie from gen 1) when current is gen 2', async () => {
    seedScenarioAttempt(runDir, 'scenario-02', 1, 'fail')   // stale zombie
    // current generation is 2, but only gen 1 is present → must not promote
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-02', generation: 2, attempt: 2 }))
      .rejects.toMatchObject({ code: 'RESULT_INVALID' })
    expect(existsSync(join(runDir, 'scenarios', 'scenario-02', 'result.json'))).toBe(false)
  })

  it('back-compat: a run with NO attempts/ dir commits from canonical result.json identically', async () => {
    seedScenario(runDir, 'scenario-03', 'pass')   // legacy: writes scenarios/<id>/result.json directly
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-03' })
    expect(meta.scenario_id).toBe('scenario-03')
    expect(meta.result_path).toBe('scenarios/scenario-03/result.json')
    expect(existsSync(join(runDir, 'scenarios', 'scenario-03', 'meta.json'))).toBe(true)
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(true)
  })

  // Regression pin (checklist-3 Task 3 / A8 scratch isolation, commit 02745767): serial
  // dispatch's buildExecutionRequests unconditionally mkdirs attempts/<gen>/scratch/ for
  // EVERY dispatch (serial and parallel alike), but the serial executor's manifest still
  // points output_file at the CANONICAL scenarios/<id>/result.json, never the attempt dir.
  // Post-dispatch, attempts/<gen>/ exists containing ONLY scratch/ — a bare directory with
  // no result.json in it. Before the fix, presentGenerations counted that generation as
  // "present" from directory existence alone, promoted it, and threw RESULT_INVALID trying
  // to read an attempt result.json that was never written — for a commit that should
  // succeed cleanly off the canonical result. A generation only counts as "present" when
  // attempts/<gen>/result.json actually exists on disk (the exact guard commitBatch.mjs's
  // classifyUnpromoted already applies).
  it('serial-shaped state (attempts/<gen>/scratch/ only, no result.json there) still commits from canonical (regression pin)', async () => {
    seedScenario(runDir, 'scenario-04', 'pass')   // canonical scenarios/scenario-04/result.json
    mkdirSync(join(runDir, 'scenarios', 'scenario-04', 'attempts', '1', 'scratch'), { recursive: true })
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-04', generation: 1, attempt: 1, parallel: false })
    expect(meta.scenario_id).toBe('scenario-04')
    const canonical = JSON.parse(readFileSync(join(runDir, 'scenarios', 'scenario-04', 'result.json'), 'utf8'))
    expect(canonical.status).toBe('pass')
  })

  it('parallel: a real attempt result.json still promotes even when a scratch/ dir sits alongside it', async () => {
    seedScenarioAttempt(runDir, 'scenario-05', 2, 'pass')
    mkdirSync(join(runDir, 'scenarios', 'scenario-05', 'attempts', '2', 'scratch'), { recursive: true })
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-05', generation: 2, attempt: 2, parallel: true })
    const canonical = JSON.parse(readFileSync(join(runDir, 'scenarios', 'scenario-05', 'result.json'), 'utf8'))
    expect(canonical.status).toBe('pass')
  })

  it('stale invariant intact: current-gen scratch-only + an older gen with a real result.json still rejects (no spurious promotion)', async () => {
    seedScenarioAttempt(runDir, 'scenario-06', 1, 'fail')   // older generation, REAL result.json
    mkdirSync(join(runDir, 'scenarios', 'scenario-06', 'attempts', '2', 'scratch'), { recursive: true }) // current gen, scratch-only
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-06', generation: 2, attempt: 2 }))
      .rejects.toMatchObject({ code: 'RESULT_INVALID' })
    expect(existsSync(join(runDir, 'scenarios', 'scenario-06', 'result.json'))).toBe(false)
  })
})

describe('commitUnit — lock lifecycle', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('releases .commit.lock after a successful commit', async () => {
    seedScenario(runDir, 'scenario-01')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01' })
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })

  it('releases .commit.lock when the commit throws (RESULT_INVALID)', async () => {
    mkdirSync(join(runDir, 'scenarios', 'scenario-bad'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-bad', 'result.json'), JSON.stringify({ scenario_id: 'scenario-bad' })) // no status
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-bad' })).rejects.toMatchObject({ code: 'RESULT_INVALID' })
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })
})

// ── Review follow-up (fix A2, Task 3 review) — commitUnitLocked must fail ───
// closed on a v2-shaped unitId with no readable frozen manifest BEFORE any of
// ITS OWN writes (mkdir, attempt promotion, result.json rewrite, object
// status, events, findings) — not merely rely on reconcileFromDisk's own
// guard (unit-commit/reconciler.mjs), which only runs at the very end of
// commitUnitLocked (after events.jsonl has already been appended to). Without
// this guard, a v2-shaped commit with no manifest throws V2_MANIFEST_REQUIRED
// only once it reaches reconcileFromDisk, by which point a scenario_end event
// has ALREADY been written to events.jsonl — a real mutation-before-guard bug,
// reproduced here before the fix (see probe evidence in the fix report).
describe('commitUnit — v2 fail-closed manifest guard runs before any write (fix A2, Task 3 review)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  const V2_UNIT_ID = 'scenario-01--Library-Report--authoring'

  function seedV2ScenarioResult(dir, id) {
    mkdirSync(join(dir, 'scenarios', id), { recursive: true })
    writeFileSync(join(dir, 'scenarios', id, 'result.json'), JSON.stringify({
      scenario_id: id, status: 'pass',
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
      steps_total: 4, steps_pass: 4,
    }))
  }

  it('throws V2_MANIFEST_REQUIRED and writes NOTHING (no meta.json, no events, no run_usage.json)', async () => {
    seedV2ScenarioResult(runDir, V2_UNIT_ID)
    // Deliberately: no coverage_execution_manifest.json.

    const err = await commitUnit({ runDir, kind: 'scenario', unitId: V2_UNIT_ID, attempt: 1 }).catch((e) => e)

    expect(err).toBeInstanceOf(Error)
    expect(err.code).toBe('V2_MANIFEST_REQUIRED')
    expect(existsSync(join(runDir, 'scenarios', V2_UNIT_ID, 'meta.json'))).toBe(false)
    const events = await readEvents(runDir)
    expect(events.filter((e) => e.kind === 'scenario_end' && e.id === V2_UNIT_ID)).toHaveLength(0)
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
  })

  it('leaves the run dir byte-unchanged (result.json + container dir listing untouched)', async () => {
    seedV2ScenarioResult(runDir, V2_UNIT_ID)
    const containerDir = join(runDir, 'scenarios', V2_UNIT_ID)
    const resultBefore = readFileSync(join(containerDir, 'result.json'), 'utf8')
    const entriesBefore = readdirSync(containerDir).sort()

    await commitUnit({ runDir, kind: 'scenario', unitId: V2_UNIT_ID, attempt: 1 }).catch(() => {})

    expect(readFileSync(join(containerDir, 'result.json'), 'utf8')).toBe(resultBefore)
    expect(readdirSync(containerDir).sort()).toEqual(entriesBefore)
  })

  it('releases .commit.lock on the V2_MANIFEST_REQUIRED failure — a subsequent commit does not dead-wait', async () => {
    seedV2ScenarioResult(runDir, V2_UNIT_ID)
    await commitUnit({ runDir, kind: 'scenario', unitId: V2_UNIT_ID, attempt: 1 }).catch(() => {})
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)

    // Restoring a valid manifest lets a subsequent commit for the SAME unit succeed —
    // proof the lock was actually released, not merely absent-by-timing.
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 2,
      execution_units: [{ id: V2_UNIT_ID, coverage_depth: 'master' }],
    }))
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: V2_UNIT_ID, attempt: 1 })).resolves.toBeDefined()
  })

  it('succeeds when a valid frozen manifest is present', async () => {
    seedV2ScenarioResult(runDir, V2_UNIT_ID)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 2,
      execution_units: [{ id: V2_UNIT_ID, coverage_depth: 'master' }],
    }))
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: V2_UNIT_ID, attempt: 1 })
    expect(meta.scenario_id).toBe(V2_UNIT_ID)
  })

  it('never fires for a v1-shaped unitId (plain scenario-NN), even with no manifest', async () => {
    seedScenario(runDir, 'scenario-01')
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1 })).resolves.toBeDefined()
  })

  // ── Final-review finding 1 — the guard reads the v2 signal through ────────
  // isV2UnitId, so every id the CONSTRUCTOR can emit but the grammar refused to
  // recognize (empty mode, whitespace surface — both reachable from a real
  // `Applies to:` line, see executionUnitId.test.mjs) walked straight past it and
  // mutated the run: scenario_end appended, task.json rewritten to status "pass",
  // meta.json written, all with no frozen manifest backing the unit.
  const BYPASSING_UNIT_IDS = [
    ['an empty mode segment', 'scenario-01--Library-Report--'],
    ['a surface containing a space', 'scenario-01--Library Report--authoring'],
  ]

  for (const [label, unitId] of BYPASSING_UNIT_IDS) {
    it(`fires for a constructible v2 unit id with ${label}, writing NOTHING`, async () => {
      seedV2ScenarioResult(runDir, unitId)
      // Deliberately: no coverage_execution_manifest.json.

      const err = await commitUnit({ runDir, kind: 'scenario', unitId, attempt: 1 }).catch((e) => e)

      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')
      expect(existsSync(join(runDir, 'scenarios', unitId, 'meta.json'))).toBe(false)
      const events = await readEvents(runDir)
      expect(events.filter((e) => e.kind === 'scenario_end' && e.id === unitId)).toHaveLength(0)
      expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
    })
  }
})

// ── Final-review finding 2 — an OBJECT commit's unitId is an object/page name, ─
// never v2-shaped by construction, so the hoisted `isV2UnitId(unitId)` guard
// above skipped object commits entirely. The run's v2 identity still made
// reconcileFromDisk throw V2_MANIFEST_REQUIRED at the very end of
// commitUnitLocked — but only AFTER updateObjectStatusLocked had marked the
// manifest entry terminal and object_end had been appended, while meta.json was
// never written. The unit then reads as uncommitted and gets re-dispatched
// against an entry already marked created. C2.6's component-scoped object
// retries make this reachable. The guard must derive the v2 signal from the RUN
// (task.json scenario ids + on-disk scenario result ids), the way
// reconciler.mjs's own guard does, not from the unit id alone.
describe('commitUnit — the v2 guard covers OBJECT commits too (fix A2 review, finding 2)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  const V2_SCENARIO_ID = 'scenario-01--Library-Report--authoring'

  async function seedV2RunWithPendingObject(dir, name) {
    writeFileSync(join(dir, 'task.json'), JSON.stringify({
      run_id: 'R', stages: {}, scenarios: [{ id: V2_SCENARIO_ID, status: 'pending' }],
    }))
    await seedObject(dir, name)
    // Deliberately: no coverage_execution_manifest.json.
  }

  it('throws V2_MANIFEST_REQUIRED without touching the objects manifest or events.jsonl', async () => {
    await seedV2RunWithPendingObject(runDir, 'A')

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'A', attempt: 1 }).catch((e) => e)

    expect(err).toBeInstanceOf(Error)
    expect(err.code).toBe('V2_MANIFEST_REQUIRED')
    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.strategy_objects[0].status).toBe('in_progress')
    const events = await readEvents(runDir)
    expect(events.filter((e) => e.kind === 'object_end' && e.id === 'A')).toHaveLength(0)
    expect(existsSync(join(runDir, 'objects', 'A', 'meta.json'))).toBe(false)
  })

  it('still commits an object normally once the frozen manifest is present', async () => {
    await seedV2RunWithPendingObject(runDir, 'A')
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 2,
      execution_units: [{ id: V2_SCENARIO_ID, coverage_depth: 'master' }],
    }))

    const { meta } = await commitUnit({ runDir, kind: 'object', unitId: 'A', attempt: 1 })
    expect(meta.object_name).toBe('A')
    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.strategy_objects[0].status).toBe('created')
  })

  it('never fires for an object commit in a v1 run (no v2-shaped scenario id anywhere)', async () => {
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      run_id: 'R', stages: {}, scenarios: [{ id: 'scenario-01', status: 'pending' }],
    }))
    await seedObject(runDir, 'A')

    await expect(commitUnit({ runDir, kind: 'object', unitId: 'A', attempt: 1 })).resolves.toBeDefined()
  })
})

describe('commitUnit — finding_id stamp atomic write (F5)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('stamps finding_id on records that lack one, writes atomically (no .tmp file left)', async () => {
    seedScenario(runDir, 'scenario-f5', 'pass')
    const sdir = join(runDir, 'scenarios', 'scenario-f5')
    writeFileSync(join(sdir, 'findings.jsonl'),
      JSON.stringify({ captured_at: 't1', finding: 'x' }) + '\n' +
      JSON.stringify({ captured_at: 't2', finding: 'y', finding_id: 'already' }) + '\n')

    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-f5' })

    const content = readFileSync(join(sdir, 'findings.jsonl'), 'utf8')
    const records = content.trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
    // First record must now have a finding_id
    expect(typeof records[0].finding_id).toBe('string')
    expect(records[0].finding_id.length).toBeGreaterThan(0)
    // Second record should keep the pre-existing finding_id
    expect(records[1].finding_id).toBe('already')
    // No leftover .tmp file
    const entries = readdirSync(sdir)
    const tmpFiles = entries.filter(e => e.endsWith('.tmp'))
    expect(tmpFiles).toHaveLength(0)
  })
})

describe('commitUnit — findings.jsonl malformed lines warn (F9)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('logs a console.warn including unitId and truncated line for a malformed JSONL line — F9', async () => {
    seedScenario(runDir, 'scenario-f9', 'pass')
    const sdir = join(runDir, 'scenarios', 'scenario-f9')
    writeFileSync(join(sdir, 'findings.jsonl'),
      JSON.stringify({ captured_at: 't1', finding: 'good' }) + '\n' +
      'NOT VALID JSON @@@@\n' +
      JSON.stringify({ captured_at: 't2', finding: 'also good' }) + '\n')

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-f9' })

    // Should warn about the bad line
    const warnCalls = warnSpy.mock.calls.flat().join(' ')
    expect(warnCalls).toMatch(/scenario-f9/)
    expect(warnCalls).toMatch(/NOT VALID JSON/)
    // Good lines should still be counted
    expect(meta.findings_captured).toBe(2)
  })
})

describe('commitUnit — findingsSynced fallback (F8)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('findingsSynced_files is [] (not undefined) when sync returns ok:false — F8', async () => {
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-f8-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'), JSON.stringify({ captured_at: '1' }) + '\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_id: 'R', strategy_test_run_dir: stRunDir, started_at: '2026-05-04T00:00:00Z',
    }))
    await seedObject(runDir, 'QA-F8')

    const fakeRepoRoot = mkdtempSync(join(tmpdir(), 'repo-f8-'))
    mkdirSync(join(fakeRepoRoot, 'bin'), { recursive: true })
    const fakeCli = join(fakeRepoRoot, 'bin', 'strategy-test-run')
    // ok:false with NO syncedFiles key — exercises the ?? [] fallback
    writeFileSync(fakeCli, '#!/bin/sh\necho \'{"ok":false,"error":"f8 test"}\'\nexit 0\n')
    chmodSync(fakeCli, 0o755)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env.QA_STRATEGY_TEST_REPO_ROOT = fakeRepoRoot
    try {
      const { meta } = await commitUnit({ runDir, kind: 'object', unitId: 'QA-F8', attempt: 1 })
      // Must be an array (not undefined)
      expect(Array.isArray(meta.findings_synced_files)).toBe(true)
      expect(meta.findings_synced_files).toHaveLength(0)
    } finally {
      delete process.env.QA_STRATEGY_TEST_REPO_ROOT
      rmSync(stRunDir, { recursive: true, force: true })
      rmSync(fakeRepoRoot, { recursive: true, force: true })
    }
  })
})

// ── Checklist 2 / Task 2 (fix A4) — component-aware creator result contract,
// validated BEFORE canonical commit. `components[]` entries carry a wrapper
// `{ component_id, status, verification }`; `verification` is the Task-1
// record (componentReadiness.mjs) that `validateComponentRecord` structurally
// validates and `deriveObjectStatus` derives the object's status from.
function componentEntry(id, status, overrides = {}) {
  return {
    component_id: id,
    status,
    verification: {
      component_id: id,
      verified_field: 'title',
      observed_value: 'Foo',
      verified_at: '2026-05-04T00:00:30Z',
      status,
      evidence_ref: `objects/X/screenshots/001-${id}.png`,
      ...overrides,
    },
  }
}

describe('commitUnit — component-aware object result (checklist 2, Task 2)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('derives status "partial" from mixed ready/failed components and stores components on the manifest entry', async () => {
    await seedObject(runDir, 'QA-Mixed', 'partial')
    writeFileSync(join(runDir, 'objects/QA-Mixed/result.json'), JSON.stringify({
      object_name: 'QA-Mixed',
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))

    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Mixed', attempt: 1 })

    const manifest = await repoReadObjectsManifest(runDir)
    const entry = manifest.strategy_objects.find(o => o.name === 'QA-Mixed')
    expect(entry.status).toBe('partial')
    expect(entry.components).toHaveLength(2)
    expect(entry.components.map(c => c.component_id)).toEqual(['panel', 'grid'])

    const events = await readEvents(runDir)
    const endEv = events.find(e => e.kind === 'object_end' && e.id === 'QA-Mixed')
    expect(endEv.status).toBe('partial')
  })

  // NOTE: top-level `status: 'created'` is included here (agreeing with the derivation)
  // rather than omitted. reconcileFromDisk (called at the end of commitUnitLocked, NOT a
  // Task 2 file — Task 4 owns making it component-aware) still re-derives status from the
  // raw top-level `result.status` with a 'partial' fallback on missing/invalid status; an
  // omitted top-level status would have this test's correctly-derived 'created' immediately
  // overwritten by that not-yet-component-aware reconcile pass. Task 2's own contract (commit
  // validates + derives BEFORE any write) is exercised regardless of what the reconciler does
  // afterward — see the "mixed → partial" test above, whose expected value happens to already
  // match the reconciler's own fallback default.
  it('derives status "created" when every component is ready (top-level status supplied and agreeing)', async () => {
    await seedObject(runDir, 'QA-AllReady', 'partial')
    writeFileSync(join(runDir, 'objects/QA-AllReady/result.json'), JSON.stringify({
      object_name: 'QA-AllReady',
      status: 'created',
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'ready')],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-AllReady', attempt: 1 })
    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.strategy_objects.find(o => o.name === 'QA-AllReady').status).toBe('created')
  })

  it('rejects an invalid component verification record atomically — OBJECT_COMPONENT_EVIDENCE_INVALID, byte-stable run dir', async () => {
    await seedObject(runDir, 'QA-BadEvidence', 'partial')
    const containerDir = join(runDir, 'objects', 'QA-BadEvidence')
    writeFileSync(join(containerDir, 'result.json'), JSON.stringify({
      object_name: 'QA-BadEvidence',
      components: [componentEntry('panel', 'ready', { verified_at: 'not-a-timestamp' })],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    const resultBefore = readFileSync(join(containerDir, 'result.json'), 'utf8')
    const entriesBefore = readdirSync(containerDir).sort()
    const manifestBefore = await repoReadObjectsManifest(runDir)

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-BadEvidence', attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECT_COMPONENT_EVIDENCE_INVALID')
    expect(readFileSync(join(containerDir, 'result.json'), 'utf8')).toBe(resultBefore)
    expect(readdirSync(containerDir).sort()).toEqual(entriesBefore)
    expect(existsSync(join(containerDir, 'meta.json'))).toBe(false)
    const events = await readEvents(runDir)
    expect(events.filter(e => e.kind === 'object_end' && e.id === 'QA-BadEvidence')).toHaveLength(0)
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
    expect(await repoReadObjectsManifest(runDir)).toEqual(manifestBefore)
  })

  it('rejects components: [] with OBJECT_RESULT_COMPONENTS_EMPTY', async () => {
    await seedObject(runDir, 'QA-EmptyComponents', 'partial')
    writeFileSync(join(runDir, 'objects/QA-EmptyComponents/result.json'), JSON.stringify({
      object_name: 'QA-EmptyComponents',
      components: [],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-EmptyComponents', attempt: 1 }).catch((e) => e)
    expect(err.code).toBe('OBJECT_RESULT_COMPONENTS_EMPTY')
  })

  it('rejects a top-level status that conflicts with the derived component status — OBJECT_RESULT_STATUS_CONFLICT', async () => {
    await seedObject(runDir, 'QA-StatusConflict', 'partial')
    writeFileSync(join(runDir, 'objects/QA-StatusConflict/result.json'), JSON.stringify({
      object_name: 'QA-StatusConflict',
      status: 'created', // claims fully created, but one component below failed
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-StatusConflict', attempt: 1 }).catch((e) => e)
    expect(err.code).toBe('OBJECT_RESULT_STATUS_CONFLICT')
  })

  it('accepts a top-level status that AGREES with the derived component status', async () => {
    await seedObject(runDir, 'QA-StatusAgree', 'partial')
    writeFileSync(join(runDir, 'objects/QA-StatusAgree/result.json'), JSON.stringify({
      object_name: 'QA-StatusAgree',
      status: 'partial',
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    await expect(commitUnit({ runDir, kind: 'object', unitId: 'QA-StatusAgree', attempt: 1 })).resolves.toBeDefined()
    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.strategy_objects.find(o => o.name === 'QA-StatusAgree').status).toBe('partial')
  })

  it('rejects a component whose own status disagrees with its verification.status — OBJECT_COMPONENT_STATUS_CONFLICT', async () => {
    await seedObject(runDir, 'QA-CompConflict', 'partial')
    writeFileSync(join(runDir, 'objects/QA-CompConflict/result.json'), JSON.stringify({
      object_name: 'QA-CompConflict',
      components: [componentEntry('panel', 'ready', { status: 'failed' })],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-CompConflict', attempt: 1 }).catch((e) => e)
    expect(err.code).toBe('OBJECT_COMPONENT_STATUS_CONFLICT')
  })

  it('rejects a component-level status of "unverified" — not allowed on fresh creator results — OBJECT_COMPONENT_STATUS_CONFLICT', async () => {
    await seedObject(runDir, 'QA-Unverified', 'partial')
    writeFileSync(join(runDir, 'objects/QA-Unverified/result.json'), JSON.stringify({
      object_name: 'QA-Unverified',
      components: [componentEntry('panel', 'unverified')],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-Unverified', attempt: 1 }).catch((e) => e)
    expect(err.code).toBe('OBJECT_COMPONENT_STATUS_CONFLICT')
  })

  it('regression pin: a legacy result with no components key commits exactly as before', async () => {
    await seedObject(runDir, 'QA-LegacyPin', 'created')
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-LegacyPin', attempt: 1 })
    const manifest = await repoReadObjectsManifest(runDir)
    const entry = manifest.strategy_objects.find(o => o.name === 'QA-LegacyPin')
    expect(entry.status).toBe('created')
    expect(entry.components).toBeUndefined()
  })
})

// ── Checklist 2 / Task 6 (fix A4) — a retry commit's components[] MERGES with the
// canonical entry's PRIOR components[] instead of replacing it outright. The retry prompt
// (objectCreatorBuilder.mjs) scopes the creator subagent to ONLY the previously-failed
// component(s) — "components already verified ready, DO NOT recreate" — so a retry's own
// result.json may legitimately omit every already-ready component entirely.
describe('commitUnit — retry commit merges components[] with the prior entry (checklist 2, Task 6)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a retry result that omits the previously-ready component preserves it verbatim on the manifest entry', async () => {
    await seedObject(runDir, 'QA-Retry', 'partial')
    // First attempt: panel verifies ready, grid verifies failed.
    writeFileSync(join(runDir, 'objects/QA-Retry/result.json'), JSON.stringify({
      object_name: 'QA-Retry',
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    }))
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Retry', attempt: 1 })
    const afterFirst = await repoReadObjectsManifest(runDir)
    const entryAfterFirst = afterFirst.strategy_objects.find(o => o.name === 'QA-Retry')
    expect(entryAfterFirst.status).toBe('partial')
    expect(entryAfterFirst.components).toHaveLength(2)

    // Retry: creator was scoped to ONLY the failed 'grid' component — its result omits
    // 'panel' entirely and reports 'grid' now ready.
    writeFileSync(join(runDir, 'objects/QA-Retry/result.json'), JSON.stringify({
      object_name: 'QA-Retry',
      components: [componentEntry('grid', 'ready', {
        verified_at: '2026-05-04T00:05:00Z',
        evidence_ref: 'objects/QA-Retry/screenshots/002-grid.png',
      })],
      started_at: '2026-05-04T00:04:00Z',
      completed_at: '2026-05-04T00:05:00Z',
    }))
    await commitUnit({ runDir, kind: 'object', unitId: 'QA-Retry', attempt: 2 })

    const afterRetry = await repoReadObjectsManifest(runDir)
    const entry = afterRetry.strategy_objects.find(o => o.name === 'QA-Retry')
    expect(entry.components).toHaveLength(2)
    const panel = entry.components.find(c => c.component_id === 'panel')
    const grid = entry.components.find(c => c.component_id === 'grid')
    // panel's verification is untouched — verbatim from the FIRST attempt.
    expect(panel).toEqual(componentEntry('panel', 'ready'))
    // grid's verification reflects the retry's fresh re-verification.
    expect(grid.status).toBe('ready')
    expect(grid.verification.verified_at).toBe('2026-05-04T00:05:00Z')
    // all components now ready → object-level status derives to 'created'.
    expect(entry.status).toBe('created')
  })
})

// ── Review follow-up (fix A4 review, finding 3) — matrix (sub-object-v1 page) results are
// shaped `{ page_id, status, objects: [{ id, status, components?, errors }], ... }`.
// checkComponentAwareResult previously only ever inspected TOP-LEVEL `result.components`, so a
// page result's per-object `objects[].components[]` never got validated — a page could commit
// with bad/empty per-object component evidence, or a per-object status that contradicts its own
// components, and nothing would catch it. These tests seed NO objects_to_create manifest (the
// "MISSING manifest: commit succeeds" shape already proven above) so the assertions are scoped
// purely to the pre-write validation gate this fix adds, not to manifest-entry wiring (out of
// scope for this task — matrixStatusTransform/reconciler.mjs is Task 4's file).
describe('commitUnit — matrix (sub-object-v1 page) objects[].components validated (fix A4 review, finding 3)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function seedPageResult(dir, pageId, body) {
    const containerDir = join(dir, 'objects', pageId)
    mkdirSync(containerDir, { recursive: true })
    writeFileSync(join(containerDir, 'result.json'), JSON.stringify(body))
    return containerDir
  }

  it('accepts a valid matrix result — components-carrying AND legacy (no-components) objects side by side', async () => {
    seedPageResult(runDir, 'PAGE-Valid', {
      page_id: 'PAGE-Valid',
      status: 'created',
      objects: [
        { id: 'obj1', status: 'created', components: [componentEntry('panel', 'ready')], errors: [] },
        { id: 'obj2', status: 'created', errors: [] }, // no components key → legacy-valid, untouched
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })

    await expect(commitUnit({ runDir, kind: 'object', unitId: 'PAGE-Valid', attempt: 1 })).resolves.toBeDefined()

    const events = await readEvents(runDir)
    const endEv = events.find(e => e.kind === 'object_end' && e.id === 'PAGE-Valid')
    expect(endEv.status).toBe('created')
  })

  it('rejects invalid component verification evidence inside objects[].components — OBJECT_COMPONENT_EVIDENCE_INVALID, byte-stable', async () => {
    const containerDir = seedPageResult(runDir, 'PAGE-BadEvidence', {
      page_id: 'PAGE-BadEvidence',
      status: 'partial',
      objects: [
        { id: 'obj1', status: 'created', components: [componentEntry('panel', 'ready', { verified_at: 'not-a-timestamp' })], errors: [] },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })
    const resultBefore = readFileSync(join(containerDir, 'result.json'), 'utf8')
    const entriesBefore = readdirSync(containerDir).sort()

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'PAGE-BadEvidence', attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECT_COMPONENT_EVIDENCE_INVALID')
    expect(readFileSync(join(containerDir, 'result.json'), 'utf8')).toBe(resultBefore)
    expect(readdirSync(containerDir).sort()).toEqual(entriesBefore)
    expect(existsSync(join(containerDir, 'meta.json'))).toBe(false)
    const events = await readEvents(runDir)
    expect(events.filter(e => e.kind === 'object_end' && e.id === 'PAGE-BadEvidence')).toHaveLength(0)
  })

  it('rejects an empty objects[].components on one object — OBJECT_RESULT_COMPONENTS_EMPTY naming the object id', async () => {
    seedPageResult(runDir, 'PAGE-EmptyComponents', {
      page_id: 'PAGE-EmptyComponents',
      status: 'partial',
      objects: [
        { id: 'obj-empty', status: 'created', components: [], errors: [] },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'PAGE-EmptyComponents', attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECT_RESULT_COMPONENTS_EMPTY')
    expect(err.message).toMatch(/obj-empty/)
  })

  it('rejects an object-level status that conflicts with its derived component status — OBJECT_RESULT_STATUS_CONFLICT naming the object id', async () => {
    seedPageResult(runDir, 'PAGE-StatusConflict', {
      page_id: 'PAGE-StatusConflict',
      status: 'partial',
      objects: [
        {
          id: 'obj-conflict',
          status: 'created', // claims fully created, but one component below failed → derives 'partial'
          components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
          errors: [],
        },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'PAGE-StatusConflict', attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECT_RESULT_STATUS_CONFLICT')
    expect(err.message).toMatch(/obj-conflict/)
  })

  it('rejects a component whose own status disagrees with its verification.status inside objects[] — OBJECT_COMPONENT_STATUS_CONFLICT', async () => {
    seedPageResult(runDir, 'PAGE-CompConflict', {
      page_id: 'PAGE-CompConflict',
      status: 'partial',
      objects: [
        { id: 'obj-compconflict', status: 'created', components: [componentEntry('panel', 'ready', { status: 'failed' })], errors: [] },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'PAGE-CompConflict', attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECT_COMPONENT_STATUS_CONFLICT')
  })

  it('one bad record on the SECOND object of a multi-object page still rejects pre-write', async () => {
    const containerDir = seedPageResult(runDir, 'PAGE-SecondBad', {
      page_id: 'PAGE-SecondBad',
      status: 'partial',
      objects: [
        { id: 'obj-good', status: 'created', components: [componentEntry('panel', 'ready')], errors: [] },
        { id: 'obj-bad', status: 'created', components: [], errors: [] },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })
    const resultBefore = readFileSync(join(containerDir, 'result.json'), 'utf8')

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'PAGE-SecondBad', attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECT_RESULT_COMPONENTS_EMPTY')
    expect(err.message).toMatch(/obj-bad/)
    expect(readFileSync(join(containerDir, 'result.json'), 'utf8')).toBe(resultBefore)
  })
})

// ── Checklist 2 / Task 4 (fix A4) — the page-id gap, end-to-end. Every test above in this
// describe block deliberately seeds NO objects_to_create manifest, so commitUnitLocked's own
// manifest write (updateObjectStatusLocked → updateEntryStatus) is always skipped
// (OBJECTS_MISSING → null) and never exercised. With a REAL sub-object-v1 manifest present —
// the shape every matrix run actually has — unitId is a PAGE id (e.g. "1.2", never any one
// object's id: see objectCreatorBuilder.mjs's buildPageBuilderRequest, which sets
// QA_BROWSER_UNIT_ID to the page id), so that write used to throw
// `unknown object id "1.2"` and fail the ENTIRE commit. Task 4 fixes this at both ends:
// objectsManifest.mjs's updateEntryStatus recognizes a page id and applies per-object updates
// from `fields.objects`, and commitUnitLocked now passes `objects: result.objects` through for
// a page-shaped result.
describe('commitUnit — matrix page-id commit against a REAL sub-object-v1 manifest (fix A4, the page-id gap)', () => {
  const MATRIX_FX = new URL('../fixtures/subObjectV1/matrix.json', import.meta.url).pathname
  const MATRIX_CONTENT = JSON.parse(readFileSync(MATRIX_FX, 'utf8'))
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function seedPageResult(dir, pageId, body) {
    const containerDir = join(dir, 'objects', pageId)
    mkdirSync(containerDir, { recursive: true })
    writeFileSync(join(containerDir, 'result.json'), JSON.stringify(body))
    return containerDir
  }

  it('commits page "1.2" without throwing and updates each of its objects in the manifest', async () => {
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    seedPageResult(runDir, '1.2', {
      page_id: '1.2',
      status: 'created',
      objects: [
        { id: 'PS1_2', status: 'created', components: [componentEntry('panel-stack', 'ready')], errors: [] },
        { id: 'V1_2', status: 'created', errors: [] },
        { id: 'S1_2', status: 'created', errors: [] },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })

    await expect(commitUnit({ runDir, kind: 'object', unitId: '1.2', attempt: 1 })).resolves.toBeDefined()

    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.objects.find((o) => o.id === 'PS1_2')).toMatchObject({ status: 'created', created: true })
    expect(manifest.objects.find((o) => o.id === 'PS1_2').components).toHaveLength(1)
    expect(manifest.objects.find((o) => o.id === 'V1_2')).toMatchObject({ status: 'created', created: true })
    expect(manifest.objects.find((o) => o.id === 'S1_2')).toMatchObject({ status: 'created', created: true })
    // an object on a page that was never committed is untouched (fixture default: 'planned')
    expect(manifest.objects.find((o) => o.id === 'V1_1').status).toBe('planned')
  })

  it('a partially-failed page commits without throwing and keeps the failed object out of created', async () => {
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    seedPageResult(runDir, '1.2', {
      page_id: '1.2',
      status: 'partial',
      objects: [
        { id: 'PS1_2', status: 'created', errors: [] },
        { id: 'V1_2', status: 'created', errors: [] },
        { id: 'S1_2', status: 'failed', errors: [{ component: 'S1_2', code: '-2147217147', detail: 'bind failed', message: 'bind failed' }] },
      ],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })

    await expect(commitUnit({ runDir, kind: 'object', unitId: '1.2', attempt: 1 })).resolves.toBeDefined()

    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.objects.find((o) => o.id === 'S1_2')).toMatchObject({ status: 'failed', created: false })
    expect(manifest.objects.find((o) => o.id === 'PS1_2')).toMatchObject({ status: 'created', created: true })
  })
})

// ── Review follow-up (fix A4 review) — the fenced attempt-promotion copyFile must never
// land a bad-evidence result onto canonical BEFORE checkComponentAwareResult runs. Before
// this fix, commitUnitLocked copied attempts/<gen>/result.json → canonical unconditionally,
// then validated the (now-canonical) copy — so a parallel-lane bad-evidence result mutated the
// canonical file an instant before rejection, visible to any other lane reading canonical in
// that window. The fix reads + validates the attempt's result BEFORE copying; a rejection must
// leave canonical exactly as it was (here: absent — nothing has ever promoted yet).
describe('commitUnit — attempt-promotion validates BEFORE the canonical copyFile (fix A4 review)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function seedObjectAttempt(dir, name, gen, resultBody) {
    const attemptDir = join(dir, 'objects', name, 'attempts', String(gen))
    mkdirSync(attemptDir, { recursive: true })
    writeFileSync(join(attemptDir, 'result.json'), JSON.stringify(resultBody))
  }

  it('rejects bad component evidence in a promotable attempt WITHOUT copying it to canonical result.json', async () => {
    seedObjectAttempt(runDir, 'QA-AttemptBadEvidence', 1, {
      object_name: 'QA-AttemptBadEvidence',
      components: [componentEntry('panel', 'ready', { verified_at: 'not-a-timestamp' })],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })
    const canonicalPath = join(runDir, 'objects', 'QA-AttemptBadEvidence', 'result.json')
    expect(existsSync(canonicalPath)).toBe(false)

    const err = await commitUnit({ runDir, kind: 'object', unitId: 'QA-AttemptBadEvidence', generation: 1, attempt: 1 }).catch((e) => e)

    expect(err.code).toBe('OBJECT_COMPONENT_EVIDENCE_INVALID')
    // The critical assertion: canonical result.json must remain ABSENT — proof the promoting
    // copyFile never ran for a rejected attempt.
    expect(existsSync(canonicalPath)).toBe(false)
  })

  it('still promotes a VALID component-aware attempt to canonical result.json', async () => {
    seedObjectAttempt(runDir, 'QA-AttemptGoodEvidence', 1, {
      object_name: 'QA-AttemptGoodEvidence',
      components: [componentEntry('panel', 'ready')],
      started_at: '2026-05-04T00:00:00Z',
      completed_at: '2026-05-04T00:01:00Z',
    })
    const canonicalPath = join(runDir, 'objects', 'QA-AttemptGoodEvidence', 'result.json')

    await commitUnit({ runDir, kind: 'object', unitId: 'QA-AttemptGoodEvidence', generation: 1, attempt: 1 })

    expect(existsSync(canonicalPath)).toBe(true)
    const canonical = JSON.parse(readFileSync(canonicalPath, 'utf8'))
    expect(canonical.object_name).toBe('QA-AttemptGoodEvidence')
  })
})

describe('commitUnit — findingsSync failure logging', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('does not run findings sync inline when the queued CLI would throw', async () => {
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-throw-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'), JSON.stringify({ captured_at: '1' }) + '\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_id: 'R', strategy_test_run_dir: stRunDir, started_at: '2026-05-04T00:00:00Z',
    }))
    await seedObject(runDir, 'QA-Foo')

    const fakeRepoRoot = mkdtempSync(join(tmpdir(), 'repo-throw-'))
    mkdirSync(join(fakeRepoRoot, 'bin'), { recursive: true })
    const fakeCli = join(fakeRepoRoot, 'bin', 'strategy-test-run')
    // Fake CLI exits non-zero with non-JSON output — triggers SYNC_FINDINGS_BAD_JSON throw
    writeFileSync(fakeCli, '#!/bin/sh\necho "not json"; exit 1\n')
    chmodSync(fakeCli, 0o755)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env.QA_STRATEGY_TEST_REPO_ROOT = fakeRepoRoot
    try {
      await expect(commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })).resolves.not.toThrow()
      const queue = JSON.parse(readFileSync(join(runDir, 'control', 'findings_sync_queue.json'), 'utf8'))
      expect(queue.intents).toHaveLength(1)
      expect(queue.intents[0].status).toBe('pending')
      expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('findings sync'), expect.anything())
    } finally {
      delete process.env.QA_STRATEGY_TEST_REPO_ROOT
      rmSync(stRunDir, { recursive: true, force: true })
      rmSync(fakeRepoRoot, { recursive: true, force: true })
    }
  })

  it('persists a pending intent instead of invoking an ok:false findings sync inline', async () => {
    // Set up: findings_before=0, findings_after=1 so sync is triggered
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-'))
    // findings_before=0 (no .findings_before file)
    // findings_after=1 (write findings.jsonl with one entry)
    writeFileSync(join(stRunDir, 'findings.jsonl'), JSON.stringify({ captured_at: '1' }) + '\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_id: 'R', strategy_test_run_dir: stRunDir, started_at: '2026-05-04T00:00:00Z',
    }))
    await seedObject(runDir, 'QA-Foo')

    // Point QA_STRATEGY_TEST_REPO_ROOT to a dir with a fake strategy-test-run CLI that returns ok:false
    const fakeRepoRoot = mkdtempSync(join(tmpdir(), 'repo-'))
    mkdirSync(join(fakeRepoRoot, 'bin'), { recursive: true })
    const fakeCli = join(fakeRepoRoot, 'bin', 'strategy-test-run')
    writeFileSync(fakeCli, '#!/bin/sh\necho \'{"ok":false,"error":"sync failed"}\'\nexit 0\n')
    chmodSync(fakeCli, 0o755)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env.QA_STRATEGY_TEST_REPO_ROOT = fakeRepoRoot
    try {
      await commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 })
      const queue = JSON.parse(readFileSync(join(runDir, 'control', 'findings_sync_queue.json'), 'utf8'))
      expect(queue.intents).toHaveLength(1)
      expect(queue.intents[0].status).toBe('pending')
      expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('findings sync'), expect.anything())
    } finally {
      delete process.env.QA_STRATEGY_TEST_REPO_ROOT
      rmSync(stRunDir, { recursive: true, force: true })
      rmSync(fakeRepoRoot, { recursive: true, force: true })
    }
  })

  it('persists a durable needs-attention event when the sync intent queue is unreadable', async () => {
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-queue-warning-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'), JSON.stringify({ captured_at: '1' }) + '\n')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_id: 'R', strategy_test_run_dir: stRunDir, started_at: '2026-05-04T00:00:00Z',
    }))
    await seedObject(runDir, 'QA-Foo')
    mkdirSync(join(runDir, 'control'), { recursive: true })
    writeFileSync(join(runDir, 'control', 'findings_sync_queue.json'), '{broken')

    await expect(commitUnit({ runDir, kind: 'object', unitId: 'QA-Foo', attempt: 1 }))
      .resolves.not.toThrow()
    expect(await readEvents(runDir)).toContainEqual(expect.objectContaining({
      kind: 'findings_sync_needs_attention', stage: 'object_creation',
      id: 'QA-Foo', attempt: 1,
    }))
    rmSync(stRunDir, { recursive: true, force: true })
  })
})

describe('commitUnit — run-scoped proven Pause absence', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  const seedPauseFailure = (id, completedAt, screenshot = null) => {
    seedScenario(runDir, id, 'fail')
    const declaration = {
      id,
      title: 'Pause controls in consumption mode',
      steps: [{ action: 'Open More and inspect Pause' }],
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      scenarios: [declaration],
    }))
    const scratchDir = join(runDir, 'scenarios', id, 'attempts/1/scratch')
    mkdirSync(scratchDir, { recursive: true })
    writeFileSync(join(scratchDir, 'dispatched_scenario.json'), JSON.stringify(declaration))
    writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({
      scenario_id: id,
      status: 'fail',
      failure_kind: 'product_assertion',
      started_at: '2026-08-27T00:00:00.000Z',
      completed_at: completedAt,
      steps_total: 1,
      steps_pass: 0,
      errors: [{ code: 'UI_CONTROL_ABSENT', detail: 'Pause is absent', screenshot }],
    }))
  }

  it('does not stamp the registry from task.json when the generation-scoped dispatch is absent', async () => {
    seedPauseFailure('scenario-missing-dispatch', '2026-08-27T00:01:00.000Z')
    rmSync(join(
      runDir, 'scenarios/scenario-missing-dispatch/attempts/1/scratch/dispatched_scenario.json',
    ))

    await commitUnit({
      runDir, kind: 'scenario', unitId: 'scenario-missing-dispatch', attempt: 1, generation: 1,
    })

    expect(existsSync(join(runDir, 'known_absences.json'))).toBe(false)
  })

  it('records the first committed consumption Pause failure with its result evidence pointer', async () => {
    seedPauseFailure('scenario-02', '2026-08-27T00:01:00.000Z')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-02', attempt: 1 })

    expect(JSON.parse(readFileSync(join(runDir, 'known_absences.json'), 'utf8'))).toMatchObject({
      schema_version: 1,
      absences: [{
        key: 'library.pause-consumption-controls',
        error_code: 'UI_CONTROL_ABSENT',
        proving_unit: 'scenario-02',
        evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
      }],
    })
  })

  it('publishes the proof before its terminal event', async () => {
    const id = 'scenario-proof-before-terminal'
    seedPauseFailure(id, '2026-08-27T00:01:00.000Z')

    await commitUnit({
      runDir, kind: 'scenario', unitId: id, attempt: 1,
      _appendUnitEndEvent: async (args) => {
        expect(existsSync(join(runDir, 'known_absences.json'))).toBe(true)
        await appendUnitEndEvent(args)
      },
    })

    expect((await readEvents(runDir)).filter((event) => (
      event.kind === 'scenario_end' && event.id === id
    ))).toHaveLength(1)
  })

  it('does not publish a terminal event when proof registry publication fails', async () => {
    const id = 'scenario-proof-write-failure'
    const registryFault = new Error('injected registry write failure')
    seedPauseFailure(id, '2026-08-27T00:01:00.000Z')

    await expect(commitUnit({
      runDir, kind: 'scenario', unitId: id, attempt: 1,
      _recordKnownAbsence: async () => { throw registryFault },
    })).rejects.toBe(registryFault)

    expect((await readEvents(runDir)).some((event) => (
      event.kind === 'scenario_end' && event.id === id
    ))).toBe(false)
  })

  it('classifies the exact generation-scoped dispatch when task.json is a lean progress projection', async () => {
    const id = 'scenario-lean-task'
    seedPauseFailure(id, '2026-08-27T00:01:00.000Z')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      scenarios: [{ id, title: 'Scenario progress row', status: 'in_progress', testable: false }],
    }))
    const scratchDir = join(runDir, 'scenarios', id, 'attempts/1/scratch')
    mkdirSync(scratchDir, { recursive: true })
    writeFileSync(join(scratchDir, 'dispatched_scenario.json'), JSON.stringify({
      id,
      title: 'Scenario progress row',
      operation: 'Inspect Pause controls in consumption mode',
      setup_steps: [{ action: 'Open the dossier in consumption mode' }],
      checks: [{ check_id: 'pause-control', expected: 'Pause is absent from the More menu' }],
    }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1, generation: 1 })

    expect(JSON.parse(readFileSync(join(runDir, 'known_absences.json'), 'utf8'))).toMatchObject({
      absences: [{ proving_unit: id, error_code: 'UI_CONTROL_ABSENT' }],
    })
  })

  it('keeps the first proof when a later Pause unit commits the same absence', async () => {
    seedPauseFailure('scenario-02', '2026-08-27T00:01:00.000Z')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-02', attempt: 1 })
    seedPauseFailure('scenario-16', '2026-08-27T00:02:00.000Z', 'scenarios/scenario-16/screenshots/pause.png')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-16', attempt: 1 })

    const registry = JSON.parse(readFileSync(join(runDir, 'known_absences.json'), 'utf8'))
    expect(registry.absences).toHaveLength(1)
    expect(registry.absences[0].proving_unit).toBe('scenario-02')
  })

  it('records the canonical screenshot citation after screenshot staging rewrites the result', async () => {
    seedPauseFailure('scenario-shot', '2026-08-27T00:01:00.000Z', 'pause.png')
    writeFileSync(join(runDir, 'pause.png'), VALID_PNG)

    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-shot', attempt: 1 })

    const registry = JSON.parse(readFileSync(join(runDir, 'known_absences.json'), 'utf8'))
    expect(registry.absences[0].evidence.screenshot)
      .toBe('scenarios/scenario-shot/screenshots/001-pause.png')
  })

  it('does not stamp pass results or editor /edit Pause failures', async () => {
    seedScenario(runDir, 'scenario-pass', 'pass')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{
      id: 'scenario-pass', title: 'Pause controls in consumption mode', steps: [],
    }] }))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-pass', attempt: 1 })

    seedPauseFailure('scenario-edit', '2026-08-27T00:03:00.000Z')
    const editorDeclaration = {
      id: 'scenario-edit', title: 'Pause controls', steps: [{ action: 'Open /Library/app/edit/ABC' }],
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [editorDeclaration] }))
    writeFileSync(join(
      runDir, 'scenarios/scenario-edit/attempts/1/scratch/dispatched_scenario.json',
    ), JSON.stringify(editorDeclaration))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-edit', attempt: 1 })

    expect(existsSync(join(runDir, 'known_absences.json'))).toBe(false)
  })

  it('merges a mixed-unit projection into the committed result so the dropped Pause edge remains fail', async () => {
    const id = 'scenario-16'
    seedScenario(runDir, id, 'pass')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{
      id, title: 'Pause and export in consumption mode',
      checks: [{ check_id: 'export', expected: 'Export succeeds' }],
    }] }))
    const citation = {
      key: 'library.pause-consumption-controls', error_code: 'UI_CONTROL_ABSENT', proving_unit: 'scenario-02',
      evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
      recorded_at: '2026-08-27T00:00:00.000Z',
    }
    writeFileSync(join(runDir, 'known_absences.json'), JSON.stringify({ schema_version: 1, absences: [citation] }))
    const scratchDir = join(runDir, 'scenarios', id, 'attempts/1/scratch')
    mkdirSync(scratchDir, { recursive: true })
    writeFileSync(join(scratchDir, 'proven_absence_projection.json'), JSON.stringify({
      schema_version: 1,
      dropped_checks: [{ field: 'checks', index: 0, check_id: 'pause', expected: 'Pause is absent' }],
      citation,
    }))

    await commitUnit({ runDir, kind: 'scenario', unitId: id, attempt: 1 })

    const result = JSON.parse(readFileSync(join(runDir, 'scenarios', id, 'result.json'), 'utf8'))
    expect(result).toMatchObject({
      status: 'fail',
      failure_kind: 'product_assertion',
      errors: [{
        code: 'UI_CONTROL_ABSENT', proving_unit: 'scenario-02',
        evidence: citation.evidence, dropped_checks: [{ check_id: 'pause' }],
      }],
    })
  })
})
