import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  appendStartEvent, appendEndEvent, appendEvent, readEvents, resolveActiveUnitStart,
} from '../../lib/unit-commit/eventsLogger.mjs'

describe('eventsLogger', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appendStartEvent creates events.jsonl with one line', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    const raw = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(raw.trim().split('\n')).toHaveLength(1)
    const event = JSON.parse(raw.trim().split('\n')[0])
    expect(event).toEqual({ kind: 'start', stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
  })

  it('appendEndEvent appends after start', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:01.500Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map(e => e.kind)).toEqual(['start', 'end'])
  })

  it('is idempotent — duplicate (stage, attempt, kind) is skipped', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:05.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-04-25T08:00:00.000Z')
  })

  it('appendEndEvent is idempotent — duplicate end event keeps first timestamp', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:01.000Z' })
    await appendEndEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:10.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events[1].kind).toBe('end')
    expect(events[1].timestamp).toBe('2026-04-25T08:00:01.000Z')
  })

  it('allows distinct attempts for the same stage', async () => {
    await appendStartEvent(runDir, { stage: 'review', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    await appendEndEvent(runDir, { stage: 'review', attempt: 1, timestamp: '2026-04-25T08:00:05.000Z' })
    await appendStartEvent(runDir, { stage: 'review', attempt: 2, timestamp: '2026-04-25T08:01:00.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(3)
  })

  it('readEvents returns [] when events.jsonl is missing', async () => {
    const events = await readEvents(runDir)
    expect(events).toEqual([])
  })

  it('readEvents re-throws non-ENOENT errors (e.g. EISDIR)', async () => {
    // Place a directory where the file should be to trigger EISDIR
    mkdirSync(join(runDir, 'events.jsonl'))
    await expect(readEvents(runDir)).rejects.toThrow()
  })

  it('readEvents skips malformed lines (defensive)', async () => {
    await appendStartEvent(runDir, { stage: 'init', attempt: 1, timestamp: '2026-04-25T08:00:00.000Z' })
    const path = join(runDir, 'events.jsonl')
    const raw = readFileSync(path, 'utf8')
    writeFileSync(path, raw + 'not-json\n', 'utf8')
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
  })
})

describe('eventsLogger — D3-pre id-keyed idempotency', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-d3-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('two events with same kind+stage+attempt but different id both append', async () => {
    await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'scenario-01', timestamp: '2026-04-26T00:00:00.000Z' })
    await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'scenario-02', timestamp: '2026-04-26T00:00:01.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map(e => e.id)).toEqual(['scenario-01', 'scenario-02'])
  })

  it('events with same kind+stage+attempt+id deduplicate', async () => {
    await appendEvent(runDir, { kind: 'progress', stage: 'execution', attempt: 1, id: '1', timestamp: '2026-04-26T00:00:00.000Z' })
    await appendEvent(runDir, { kind: 'progress', stage: 'execution', attempt: 1, id: '1', timestamp: '2026-04-26T00:00:59.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-04-26T00:00:00.000Z')
  })

  it('events with absent id preserve legacy keying (start::execution::1 still dedupes)', async () => {
    await appendStartEvent(runDir, { stage: 'execution', attempt: 1, timestamp: '2026-04-26T00:00:00.000Z' })
    await appendStartEvent(runDir, { stage: 'execution', attempt: 1, timestamp: '2026-04-26T00:00:59.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
  })
})

describe('resolveActiveUnitStart', () => {
  it('keeps a newer attempt active when an older terminal event arrives late', () => {
    const events = [
      { kind: 'scenario_start', stage: 'execution', id: 'shared', attempt: 1, output_path: '/canonical' },
      { kind: 'scenario_attempt_stalled', stage: 'execution', id: 'shared', attempt: 1 },
      { kind: 'scenario_start', stage: 'execution', id: 'shared', attempt: 2, output_path: '/attempt-2' },
      { kind: 'scenario_end', stage: 'execution', id: 'shared', attempt: 1 },
    ]

    expect(resolveActiveUnitStart(events, { kind: 'scenario', unitId: 'shared', attempt: 2 }))
      .toMatchObject({ attempt: 2, output_path: '/attempt-2' })
  })

  it('does not correlate a same-id scenario start to an object commit', () => {
    const events = [
      { kind: 'scenario_start', stage: 'execution', id: 'shared', attempt: 1, output_path: '/scenario' },
      { kind: 'object_start', stage: 'object_creation', id: 'shared', attempt: 1, output_path: '/object' },
    ]

    expect(resolveActiveUnitStart(events, { kind: 'object', unitId: 'shared', attempt: 1 })?.output_path)
      .toBe('/object')
  })

  it('returns undefined when the matching active legacy start has no output path', () => {
    const events = [
      { kind: 'scenario_start', stage: 'execution', id: 'legacy', attempt: 1 },
    ]

    expect(resolveActiveUnitStart(events, { kind: 'scenario', unitId: 'legacy', attempt: 1 })?.output_path)
      .toBeUndefined()
  })
})

import {
  appendObjectStartEvent, appendObjectEndEvent, appendScenarioStartEvent, appendSpawnEvent,
} from '../../lib/unit-commit/eventsLogger.mjs'

describe('appendEvent locking', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'evt-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('acquires the commit lock by default (lock is gone after the call)', async () => {
    await appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'x' })
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
    expect(await readEvents(runDir)).toHaveLength(1)
  })

  it('does NOT acquire the lock when locked:true (caller already holds it)', async () => {
    // Forge a held lock; with locked:true the append must NOT block on it.
    writeFileSync(join(runDir, '.commit.lock'), JSON.stringify({ pid: process.pid, hostname: 'h', acquired_at: Date.now() }))
    await appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'y' }, { locked: true })
    expect(await readEvents(runDir)).toHaveLength(1)
    // the forged lock is untouched (we did not acquire/release it)
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(true)
  })

  it('two concurrent default appends do not lose updates', async () => {
    await Promise.all([
      appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'a' }),
      appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'b' }),
    ])
    const ids = (await readEvents(runDir)).map(e => e.id).sort()
    expect(ids).toEqual(['a', 'b'])
  })
})

