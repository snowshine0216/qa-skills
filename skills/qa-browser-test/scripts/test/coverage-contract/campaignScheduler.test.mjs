// Dedicated tests for the PURE campaign scheduler (Task: surface-scoped fixture-failure
// propagation, BCIN-8194). Prior to this file, campaignScheduler.mjs had no dedicated test
// module — coverage lived incidentally in executionContractV3.test.mjs via full campaign
// fixtures built through buildV3ExecutionView. This file operates directly on the module's
// plain `{ units, campaigns }` view + `Map` statuses shape, since propagationEventsForFailure
// is pure and does not require the full contract-to-view pipeline.
//
// Fixture below is verbatim from the frozen BCIN-8194 manifest: a real Android-Subscription
// fixture failure on campaign_f07c2e0a:master once fanned out by fixture NAME alone and
// wrongly blocked 4 Library-Subscription units that shared nothing but the fixture name
// `DSH_SnapshotCapable`. The fix scopes fixture-failure propagation to same-surface units
// only, with an opt-in `fixture_block_scope: 'global'` escape hatch that restores the old
// fixture-name-only fan-out.
import { describe, it, expect } from 'vitest'
import { propagationEventsForFailure } from '../../lib/coverage-contract/campaignScheduler.mjs'

const FIXTURE = 'DSH_SnapshotCapable'

// unit_id | surface | priority | fixture(constant) | role | initial_status
const BCIN_8194_UNITS = [
  { unit_id: 'campaign_f07c2e0a:master', campaign_id: 'campaign_f07c2e0a', surface: 'Android-Subscription', priority: 'P1', fixture: FIXTURE, role: 'master' }, // FAILING ORIGIN
  { unit_id: 'campaign_bdd581e0:master', campaign_id: 'campaign_bdd581e0', surface: 'Library-Subscription', priority: 'P1', fixture: FIXTURE, role: 'master' },
  { unit_id: 'campaign_c61e62d9:master', campaign_id: 'campaign_c61e62d9', surface: 'Library-Subscription', priority: 'P2', fixture: FIXTURE, role: 'master' },
  { unit_id: 'campaign_c61e62d9:canary:budget:Library-Subscription:consumption', campaign_id: 'campaign_c61e62d9', surface: 'Library-Subscription', priority: 'P2', fixture: FIXTURE, role: 'canary' },
  { unit_id: 'campaign_ed186046:master', campaign_id: 'campaign_ed186046', surface: 'Library-Subscription', priority: 'P2', fixture: FIXTURE, role: 'master' },
  { unit_id: 'campaign_f5977cf6:master', campaign_id: 'campaign_f5977cf6', surface: 'Android-Subscription', priority: 'P1', fixture: FIXTURE, role: 'master' },
  { unit_id: 'campaign_0203fa5f:master', campaign_id: 'campaign_0203fa5f', surface: 'iOS-Subscription', priority: 'P2', fixture: FIXTURE, role: 'master' },
  { unit_id: 'campaign_7c19dcb3:master', campaign_id: 'campaign_7c19dcb3', surface: 'iOS-Subscription', priority: 'P2', fixture: FIXTURE, role: 'master' },
  { unit_id: 'campaign_1dcc83cb:master', campaign_id: 'campaign_1dcc83cb', surface: 'Android-Subscription', priority: 'P3', fixture: FIXTURE, role: 'master' },
  // Cross-surface canary: campaign master is Android-Subscription but the canary's OWN
  // surface is iOS-Subscription — the case that pins "read the unit's surface, never the
  // campaign's".
  { unit_id: 'campaign_1dcc83cb:canary:budget:iOS-Subscription:authoring', campaign_id: 'campaign_1dcc83cb', surface: 'iOS-Subscription', priority: 'P3', fixture: FIXTURE, role: 'canary' },
]

const ORIGIN_ID = 'campaign_f07c2e0a:master'

const buildView = (units) => ({ units: [...units], campaigns: [] })

const buildStatuses = (units, overrides = {}) =>
  new Map(units.map((u) => [u.unit_id, overrides[u.unit_id] ?? (u.role === 'canary' ? 'conditional' : 'pending')]))

