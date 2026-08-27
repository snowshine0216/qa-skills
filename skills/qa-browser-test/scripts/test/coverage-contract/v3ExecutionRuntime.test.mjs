// Phase 1a (threading) + Phase 1b of the BCIN-8194 improvement plan.
//
// 1a — a fixture failure must propagate only to units on the SAME surface, and a result
//      may opt back into global fan-out with `fixture_block_scope: 'global'`. The pure
//      predicate lives in campaignScheduler.mjs (covered by its own test); this file pins
//      that ingestV3Results actually THREADS the result's declared scope through to it.
// 1b — ingestV3Results must re-ingest a unit that is already terminal in the journal when
//      a NEWER attempt exists on disk, so a corrected executor result reaches the journal
//      without anyone hand-editing coverage_v3_unit_journal.json.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import {
  loadV3Runtime,
  ingestV3Results,
  collectV3FeedbackAttempts,
  syncV3TaskScenarios,
  runnableV3Scenarios,
} from '../../lib/coverage-contract/v3ExecutionRuntime.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'
import { scenarioContainerDir, unitResultPath, unitMetaPath } from '../../lib/unit-commit/unitContainer.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

// The real BCIN-8194 shape, reduced to the units that matter: one Android master (the
// failing origin), one Android sibling, one Library sibling, one iOS canary whose own
// surface differs from its campaign master's. All share fixture DSH_SnapshotCapable.
const SURFACES = {
  android: 'Android-Subscription',
  library: 'Library-Subscription',
  ios: 'iOS-Subscription',
}

function campaign(id, surface, priority) {
  return {
    id,
    display_id: id.toUpperCase(),
    priority,
    route: 'subscription',
    status: 'pending',
    fixture: 'DSH_SnapshotCapable',
    idempotent: true,
    master: { surface, mode: 'consumption' },
    canaries: [],
    checks: [{ id: `${id}_c1` }],
    depends_on: [],
  }
}

function buildManifest(campaigns) {
  const checks = campaigns.map((c) => ({ check_id: `${c.id}_c1`, action: `act ${c.id}`, oracle: 'o' }))
  const base = {
    coverage_contract_version: 3,
    feature_id: 'BCIN-TEST',
    plan_sha256: 'deadbeef',
    campaigns,
    checks,
  }
  return { ...base, content_hash: freezeManifest(base).content_hash }
}

// Origin + one same-surface sibling + one cross-surface sibling + a second cross-surface one.
const CAMPAIGNS = [
  campaign('campaign_f07c2e0a', SURFACES.android, 'P1'), // failing origin
  campaign('campaign_f5977cf6', SURFACES.android, 'P1'), // same surface -> must block
  campaign('campaign_bdd581e0', SURFACES.library, 'P1'), // different surface -> must NOT block
  campaign('campaign_0203fa5f', SURFACES.ios, 'P2'), // different surface -> must NOT block
]
const ORIGIN = 'campaign_f07c2e0a:master'

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'v3rt-')) })
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

