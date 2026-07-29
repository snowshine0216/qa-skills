// #469/#471 END TO END through the real ingestion path: a result.json on disk -> journal.
//
// The pure halves are covered by failureKindTaxonomy.test.mjs (policy) and
// unitReachability.test.mjs (structure). What this file pins is that the door is actually
// OPEN: before #469, `unsupported` and `deferred` were terminal and non-propagating in
// V3_UNIT_STATUSES and excluded from V3_COMPLETION_BLOCKERS, yet NO result.json could reach
// them, because resolveScenarioStatus emitted only pass|fail|blocked. The vocabulary existed
// and was unreachable.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { loadV3Runtime, ingestV3Results } from '../../lib/coverage-contract/v3ExecutionRuntime.mjs'
import { aggregateV3Run } from '../../lib/coverage-contract/statusAggregate.mjs'
import { scenarioContainerDir, unitResultPath } from '../../lib/unit-commit/unitContainer.mjs'

const FIXTURE = 'DSH_SnapshotCapable'
const SURFACE = 'Library-Subscription'

const campaign = (id, extra = {}) => ({
  id, display_id: id.toUpperCase(), priority: 'P1', route: 'subscription', status: 'pending',
  fixture: FIXTURE, idempotent: true, master: { surface: SURFACE, mode: 'consumption' },
  canaries: [], checks: [{ id: `${id}_c1` }], depends_on: [], ...extra,
})

function buildManifest(campaigns) {
  const base = {
    coverage_contract_version: 3,
    feature_id: 'BCIN-TEST',
    plan_sha256: 'deadbeef',
    campaigns,
    checks: campaigns.map((c) => ({ check_id: `${c.id}_c1`, action: `act ${c.id}`, oracle: 'o' })),
  }
  return { ...base, content_hash: freezeManifest(base).content_hash }
}

// The persona campaign is the BCIN-8194 case: USR_NoEmailPriv existed in the object inventory
// but was never wired into the run's credential pool. `dependent` is a journey leg behind it.
//
// `dependent` deliberately shares NEITHER the fixture NOR the surface, so no kind-based
// propagation can reach it — only reachability closure can. Without that, a `fixture` failure
// would block it coincidentally and the closure assertions below would pass for the wrong
// reason.
const CAMPAIGNS = [
  campaign('campaign_persona'),
  campaign('campaign_sibling'),
  campaign('campaign_dependent', {
    depends_on: ['campaign_persona'],
    fixture: 'DSH_Unrelated',
    master: { surface: 'Workstation-SubscriptionMonitor', mode: 'consumption' },
  }),
]
const PERSONA = 'campaign_persona:master'

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'v3avail-')) })
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

function writeResult(unitId, result) {
  const dir = scenarioContainerDir(runDir, unitId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(unitResultPath(dir), JSON.stringify(result), 'utf8')
}

const ingest = async (campaigns = CAMPAIGNS) =>
  ingestV3Results(runDir, await loadV3Runtime(runDir, buildManifest(campaigns)))

const eventsFor = (doc, unitId) => doc.events.filter((e) => e.unit_id === unitId)

describe('an `unsupported` / `unavailable` result reaches the journal', () => {
  const UNAVAILABLE = {
    scenario_id: PERSONA,
    status: 'unsupported',
    failure_kind: 'unavailable',
    observations: ['USR_NoEmailPriv is in the object inventory but not in the credential pool'],
  }

  it('journals the unit as `unsupported`, not coerced to `blocked`', async () => {
    writeResult(PERSONA, UNAVAILABLE)
    const { document } = await ingest()
    expect(eventsFor(document, PERSONA).at(-1)).toMatchObject({
      status: 'unsupported', reason: 'unavailable',
    })
  })

  it('takes NO healthy sibling down with it, though they share the fixture and surface', async () => {
    writeResult(PERSONA, UNAVAILABLE)
    const { document } = await ingest()
    expect(eventsFor(document, 'campaign_sibling:master')).toEqual([])
  })

  it('never pauses the run', async () => {
    writeResult(PERSONA, UNAVAILABLE)
    expect((await ingest()).document.paused).toBe(false)
  })

  // The half that makes "propagates nothing" safe: the dependent CANNOT run (depsSatisfied
  // needs a `pass`), so leaving it `pending` would deadlock the run — non-terminal, never
  // runnable, and `pending` blocks completion.
  it('closes the dependent it structurally stranded, so the run can still complete', async () => {
    writeResult(PERSONA, UNAVAILABLE)
    // The sibling is untouched by the failure and still real work — run it, so the only
    // thing that could hold completion open is the stranded dependent.
    writeResult('campaign_sibling:master', {
      scenario_id: 'campaign_sibling:master', status: 'pass', observations: ['ok'],
    })
    const { view, document } = await ingest()
    expect(eventsFor(document, 'campaign_dependent:master').at(-1)).toMatchObject({
      status: 'blocked', reason: 'dependency-unreachable',
    })
    expect(aggregateV3Run(view, document.events).complete).toBe(true)
  })

  // Regression guard for the deadlock that predates #469 entirely.
  it('closes a fixture-failed master\'s dependent too — not only an unavailable one', async () => {
    writeResult(PERSONA, {
      scenario_id: PERSONA, status: 'blocked', failure_kind: 'fixture',
      observations: ['fixture genuinely broken'],
    })
    const { view, document } = await ingest()
    expect(eventsFor(document, 'campaign_dependent:master').at(-1))
      .toMatchObject({ status: 'blocked' })
    expect(aggregateV3Run(view, document.events).complete).toBe(true)
  })
})

describe('#471 — order sensitivity is recorded on the journal document', () => {
  it('records which units a fixture fan-out spared only because they were already terminal', async () => {
    writeResult('campaign_sibling:master', {
      scenario_id: 'campaign_sibling:master', status: 'pass', observations: ['ok'],
    })
    const first = await ingest()
    expect(first.document.order_sensitivity ?? []).toEqual([])

    writeResult(PERSONA, {
      scenario_id: PERSONA, status: 'blocked', failure_kind: 'fixture',
      observations: ['fixture unavailable'],
    })
    const { document } = await ingest()
    expect(document.order_sensitivity).toHaveLength(1)
    expect(document.order_sensitivity[0]).toMatchObject({
      failed_unit_id: PERSONA,
      failure_kind: 'fixture',
      spared_unit_ids: ['campaign_sibling:master'],
    })
  })

  it('records nothing when the fan-out outcome did not depend on order', async () => {
    writeResult(PERSONA, {
      scenario_id: PERSONA, status: 'blocked', failure_kind: 'fixture',
      observations: ['fixture unavailable'],
    })
    expect((await ingest()).document.order_sensitivity ?? []).toEqual([])
  })
})

describe('failure_kind validation still refuses an untyped result', () => {
  it('rejects an unsupported result with no failure_kind, naming the actual status', async () => {
    writeResult(PERSONA, { scenario_id: PERSONA, status: 'unsupported', observations: ['x'] })
    await expect(ingest()).rejects.toThrow(/unsupported result requires a typed failure_kind/)
  })

  it('rejects an off-enum failure_kind', async () => {
    writeResult(PERSONA, {
      scenario_id: PERSONA, status: 'unsupported', failure_kind: 'unavailble', observations: ['x'],
    })
    await expect(ingest()).rejects.toThrow(/requires a typed failure_kind/)
  })
})