const blockedUnitIds = (events) => events.filter((e) => e.status === 'blocked').map((e) => e.unit_id)

describe('propagationEventsForFailure — fixture failure, surface-scoped (BCIN-8194)', () => {
  it('surface-scoped (no fixture_block_scope): blocks only the OTHER same-surface (Android-Subscription) units', () => {
    const view = buildView(BCIN_8194_UNITS)
    const statuses = buildStatuses(BCIN_8194_UNITS)
    const { pauseRun, events } = propagationEventsForFailure(view, statuses, {
      unit_id: ORIGIN_ID, failure_kind: 'fixture',
    })
    expect(pauseRun).toBe(false)
    expect(new Set(events.map((e) => e.unit_id))).toEqual(new Set([
      'campaign_f5977cf6:master',
      'campaign_1dcc83cb:master',
    ]))
    for (const e of events) expect(e).toMatchObject({ status: 'blocked', reason: 'fixture' })
  })

  it('the 4 Library-Subscription units are NOT blocked', () => {
    const view = buildView(BCIN_8194_UNITS)
    const statuses = buildStatuses(BCIN_8194_UNITS)
    const { events } = propagationEventsForFailure(view, statuses, { unit_id: ORIGIN_ID, failure_kind: 'fixture' })
    const blocked = blockedUnitIds(events)
    expect(blocked).not.toContain('campaign_bdd581e0:master')
    expect(blocked).not.toContain('campaign_c61e62d9:master')
    expect(blocked).not.toContain('campaign_c61e62d9:canary:budget:Library-Subscription:consumption')
    expect(blocked).not.toContain('campaign_ed186046:master')
  })

  it('the 3 iOS-Subscription units (including the cross-surface canary) are NOT blocked — reads the unit\'s own surface, not the campaign\'s', () => {
    const view = buildView(BCIN_8194_UNITS)
    const statuses = buildStatuses(BCIN_8194_UNITS)
    const { events } = propagationEventsForFailure(view, statuses, { unit_id: ORIGIN_ID, failure_kind: 'fixture' })
    const blocked = blockedUnitIds(events)
    expect(blocked).not.toContain('campaign_0203fa5f:master')
    expect(blocked).not.toContain('campaign_7c19dcb3:master')
    // The cross-surface canary: campaign master is Android-Subscription, but the canary's
    // OWN surface is iOS-Subscription — must NOT block.
    expect(blocked).not.toContain('campaign_1dcc83cb:canary:budget:iOS-Subscription:authoring')
  })

  it("fixture_block_scope: 'global' restores the old fan-out: all 9 non-origin units block", () => {
    const view = buildView(BCIN_8194_UNITS)
    const statuses = buildStatuses(BCIN_8194_UNITS)
    const { pauseRun, events } = propagationEventsForFailure(view, statuses, {
      unit_id: ORIGIN_ID, failure_kind: 'fixture', fixture_block_scope: 'global',
    })
    expect(pauseRun).toBe(false)
    const expectedIds = new Set(BCIN_8194_UNITS.map((u) => u.unit_id).filter((id) => id !== ORIGIN_ID))
    expect(expectedIds.size).toBe(9)
    expect(new Set(events.map((e) => e.unit_id))).toEqual(expectedIds)
    for (const e of events) expect(e).toMatchObject({ status: 'blocked', reason: 'fixture' })
  })

  it('a unit already terminal (pass) is never blocked, under either scope', () => {
    const view = buildView(BCIN_8194_UNITS)
    const statuses = buildStatuses(BCIN_8194_UNITS, { 'campaign_f5977cf6:master': 'pass' })

    const surfaceScoped = propagationEventsForFailure(view, statuses, { unit_id: ORIGIN_ID, failure_kind: 'fixture' })
    expect(blockedUnitIds(surfaceScoped.events)).not.toContain('campaign_f5977cf6:master')

    const global = propagationEventsForFailure(view, statuses, {
      unit_id: ORIGIN_ID, failure_kind: 'fixture', fixture_block_scope: 'global',
    })
    expect(blockedUnitIds(global.events)).not.toContain('campaign_f5977cf6:master')
  })

  it('a unit with fixture: null is never blocked, under either scope', () => {
    const extra = { unit_id: 'campaign_extra1:master', campaign_id: 'campaign_extra1', surface: 'Android-Subscription', priority: 'P2', fixture: null, role: 'master' }
    const units = [...BCIN_8194_UNITS, extra]
    const view = buildView(units)
    const statuses = buildStatuses(units)

    const surfaceScoped = propagationEventsForFailure(view, statuses, { unit_id: ORIGIN_ID, failure_kind: 'fixture' })
    expect(blockedUnitIds(surfaceScoped.events)).not.toContain('campaign_extra1:master')

    const global = propagationEventsForFailure(view, statuses, {
      unit_id: ORIGIN_ID, failure_kind: 'fixture', fixture_block_scope: 'global',
    })
    expect(blockedUnitIds(global.events)).not.toContain('campaign_extra1:master')
  })

  it.each(['surface', undefined, null, 'other-unrecognized-value'])(
    'fixture_block_scope %j (anything other than "global") means surface-scoped',
    (scope) => {
      const view = buildView(BCIN_8194_UNITS)
      const statuses = buildStatuses(BCIN_8194_UNITS)
      const { events } = propagationEventsForFailure(view, statuses, {
        unit_id: ORIGIN_ID, failure_kind: 'fixture', fixture_block_scope: scope,
      })
      expect(new Set(events.map((e) => e.unit_id))).toEqual(new Set([
        'campaign_f5977cf6:master',
        'campaign_1dcc83cb:master',
      ]))
    },
  )
})