function writeResult(unitId, result, meta) {
  const dir = scenarioContainerDir(runDir, unitId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(unitResultPath(dir), JSON.stringify(result), 'utf8')
  if (meta) writeFileSync(unitMetaPath(dir), JSON.stringify(meta), 'utf8')
}

function readJournal() {
  return JSON.parse(readFileSync(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8'))
}

const blockedFixtureUnits = (events) => events
  .filter((e) => e.status === 'blocked' && e.reason === 'fixture' && e.unit_id !== ORIGIN)
  .map((e) => e.unit_id)

describe('ingestV3Results — surface-scoped fixture propagation (Phase 1a threading)', () => {
  it('blocks only the same-surface sibling when the result declares no fixture_block_scope', async () => {
    const manifest = buildManifest(CAMPAIGNS)
    writeResult(ORIGIN, {
      scenario_id: ORIGIN, status: 'blocked', failure_kind: 'fixture',
      observations: ['no Android client on this host'],
    })
    const runtime = await ingestV3Results(runDir, await loadV3Runtime(runDir, manifest))
    const blocked = blockedFixtureUnits(runtime.document.events)
    expect(blocked).toEqual(['campaign_f5977cf6:master'])
    expect(blocked).not.toContain('campaign_bdd581e0:master')
    expect(blocked).not.toContain('campaign_0203fa5f:master')
  })

  it('restores global fan-out when the result declares fixture_block_scope: "global"', async () => {
    const manifest = buildManifest(CAMPAIGNS)
    writeResult(ORIGIN, {
      scenario_id: ORIGIN, status: 'blocked', failure_kind: 'fixture',
      fixture_block_scope: 'global',
      observations: ['fixture is genuinely unavailable everywhere'],
    })
    const runtime = await ingestV3Results(runDir, await loadV3Runtime(runDir, manifest))
    expect(blockedFixtureUnits(runtime.document.events).sort()).toEqual([
      'campaign_0203fa5f:master', 'campaign_bdd581e0:master', 'campaign_f5977cf6:master',
    ])
  })
})

describe('ingestV3Results — re-ingestion of a superseded unit (Phase 1b)', () => {
  const SOLO = [campaign('campaign_f07c2e0a', SURFACES.android, 'P1')]

  async function ingestOnce(manifest) {
    return ingestV3Results(runDir, await loadV3Runtime(runDir, manifest))
  }

  it('appends a corrective event when a newer attempt supersedes a terminal journal entry', async () => {
    const manifest = buildManifest(SOLO)
    writeResult(ORIGIN,
      { scenario_id: ORIGIN, status: 'blocked', failure_kind: 'fixture', observations: ['first pass'] },
      { scenario_id: ORIGIN, attempt: 1 })
    await ingestOnce(manifest)
    expect(readJournal().events.filter((e) => e.unit_id === ORIGIN)).toHaveLength(1)

    // The corrected executor rewrites result.json and bumps meta.json's attempt.
    writeResult(ORIGIN,
      { scenario_id: ORIGIN, status: 'pass', observations: ['corrected on attempt 2'] },
      { scenario_id: ORIGIN, attempt: 2 })
    await ingestOnce(manifest)

    const own = readJournal().events.filter((e) => e.unit_id === ORIGIN)
    expect(own).toHaveLength(2)
    expect(own[1].status).toBe('pass')
    expect(own[1].attempt).toBe(2)
  })

  it('is a no-op when the on-disk result is at the SAME attempt (idempotent resume)', async () => {
    const manifest = buildManifest(SOLO)
    writeResult(ORIGIN,
      { scenario_id: ORIGIN, status: 'blocked', failure_kind: 'fixture', observations: ['first pass'] },
      { scenario_id: ORIGIN, attempt: 1 })
    await ingestOnce(manifest)
    const first = readJournal()
    await ingestOnce(manifest)
    await ingestOnce(manifest)
    expect(readJournal()).toEqual(first)
  })

  it('is a no-op when the on-disk attempt is LOWER than the journaled attempt (stale copy)', async () => {
    const manifest = buildManifest(SOLO)
    writeResult(ORIGIN,
      { scenario_id: ORIGIN, status: 'pass', observations: ['ok'] },
      { scenario_id: ORIGIN, attempt: 3 })
    await ingestOnce(manifest)
    const first = readJournal()
    writeResult(ORIGIN,
      { scenario_id: ORIGIN, status: 'blocked', failure_kind: 'fixture', observations: ['stale restore'] },
      { scenario_id: ORIGIN, attempt: 2 })
    await ingestOnce(manifest)
    expect(readJournal()).toEqual(first)
  })

  it('treats a missing meta.json as attempt 1 — a terminal unit is not re-ingested forever', async () => {
    const manifest = buildManifest(SOLO)
    writeResult(ORIGIN, { scenario_id: ORIGIN, status: 'pass', observations: ['ok'] })
    await ingestOnce(manifest)
    const first = readJournal()
    await ingestOnce(manifest)
    expect(readJournal()).toEqual(first)
  })

  it('re-propagates from the corrected result: a pass on re-ingest does not re-block siblings', async () => {
    const manifest = buildManifest(CAMPAIGNS)
    writeResult(ORIGIN,
      { scenario_id: ORIGIN, status: 'blocked', failure_kind: 'fixture', observations: ['android missing'] },
      { scenario_id: ORIGIN, attempt: 1 })
    await ingestOnce(manifest)
    expect(blockedFixtureUnits(readJournal().events)).toEqual(['campaign_f5977cf6:master'])

    writeResult(ORIGIN,
      { scenario_id: ORIGIN, status: 'pass', observations: ['android client installed, re-run passes'] },
      { scenario_id: ORIGIN, attempt: 2 })
    await ingestOnce(manifest)

    const own = readJournal().events.filter((e) => e.unit_id === ORIGIN)
    expect(own[own.length - 1].status).toBe('pass')
    // The corrective pass appends no NEW fixture blocks; the sibling's earlier block stands
    // as journaled history until it is itself re-ingested.
    expect(blockedFixtureUnits(readJournal().events)).toEqual(['campaign_f5977cf6:master'])
  })
})

describe('v3 canonical result generation provenance', () => {
  const SOLO = [campaign('campaign_f07c2e0a', SURFACES.android, 'P1')]

  function writeAttemptTwoFence(committed) {
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id: ORIGIN, scenario_id: ORIGIN, attempt: 2 },
      {
        kind: 'scenario_end', stage: 'execution', id: ORIGIN, scenario_id: ORIGIN, attempt: 2,
        status: 'pass', canonical_result_sha256: canonicalResultSha256(committed),
      },
    ].map(JSON.stringify).join('\n') + '\n')
  }

  it('does not journal stale canonical blocked bytes as meta attempt 2', async () => {
    const manifest = buildManifest(SOLO)
    const committed = { scenario_id: ORIGIN, status: 'pass', observations: ['attempt 2'] }
    writeResult(ORIGIN, {
      scenario_id: ORIGIN, status: 'blocked', failure_kind: 'fixture', observations: ['late attempt 1'],
    }, { scenario_id: ORIGIN, attempt: 2 })
    writeAttemptTwoFence(committed)

    const runtime = await ingestV3Results(runDir, await loadV3Runtime(runDir, manifest))

    expect(runtime.document.events).toEqual([])
  })

  it('does not collect feedback attempts from stale canonical bytes', async () => {
    const manifest = buildManifest(SOLO)
    const committed = { scenario_id: ORIGIN, status: 'pass', observations: ['attempt 2'] }
    writeResult(ORIGIN, {
      scenario_id: ORIGIN,
      status: 'fail',
      observations: ['late attempt 1'],
      knowledge_feedback_attempts: [{ probe_id: 'probe-1', result: 'stale' }],
    }, { scenario_id: ORIGIN, attempt: 2 })
    writeAttemptTwoFence(committed)
    const runtime = await loadV3Runtime(runDir, manifest)

    expect(await collectV3FeedbackAttempts(runDir, runtime.view)).toEqual({})
  })

  it('keeps canonical feedback compatible when no lifecycle fence exists', async () => {
    const manifest = buildManifest(SOLO)
    const feedback = { probe_id: 'probe-legacy', result: 'accepted' }
    writeResult(ORIGIN, {
      scenario_id: ORIGIN, status: 'pass', knowledge_feedback_attempts: [feedback],
    })
    const runtime = await loadV3Runtime(runDir, manifest)

    expect(await collectV3FeedbackAttempts(runDir, runtime.view)).toEqual({
      'probe-legacy': [feedback],
    })
  })
})

