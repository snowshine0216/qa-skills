// One-time migration planner — PURE.
//
// The whole point is HONESTY about the two pairs that share both run_key and
// started_at. BCED-4819 / BCED-4819-pre-rerun-backup and
// BCIN-8337 / BCIN-8337.legacy-20260712-r1 are ONE run each, snapshotted twice
// mid-flight and continued — not two runs, and not one run to be merged. The
// planner must report them as such.
import { describe, it, expect } from 'vitest'
import { planMigration } from '../migrationPlan.mjs'

// The real output/qa-plan-orchestrator identities, verified on disk.
const REAL = [
  { name: 'BCED-4819', runKey: '29ec4c98-4547-4108-b081-d0554aa5b86f', startedAt: '2026-05-26T04:45:05.112Z', finalizedAt: '2026-05-26T09:29:40.736Z', hasRunJson: true },
  { name: 'BCED-4819-bak', runKey: '2de330ba-764f-4eab-a1fd-c42f89808cb0', startedAt: '2026-05-20T06:07:34.996Z', finalizedAt: '2026-05-20T08:25:01.296Z', hasRunJson: true },
  { name: 'BCED-4819-pre-rerun-backup', runKey: '29ec4c98-4547-4108-b081-d0554aa5b86f', startedAt: '2026-05-26T04:45:05.112Z', finalizedAt: '2026-05-26T06:47:14.726Z', hasRunJson: true },
  { name: 'BCIN-8337', runKey: '52d8abcd-c3c1-4fe1-a0b0-be28a10b703d', startedAt: '2026-07-12T02:46:42.760Z', finalizedAt: '2026-07-15T06:13:57.482Z', hasRunJson: true },
  { name: 'BCIN-8337.legacy-20260712-r1', runKey: '52d8abcd-c3c1-4fe1-a0b0-be28a10b703d', startedAt: '2026-07-12T02:46:42.760Z', finalizedAt: '2026-07-12T05:21:30.681Z', hasRunJson: true },
  { name: 'BCIN-8337-acceptance-20260715', runKey: null, startedAt: null, finalizedAt: null, hasRunJson: false },
  { name: 'BCIN-8337-oracle-replay-rubricv3-sharpen-20260712', runKey: null, startedAt: null, finalizedAt: null, hasRunJson: false },
  { name: 'BCIN-8337-prefix-baseline-20260712', runKey: '5eef7b94-ebca-4c3e-ba56-914392ab37c3', startedAt: '2026-07-07T07:23:55.114Z', finalizedAt: '2026-07-07T09:17:21.580Z', hasRunJson: true },
  { name: 'create', runKey: 'e3b0033c-44e6-4e44-846a-c8adf58d1972', startedAt: '2026-04-21T02:20:22.987Z', finalizedAt: null, hasRunJson: true },
  { name: 'fix', runKey: null, startedAt: null, finalizedAt: null, hasRunJson: false },
]

const plan = planMigration(REAL)

function moveFor(name) {
  return plan.moves.find((move) => move.from === name)
}

describe('feature grouping', () => {
  it('routes a plain feature dir to <feature>/runs/<run-id>', () => {
    expect(moveFor('BCED-4819')).toMatchObject({
      feature: 'BCED-4819',
      runId: '20260526T044505Z-29ec4c98',
      to: 'BCED-4819/runs/20260526T044505Z-29ec4c98',
    })
  })

  it('routes a -bak dir to the SAME feature — it is another run, not another feature', () => {
    expect(moveFor('BCED-4819-bak')).toMatchObject({
      feature: 'BCED-4819',
      runId: '20260520T060734Z-2de330ba',
    })
  })

  it('routes the dotted .legacy- suffix to its feature', () => {
    expect(moveFor('BCIN-8337.legacy-20260712-r1').feature).toBe('BCIN-8337')
  })

  it('routes every BCIN-8337 variant under one feature', () => {
    const features = new Set(plan.moves.filter((m) => m.from.startsWith('BCIN-8337')).map((m) => m.feature))
    expect([...features]).toEqual(['BCIN-8337'])
  })
})