describe('eventsLogger — object_start / object_end / spawn (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-pu-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appendObjectStartEvent writes kind:object_start with id keyed on object_name', async () => {
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({
      kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'QA-Foo',
      object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:00.000Z', unit_kind: 'object',
    })
  })

  it('start events persist their correlated output path without changing idempotency', async () => {
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 2, scenario_id: 'scenario-01',
      outputPath: '/run/scenarios/scenario-01/attempts/2/result.json', timestamp: 't1',
    })
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 2, scenario_id: 'scenario-01',
      outputPath: '/different/path.json', timestamp: 't2',
    })
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 3, object_name: 'QA-Foo',
      outputPath: '/run/objects/QA-Foo/attempts/3/result.json', timestamp: 't3',
    })

    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events[0].output_path).toBe('/run/scenarios/scenario-01/attempts/2/result.json')
    expect(events[1].output_path).toBe('/run/objects/QA-Foo/attempts/3/result.json')
  })

  it('appendObjectEndEvent records status', async () => {
    await appendObjectEndEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', status: 'created',
      timestamp: '2026-05-04T08:00:05.000Z',
    })
    const events = await readEvents(runDir)
    expect(events[0].kind).toBe('object_end')
    expect(events[0].status).toBe('created')
    expect(events[0].id).toBe('QA-Foo')
  })

  it('object_start dedupes per (stage, attempt, object_name)', async () => {
    await appendObjectStartEvent(runDir, { stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:00.000Z' })
    await appendObjectStartEvent(runDir, { stage: 'object_creation', attempt: 1, object_name: 'QA-Foo', timestamp: '2026-05-04T08:00:30.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('2026-05-04T08:00:00.000Z')
  })

  it('appendSpawnEvent records subagent + manifest_path keyed on stage::subagent::attempt', async () => {
    await appendSpawnEvent(runDir, {
      stage: 'object_creation', subagent: 'qa-object-creator', attempt: 1,
      manifest_path: '/abs/spawn_manifest.json', timestamp: '2026-05-04T08:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events[0]).toEqual({
      kind: 'spawn',
      stage: 'object_creation',
      attempt: 1,
      id: 'object_creation::qa-object-creator::1',
      subagent: 'qa-object-creator',
      manifest_path: '/abs/spawn_manifest.json',
      timestamp: '2026-05-04T08:00:00.000Z',
    })
  })

  it('two spawn events with different attempts both append', async () => {
    await appendSpawnEvent(runDir, { stage: 'execution', subagent: 'qa-scenario-executor', attempt: 1, manifest_path: '/p1', timestamp: '2026-05-04T08:00:00.000Z' })
    await appendSpawnEvent(runDir, { stage: 'execution', subagent: 'qa-scenario-executor', attempt: 2, manifest_path: '/p2', timestamp: '2026-05-04T08:01:00.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
  })

  it('two spawn events for different unit_ids at same stage/subagent/attempt both append', async () => {
    await appendSpawnEvent(runDir, { stage: 'object_creation', subagent: 'qa-object-creator', attempt: 1, unit_id: 'QA-Foo', manifest_path: '/p1', timestamp: '2026-05-04T08:00:00.000Z' })
    await appendSpawnEvent(runDir, { stage: 'object_creation', subagent: 'qa-object-creator', attempt: 1, unit_id: 'QA-Bar', manifest_path: '/p2', timestamp: '2026-05-04T08:00:01.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map(e => e.unit_id)).toEqual(['QA-Foo', 'QA-Bar'])
  })
})

// Phase 4c (B2 / item 3): agent_complete pairs with the existing `spawn` marker to
// bracket a single-spawn stage's real agent working window (sumActiveSpawnMs,
// lib/cost-tracker/index.mjs) — distinct from the stage's own start/end, which
// spans resume-to-resume wall clock and includes operator idle by construction.
import { appendAgentCompleteEvent } from '../../lib/unit-commit/eventsLogger.mjs'

describe('appendAgentCompleteEvent', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-ac-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes kind:agent_complete keyed on stage + attempt', async () => {
    await appendAgentCompleteEvent(runDir, {
      stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:35:17.430Z',
    })
    const events = await readEvents(runDir)
    expect(events).toEqual([{
      kind: 'agent_complete', stage: 'dependency_classification', attempt: 1,
      timestamp: '2026-07-21T08:35:17.430Z',
    }])
  })

  it('dedupes per (stage, attempt) — a repeated resume-time check is a no-op', async () => {
    await appendAgentCompleteEvent(runDir, { stage: 'dependency_classification', attempt: 1, timestamp: 't1' })
    await appendAgentCompleteEvent(runDir, { stage: 'dependency_classification', attempt: 1, timestamp: 't2' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('t1')
  })

  it('different attempts both append', async () => {
    await appendAgentCompleteEvent(runDir, { stage: 'dependency_classification', attempt: 1, timestamp: 't1' })
    await appendAgentCompleteEvent(runDir, { stage: 'dependency_classification', attempt: 2, timestamp: 't2' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
  })
})

// ── Task 7 — artifact_ready / checks_activated (coverage-contract v2 scheduler) ─────
import { appendArtifactReadyEvent, appendChecksActivatedEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { buildProducerIdentity } from '../../lib/coverage-contract/producerIdentity.mjs'

describe('appendArtifactReadyEvent — typed-dependency artifact readiness with a scratch fingerprint', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-artifact-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('records kind:artifact_ready with unit_id + scratch_fingerprint, id keyed on unit_id', async () => {
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: 'scenario-04--Library-Report--authoring',
      scratch_fingerprint: 'abc123', timestamp: '2026-07-15T00:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({
      kind: 'artifact_ready', stage: 'execution', attempt: 1,
      id: 'scenario-04--Library-Report--authoring',
      unit_id: 'scenario-04--Library-Report--authoring',
      scratch_fingerprint: 'abc123', timestamp: '2026-07-15T00:00:00.000Z',
    })
  })

  it('dedupes a repeated emission for the same (stage, attempt, unit_id) — idempotent across resumes', async () => {
    await appendArtifactReadyEvent(runDir, { stage: 'execution', attempt: 1, unit_id: 'u1', scratch_fingerprint: 'fp1', timestamp: 't0' })
    await appendArtifactReadyEvent(runDir, { stage: 'execution', attempt: 1, unit_id: 'u1', scratch_fingerprint: 'fp1', timestamp: 't1' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('t0')
  })

  it('two different producer units both append independently — never merged', async () => {
    await appendArtifactReadyEvent(runDir, { stage: 'execution', attempt: 1, unit_id: 'u1', scratch_fingerprint: 'fp1', timestamp: 't0' })
    await appendArtifactReadyEvent(runDir, { stage: 'execution', attempt: 1, unit_id: 'u2', scratch_fingerprint: 'fp2', timestamp: 't1' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map((e) => e.unit_id)).toEqual(['u1', 'u2'])
  })

  it('records producer_identity from raw fields via buildProducerIdentity', async () => {
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: 'u1', scratch_fingerprint: 'fp1', timestamp: 't0',
      producer_identity: {
        fixtureOid: 'QA-Report',
        accountUsername: 'ai-admin-5',
        requirement: 'retained_live_instance',
        instanceState: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
        password: 'must-never-appear',
      },
    })
    const events = await readEvents(runDir)
    expect(events[0].producer_identity).toEqual(buildProducerIdentity({
      fixtureOid: 'QA-Report',
      accountUsername: 'ai-admin-5',
      requirement: 'retained_live_instance',
      instanceState: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' },
    }))
    expect(JSON.stringify(events[0])).not.toMatch(/password|must-never-appear/)
  })

  it('records a producer_identity object already in identity shape without re-digesting', async () => {
    const identity = buildProducerIdentity({
      fixtureOid: 'QA-Report',
      accountUsername: 'ai-admin-5',
      requirement: 'saved_object',
    })
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: 'u1', scratch_fingerprint: 'fp1', timestamp: 't0',
      producer_identity: identity,
    })
    expect((await readEvents(runDir))[0].producer_identity).toEqual(identity)
  })

  it('records optional instance_state when supplied and still keys idempotency on unit_id', async () => {
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: 'u1', scratch_fingerprint: 'fp1', timestamp: 't0',
      producer_identity: { accountUsername: 'ai-admin-5', requirement: 'saved_object' },
      instance_state: { viewFilterChips: ['Electronics'] },
    })
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: 'u1', scratch_fingerprint: 'fp1', timestamp: 't1',
      producer_identity: { accountUsername: 'other', requirement: 'retained_live_instance' },
    })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].instance_state).toEqual({ viewFilterChips: ['Electronics'] })
    expect(events[0].producer_identity.accountUsername).toBe('ai-admin-5')
  })
})