describe('frozen explicit route targets stay outside browser runtime dispatch', () => {
  it('does not rehydrate an old pending API unit back to testable or runnable', async () => {
    const apiCampaign = {
      ...campaign('campaign_api', null, 'P0'),
      route: 'api',
      master: null,
      execution_target: {
        kind: 'route', route: 'api', selection_reason: 'API-only check', rejected_coordinates: [],
      },
    }
    const unit = {
      unit_id: 'campaign_api:master', campaign_id: 'campaign_api', display_id: 'CMP-API:master',
      role: 'master', canary_kind: null, surface: null, mode: null, priority: 'P0', route: 'api',
      execution_target: apiCampaign.execution_target, fixture: null, check_ids: ['campaign_api_c1'],
      depends_on_campaigns: [], initial_status: 'pending',
    }
    const manifest = freezeManifest({
      coverage_contract_version: 3,
      feature_id: 'BCIN-API',
      campaigns: [apiCampaign],
      execution_units: [unit],
      checks: [{ check_id: 'campaign_api_c1', action: 'call endpoint', oracle: 'response is valid' }],
    })
    const runtime = await loadV3Runtime(runDir, manifest)
    const projected = projectV3Scenarios(manifest)
    const synced = syncV3TaskScenarios(projected, runtime)

    expect(runtime.view.units[0].initial_status).toBe('manual_required')
    expect(synced[0]).toMatchObject({ status: 'manual_required', testable: false })
    expect(runnableV3Scenarios(synced, runtime)).toEqual([])
  })
})