describe('the same-key/same-timestamp pairs', () => {
  it('reports BCED-4819 and its -pre-rerun-backup as ONE run with two snapshots', () => {
    const group = plan.snapshotGroups.find((g) => g.feature === 'BCED-4819')
    expect(group).toBeDefined()
    expect(group.runKey).toBe('29ec4c98-4547-4108-b081-d0554aa5b86f')
    expect(group.startedAt).toBe('2026-05-26T04:45:05.112Z')
    expect(group.members.map((m) => m.from).sort())
      .toEqual(['BCED-4819', 'BCED-4819-pre-rerun-backup'])
    expect(group.sameIdentity).toBe(true)
  })

  it('reports BCIN-8337 and its .legacy- sibling as ONE run with two snapshots', () => {
    const group = plan.snapshotGroups.find((g) => g.feature === 'BCIN-8337')
    expect(group.runKey).toBe('52d8abcd-c3c1-4fe1-a0b0-be28a10b703d')
    expect(group.members.map((m) => m.from).sort())
      .toEqual(['BCIN-8337', 'BCIN-8337.legacy-20260712-r1'])
  })

  it('does NOT merge them — both directories survive as distinct snapshots', () => {
    const ids = plan.moves.filter((m) => m.feature === 'BCED-4819' && m.runKey === '29ec4c98-4547-4108-b081-d0554aa5b86f')
    expect(ids).toHaveLength(2)
    expect(new Set(ids.map((m) => m.runId)).size).toBe(2)
  })

  it('does NOT split them into two runs — both carry the same base run id', () => {
    const group = plan.snapshotGroups.find((g) => g.feature === 'BCED-4819')
    expect(group.runId).toBe('20260526T044505Z-29ec4c98')
    expect(group.members.map((m) => m.runId))
      .toEqual(['20260526T044505Z-29ec4c98', '20260526T044505Z-29ec4c98-r2'])
  })

  it('makes the CONTINUED snapshot (latest finalized_at) the primary, unsuffixed one', () => {
    expect(moveFor('BCED-4819').runId).toBe('20260526T044505Z-29ec4c98')
    expect(moveFor('BCED-4819-pre-rerun-backup').runId).toBe('20260526T044505Z-29ec4c98-r2')
    expect(moveFor('BCIN-8337').runId).toBe('20260712T024642Z-52d8abcd')
    expect(moveFor('BCIN-8337.legacy-20260712-r1').runId).toBe('20260712T024642Z-52d8abcd-r2')
  })

  it('leaves genuinely distinct runs out of the snapshot report', () => {
    const bak = plan.snapshotGroups.some((g) => g.members.some((m) => m.from === 'BCED-4819-bak'))
    expect(bak).toBe(false)
    expect(plan.snapshotGroups).toHaveLength(2)
  })
})

describe('directories with no run.json', () => {
  it('assigns a directory-name id rather than inventing a timestamp', () => {
    const move = moveFor('BCIN-8337-acceptance-20260715')
    expect(move.runId).toBe('legacy-BCIN-8337-acceptance-20260715')
    expect(move.idSource).toBe('directory_name')
    expect(move.feature).toBe('BCIN-8337')
  })

  it('handles both no-run.json BCIN-8337 dirs', () => {
    expect(moveFor('BCIN-8337-oracle-replay-rubricv3-sharpen-20260712').idSource).toBe('directory_name')
  })

  it('marks a run-json-derived id with a distinct source', () => {
    expect(moveFor('BCED-4819').idSource).toBe('run_json')
  })
})

