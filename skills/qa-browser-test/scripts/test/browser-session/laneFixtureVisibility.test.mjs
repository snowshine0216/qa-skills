// #477 — the lane preflight validated credentials and login liveness, and never asked the
// one question that actually mattered: can these accounts SEE the fixtures Stage 5 created?
//
// BCIN-8194's lane_auth.json reported "mode": "parallel", all 5 lanes (ai-admin-1..5)
// "authed", at 21:59:36Z — about three minutes before the first Stage-6 dispatch. Green, and
// wrong. Stage 5 had created every SUB_* fixture inside mstr1's own per-user My
// Subscriptions, and no ai-admin-N account can see another user's subscriptions. The run had
// to be downgraded to a single serial lane mid-flight, after the first scenario discovered it
// live: "lanes authenticate as ai-admin-N rather than the credential-slot user, hiding all
// per-user fixtures."
//
// Everything needed to catch it beforehand was already on disk: the creation account, the
// planned lane accounts, and objects_to_create's own object_type per fixture.
import { describe, it, expect } from 'vitest'
import {
  PER_USER_SCOPED_OBJECT_TYPES,
  perUserScopedObjects,
  laneFixtureVisibilityRisk,
} from '../../lib/browser-session/laneFixtureVisibility.mjs'

// Verbatim shape from the pilot's own objects_to_create: 3 shared objects + 5 subscriptions.
const PILOT_OBJECTS = [
  { name: 'DSH_SnapshotCapable', object_type: 'dashboard' },
  { name: 'RPT_Subscribable', object_type: 'report' },
  { name: 'DOC_Subscribable', object_type: 'document' },
  { name: 'SUB_MigratedSnapshot', object_type: 'subscription' },
  { name: 'SUB_EmailBursting', object_type: 'subscription' },
  { name: 'SUB_EmailOnDashboard', object_type: 'subscription' },
  { name: 'SUB_SnapshotNotificationSuppressed', object_type: 'subscription' },
  { name: 'SUB_FTPFileDelivery', object_type: 'subscription' },
]

const PARALLEL = {
  mode: 'parallel',
  lanes: [1, 2, 3, 4, 5].map((lane) => ({ lane, user: `ai-admin-${lane}`, passVar: `QA_LANE_${lane}_PASS` })),
}

describe('perUserScopedObjects', () => {
  it('picks out the subscriptions and nothing else', () => {
    expect(perUserScopedObjects(PILOT_OBJECTS).map((o) => o.name)).toEqual([
      'SUB_MigratedSnapshot', 'SUB_EmailBursting', 'SUB_EmailOnDashboard',
      'SUB_SnapshotNotificationSuppressed', 'SUB_FTPFileDelivery',
    ])
  })

  it('treats a dashboard/report/document as shared — those ARE visible across accounts', () => {
    const shared = PILOT_OBJECTS.filter((o) => o.object_type !== 'subscription')
    expect(perUserScopedObjects(shared)).toEqual([])
  })

  it('names subscription as per-user scoped', () => {
    expect(PER_USER_SCOPED_OBJECT_TYPES.has('subscription')).toBe(true)
  })

  it('tolerates an entry with no object_type rather than guessing it is per-user', () => {
    expect(perUserScopedObjects([{ name: 'X' }])).toEqual([])
  })
})

describe('laneFixtureVisibilityRisk — the exact BCIN-8194 configuration', () => {
  it('flags parallel lanes that cannot see mstr1\'s subscriptions', () => {
    const risk = laneFixtureVisibilityRisk({
      decision: PARALLEL, creationUser: 'mstr1', objects: PILOT_OBJECTS,
    })
    expect(risk?.code).toBe('LANE_ACCOUNTS_CANNOT_SEE_FIXTURES')
    expect(risk.detail.creation_user).toBe('mstr1')
    expect(risk.detail.lane_users).toEqual(['ai-admin-1', 'ai-admin-2', 'ai-admin-3', 'ai-admin-4', 'ai-admin-5'])
    expect(risk.detail.hidden_objects).toContain('SUB_EmailBursting')
  })

  it('does NOT flag when every lane runs as the creating account', () => {
    const sameUser = {
      mode: 'parallel',
      lanes: [{ lane: 1, user: 'mstr1' }, { lane: 2, user: 'MSTR1 ' }],
    }
    expect(laneFixtureVisibilityRisk({
      decision: sameUser, creationUser: 'mstr1', objects: PILOT_OBJECTS,
    })).toBeNull()
  })

  it('does NOT flag when no per-user fixture was created — shared objects are visible to all', () => {
    expect(laneFixtureVisibilityRisk({
      decision: PARALLEL,
      creationUser: 'mstr1',
      objects: PILOT_OBJECTS.filter((o) => o.object_type !== 'subscription'),
    })).toBeNull()
  })

  it('does NOT flag a serial run — one lane on the creating account sees everything', () => {
    expect(laneFixtureVisibilityRisk({
      decision: { mode: 'serial' }, creationUser: 'mstr1', objects: PILOT_OBJECTS,
    })).toBeNull()
  })

  it('does NOT flag a run that already fell back to serial for another reason', () => {
    expect(laneFixtureVisibilityRisk({
      decision: { mode: 'serial-fallback', reason: { code: 'LANE_ACCOUNTS_MISSING', detail: [] } },
      creationUser: 'mstr1',
      objects: PILOT_OBJECTS,
    })).toBeNull()
  })

  // Never guess. An unknown creation account cannot be COMPARED against the lane accounts,
  // and inventing a mismatch would downgrade healthy parallel runs to serial for no reason.
  it('does NOT flag when the creation account is unknown', () => {
    expect(laneFixtureVisibilityRisk({
      decision: PARALLEL, creationUser: undefined, objects: PILOT_OBJECTS,
    })).toBeNull()
  })

  it('does not flag on case/whitespace variance alone — same account, written differently', () => {
    const variant = { mode: 'parallel', lanes: [{ lane: 1, user: ' MSTR1' }, { lane: 2, user: 'mstr1' }] }
    expect(laneFixtureVisibilityRisk({
      decision: variant, creationUser: 'Mstr1 ', objects: PILOT_OBJECTS,
    })).toBeNull()
  })
})