describe('appendChecksActivatedEvent — failure-triggered expansion signal', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-activated-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('records kind:checks_activated with the trigger check + activated check ids', async () => {
    await appendChecksActivatedEvent(runDir, {
      stage: 'execution', attempt: 1, trigger_check_id: 'secondary-canary',
      activated_check_ids: ['c1', 'c2'], timestamp: '2026-07-15T00:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({
      kind: 'checks_activated', stage: 'execution', attempt: 1,
      id: 'secondary-canary',
      trigger_check_id: 'secondary-canary', activated_check_ids: ['c1', 'c2'],
      timestamp: '2026-07-15T00:00:00.000Z',
    })
  })

  it('dedupes a repeated emission for the same trigger check', async () => {
    await appendChecksActivatedEvent(runDir, { stage: 'execution', attempt: 1, trigger_check_id: 'c1', activated_check_ids: ['c2'], timestamp: 't0' })
    await appendChecksActivatedEvent(runDir, { stage: 'execution', attempt: 1, trigger_check_id: 'c1', activated_check_ids: ['c2'], timestamp: 't1' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
  })
})

// ── Task 14 — review_dispatched / review_rewrite_requested (coverage-contract v2
// sharded qualitative review) ───────────────────────────────────────────────────
import { appendReviewDispatchedEvent, appendReviewRewriteRequestedEvent } from '../../lib/unit-commit/eventsLogger.mjs'

describe('appendReviewDispatchedEvent — per-target, per-digest review attempt', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-review-dispatch-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('records kind:review_dispatched with target_id + target_sha256, id keyed on target_id', async () => {
    await appendReviewDispatchedEvent(runDir, {
      attempt: 1, targetId: 'library-01', targetSha256: 'deadbeef',
      manifestPath: '/abs/spawn_manifest_review.json', timestamp: '2026-07-22T00:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({
      kind: 'review_dispatched', stage: 'review', attempt: 1, id: 'library-01',
      target_id: 'library-01', target_sha256: 'deadbeef',
      manifest_path: '/abs/spawn_manifest_review.json', timestamp: '2026-07-22T00:00:00.000Z',
    })
  })

  it('dedupes a repeated emission for the same (target_id, attempt)', async () => {
    await appendReviewDispatchedEvent(runDir, { attempt: 1, targetId: 'header', targetSha256: 'h1', manifestPath: '/p1', timestamp: 't0' })
    await appendReviewDispatchedEvent(runDir, { attempt: 1, targetId: 'header', targetSha256: 'h1', manifestPath: '/p2', timestamp: 't1' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('t0')
  })

  it('a new attempt for the SAME target/digest appends independently (attempt increments the id-scoped key)', async () => {
    await appendReviewDispatchedEvent(runDir, { attempt: 1, targetId: 'header', targetSha256: 'h1', manifestPath: '/p1', timestamp: 't0' })
    await appendReviewDispatchedEvent(runDir, { attempt: 2, targetId: 'header', targetSha256: 'h1', manifestPath: '/p2', timestamp: 't1' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
  })

  it('two different targets at the same attempt both append', async () => {
    await appendReviewDispatchedEvent(runDir, { attempt: 1, targetId: 'library-01', targetSha256: 'h1', manifestPath: '/p1', timestamp: 't0' })
    await appendReviewDispatchedEvent(runDir, { attempt: 1, targetId: 'biweb-01', targetSha256: 'h2', manifestPath: '/p1', timestamp: 't1' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map((e) => e.target_id)).toEqual(['library-01', 'biweb-01'])
  })
})

describe('appendReviewRewriteRequestedEvent — shared shape for the test_plan rewrite-request record', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-rewrite-req-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('records kind:review_rewrite_requested keyed on request_id, stage pinned to test_plan', async () => {
    await appendReviewRewriteRequestedEvent(runDir, {
      requestId: 'req-1', shardId: 'library-01', allowedUnitIds: ['u1'], feedback: 'fix it',
      reviewRound: 1, baseShardSha256: 'abc', timestamp: '2026-07-22T00:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({
      kind: 'review_rewrite_requested', stage: 'test_plan', attempt: 1, id: 'req-1',
      request_id: 'req-1', shard_id: 'library-01', allowed_unit_ids: ['u1'], feedback: 'fix it',
      review_round: 1, base_shard_sha256: 'abc', timestamp: '2026-07-22T00:00:00.000Z',
    })
  })

  it('dedupes a repeated emission for the same request_id', async () => {
    const args = { requestId: 'req-1', shardId: 'library-01', allowedUnitIds: ['u1'], feedback: 'fix it', reviewRound: 1, baseShardSha256: 'abc' }
    await appendReviewRewriteRequestedEvent(runDir, { ...args, timestamp: 't0' })
    await appendReviewRewriteRequestedEvent(runDir, { ...args, timestamp: 't1' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].timestamp).toBe('t0')
  })

  // Task 15 post-review fix (Important 2): the origin marker distinguishing a
  // gate-driven rewrite (coverage-contract/gateRouter.mjs) from a
  // review-driven rewrite (review/shardedReviewStage.mjs) — see
  // unit-commit/rewriteRequestEvents.mjs, which reads this field back.
  it('carries requestedBy through as requested_by when supplied', async () => {
    await appendReviewRewriteRequestedEvent(runDir, {
      requestId: 'req-2', shardId: 'library-01', allowedUnitIds: ['u1'], feedback: 'fix it',
      reviewRound: 1, baseShardSha256: 'abc', requestedBy: 'gate', timestamp: '2026-07-22T00:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect(events[0].requested_by).toBe('gate')
  })

  it('omits requested_by entirely when not supplied — pre-existing callers stay byte-identical', async () => {
    await appendReviewRewriteRequestedEvent(runDir, {
      requestId: 'req-3', shardId: 'library-01', allowedUnitIds: ['u1'], feedback: 'fix it',
      reviewRound: 1, baseShardSha256: 'abc', timestamp: '2026-07-22T00:00:00.000Z',
    })
    const events = await readEvents(runDir)
    expect('requested_by' in events[0]).toBe(false)
  })
})

import { appendSchedulerWaitEvent } from '../../lib/unit-commit/eventsLogger.mjs'

describe('appendSchedulerWaitEvent — durable pool/spawn wait reason', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-events-wait-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  const waitFields = {
    reason: 'parent_idle_after_spawn',
    eligible_unit_ids: ['scenario-17--Library-Report--consumption'],
    launched_unit_ids: ['scenario-17--Library-Report--consumption'],
    at: '2026-09-11T00:33:59.899Z',
  }

  it('records kind:scheduler_wait with reason, eligible/launched ids, and at', async () => {
    await appendSchedulerWaitEvent(runDir, waitFields)
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({
      kind: 'scheduler_wait',
      stage: 'execution',
      attempt: 1,
      id: 'parent_idle_after_spawn::2026-09-11T00:33:59.899Z',
      reason: 'parent_idle_after_spawn',
      eligible_unit_ids: ['scenario-17--Library-Report--consumption'],
      launched_unit_ids: ['scenario-17--Library-Report--consumption'],
      at: '2026-09-11T00:33:59.899Z',
    })
  })

  it('dedupes the same reason::at on resume so one tick does not double-append', async () => {
    await appendSchedulerWaitEvent(runDir, waitFields)
    await appendSchedulerWaitEvent(runDir, { ...waitFields, eligible_unit_ids: ['other'] })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0].eligible_unit_ids).toEqual(['scenario-17--Library-Report--consumption'])
  })

  it('appends a later tick with a different at independently', async () => {
    await appendSchedulerWaitEvent(runDir, waitFields)
    await appendSchedulerWaitEvent(runDir, { ...waitFields, at: '2026-09-11T00:50:00.000Z' })
    const events = await readEvents(runDir)
    expect(events).toHaveLength(2)
    expect(events.map((event) => event.at)).toEqual([
      '2026-09-11T00:33:59.899Z',
      '2026-09-11T00:50:00.000Z',
    ])
  })
})