// `idSource: 'directory_name'` says the id was not derived; it does not say WHY,
// and the CLI used to render every one of them as "no run.json". qa-browser-test
// is the case that makes the difference load-bearing: its run.json exists and
// carries started_at, but there is no run_key of any kind, so ALL 20 of its
// directories take the fallback while the message sends the reader to a file
// that is present and healthy.
describe('why an id fell back to the directory name', () => {
  const reasonFor = (entry) => planMigration([entry]).moves[0].idReason

  it('reports a genuinely absent run.json as such', () => {
    expect(reasonFor({ name: 'BCIN-9', hasRunJson: false })).toBe('no_run_json')
  })

  // Checked BEFORE the missing-field ladder: an unreadable run.json yields null
  // for every field below, so the ladder would answer `no_run_key` for a file
  // whose run_key nobody could look at.
  it('reports a present-but-unreadable run.json as unreadable, not as absent or fieldless', () => {
    expect(reasonFor({
      name: 'BCIN-9', hasRunJson: true, runKey: null, startedAt: null, runJsonReadFailure: 'EACCES',
    })).toBe('unreadable_run_json')
  })

  it('names the missing run_key — the qa-browser-test shape', () => {
    expect(reasonFor({
      name: 'BCIN-9', hasRunJson: true, runKey: null, startedAt: '2026-01-01T00:00:00Z',
    })).toBe('no_run_key')
  })

  it('names a missing started_at separately from a missing run_key', () => {
    expect(reasonFor({
      name: 'BCIN-9', hasRunJson: true, runKey: 'abc', startedAt: null,
    })).toBe('no_started_at')
  })

  it('distinguishes an unusable timestamp from an absent one', () => {
    expect(reasonFor({
      name: 'BCIN-2', hasRunJson: true, runKey: 'abc', startedAt: 'not-a-date',
    })).toBe('unformattable_started_at')
  })

  it('leaves the reason null when the id WAS derived', () => {
    expect(moveFor('BCED-4819').idReason).toBeNull()
  })
})

describe('non-feature directories', () => {
  it('skips `create` — it is not a feature key, despite having a run.json', () => {
    expect(plan.skipped.find((s) => s.name === 'create')).toMatchObject({ reason: 'not_a_feature_key' })
    expect(moveFor('create')).toBeUndefined()
  })

  it('skips `fix` — not a feature key and no run.json either', () => {
    expect(plan.skipped.find((s) => s.name === 'fix')).toMatchObject({ reason: 'not_a_feature_key' })
  })

  it('skips a directory that is already migrated', () => {
    const already = planMigration([{ name: 'BCIN-1', alreadyMigrated: true, hasRunJson: true, runKey: 'a', startedAt: '2026-01-01T00:00:00Z' }])
    expect(already.skipped[0]).toMatchObject({ name: 'BCIN-1', reason: 'already_migrated' })
    expect(already.moves).toEqual([])
  })

  it('skips a run.json whose identity fields are unusable, rather than crashing the batch', () => {
    const bad = planMigration([{ name: 'BCIN-2', hasRunJson: true, runKey: 'abc', startedAt: 'not-a-date' }])
    expect(bad.moves[0].idSource).toBe('directory_name')
    expect(bad.moves[0].runId).toBe('legacy-BCIN-2')
  })
})

describe('latest pointers', () => {
  it('points each feature at its newest FINALIZED run', () => {
    const pointer = plan.latestPointers.find((p) => p.feature === 'BCED-4819')
    expect(pointer.runId).toBe('20260526T044505Z-29ec4c98')
  })

  it('points BCIN-8337 at its newest finalized run, not at an un-finalizable snapshot dir', () => {
    expect(plan.latestPointers.find((p) => p.feature === 'BCIN-8337').runId)
      .toBe('20260712T024642Z-52d8abcd')
  })

  it('writes no pointer for a feature with no finalized run', () => {
    const none = planMigration([{ name: 'BCIN-3', hasRunJson: true, runKey: 'aaaaaaaa', startedAt: '2026-01-01T00:00:00Z', finalizedAt: null }])
    expect(none.latestPointers).toEqual([])
  })
})

describe('plan integrity', () => {
  it('every move has a unique destination', () => {
    const destinations = plan.moves.map((m) => m.to)
    expect(new Set(destinations).size).toBe(destinations.length)
  })

  it('accounts for every input directory exactly once', () => {
    expect(plan.moves.length + plan.skipped.length).toBe(REAL.length)
  })

  it('is deterministic', () => {
    expect(planMigration(REAL)).toEqual(planMigration([...REAL].reverse()))
  })

  it('does not mutate its input', () => {
    const snapshot = JSON.stringify(REAL)
    planMigration(REAL)
    expect(JSON.stringify(REAL)).toBe(snapshot)
  })
})