describe('propagationEventsForFailure — fixture_block_scope is ignored for non-fixture failure kinds', () => {
  it('product_assertion failures produce identical results regardless of fixture_block_scope', () => {
    const view = {
      units: [
        { unit_id: 'A:master', campaign_id: 'A', surface: 'S1', fixture: 'FX', role: 'master' },
        { unit_id: 'B:master', campaign_id: 'B', surface: 'S1', fixture: 'FX', role: 'master' },
      ],
      campaigns: [
        { id: 'A', depends_on: [] },
        { id: 'B', depends_on: ['A'] },
      ],
    }
    const statuses = new Map([['A:master', 'pending'], ['B:master', 'pending']])

    const withoutScope = propagationEventsForFailure(view, statuses, { unit_id: 'A:master', failure_kind: 'product_assertion' })
    const withSurfaceScope = propagationEventsForFailure(view, statuses, { unit_id: 'A:master', failure_kind: 'product_assertion', fixture_block_scope: 'surface' })
    const withGlobalScope = propagationEventsForFailure(view, statuses, { unit_id: 'A:master', failure_kind: 'product_assertion', fixture_block_scope: 'global' })

    expect(withoutScope.events).toEqual([{ unit_id: 'B:master', status: 'blocked', reason: 'master-failed' }])
    expect(withSurfaceScope.events).toEqual(withoutScope.events)
    expect(withGlobalScope.events).toEqual(withoutScope.events)
  })
})

describe('propagationEventsForFailure — fixture failure surface comparison is strict equality, no special-casing', () => {
  it('an origin whose own surface is null only blocks other units whose surface is ALSO null (=== null, not == null)', () => {
    const view = {
      units: [
        { unit_id: 'origin:master', campaign_id: 'origin', surface: null, fixture: 'FX', role: 'master' },
        { unit_id: 'nullSurface:master', campaign_id: 'nullSurface', surface: null, fixture: 'FX', role: 'master' },
        { unit_id: 'namedSurface:master', campaign_id: 'namedSurface', surface: 'Android-Subscription', fixture: 'FX', role: 'master' },
        { unit_id: 'undefinedSurface:master', campaign_id: 'undefinedSurface', surface: undefined, fixture: 'FX', role: 'master' },
      ],
      campaigns: [],
    }
    const statuses = new Map(view.units.map((u) => [u.unit_id, 'pending']))
    const { events } = propagationEventsForFailure(view, statuses, { unit_id: 'origin:master', failure_kind: 'fixture' })
    expect(new Set(events.map((e) => e.unit_id))).toEqual(new Set(['nullSurface:master']))
  })
})
