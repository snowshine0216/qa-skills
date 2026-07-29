// The prune decision — PURE.
//
// Plan decision 10: "never auto-delete", enforced by there being no reaper
// rather than by a modal. `prune` is the only deletion path in the whole tool,
// it is operator-driven, and it REFUSES two cases outright.
//
// The refusals are computed here, apart from the deletion, so the rules are
// table-testable without a filesystem — and so that the module that decides
// cannot be the module that unlinks.
import { describe, it, expect } from 'vitest'
import { PRUNE_REFUSAL, planPrune } from '../prune.mjs'

const RUNS = [
  { runId: '20260717T011413Z-6d796d22', runDir: '/runs/20260717T011413Z-6d796d22', finalizedAt: '2026-07-18T12:47:41.428Z' },
  { runId: '20260724T084616Z-bd9fc994', runDir: '/runs/20260724T084616Z-bd9fc994', finalizedAt: '2026-07-24T13:23:42.037Z' },
  { runId: '20260727T111947Z-b9510658', runDir: '/runs/20260727T111947Z-b9510658', finalizedAt: null },
  { runId: '20260728T034041Z-020d2b9d', runDir: '/runs/20260728T034041Z-020d2b9d', finalizedAt: '2026-07-28T11:45:02.553Z' },
]

const LATEST = '20260728T034041Z-020d2b9d'

const plan = (runId, overrides = {}) => planPrune({ runs: RUNS, latestRunId: LATEST, runId, ...overrides })

describe('planPrune — the two protected cases', () => {
  // publish.sh, qa-summary and parseQaPlan all resolve through `latest`.
  // Deleting what it points at leaves a dangling pointer that reads as a hard
  // error at a dozen call sites that only ever wanted a name.
  it('refuses the run the latest pointer names', () => {
    const decision = plan(LATEST)
    expect(decision.allowed).toBe(false)
    expect(decision.refusal).toBe(PRUNE_REFUSAL.IS_LATEST)
    expect(decision.reason).toContain(LATEST)
  })

  // An unfinalized run is either LIVE — the median run is ~1.6 h and pauses at
  // every SPAWN_MANIFEST, so quiet is normal — or ABANDONED, in which case it is
  // the evidence of the abandonment this tool exists to surface. Deleting either
  // is wrong, and they are indistinguishable without a staleness clock this pure
  // decision deliberately does not read.
  it('refuses an unfinalized run', () => {
    const decision = plan('20260727T111947Z-b9510658')
    expect(decision.allowed).toBe(false)
    expect(decision.refusal).toBe(PRUNE_REFUSAL.UNFINALIZED)
    expect(decision.reason).toMatch(/in flight|abandoned|never finalized/i)
  })
})

describe('planPrune — what it allows', () => {
  it('allows an older finalized run that is not the latest, and names the directory to remove', () => {
    const decision = plan('20260717T011413Z-6d796d22')
    expect(decision.allowed).toBe(true)
    expect(decision.refusal).toBeNull()
    expect(decision.runDir).toBe('/runs/20260717T011413Z-6d796d22')
  })

  it('allows pruning an unstamped pre-S0 run — provenance is not a protection', () => {
    expect(plan('20260724T084616Z-bd9fc994').allowed).toBe(true)
  })
})

describe('planPrune — inputs it cannot act on', () => {
  it('refuses a run id that is not on disk rather than reporting a no-op success', () => {
    const decision = plan('20260101T000000Z-deadbeef')
    expect(decision.allowed).toBe(false)
    expect(decision.refusal).toBe(PRUNE_REFUSAL.NOT_FOUND)
  })

  it('refuses an empty run id', () => {
    expect(plan('').refusal).toBe(PRUNE_REFUSAL.NOT_FOUND)
    expect(plan(null).refusal).toBe(PRUNE_REFUSAL.NOT_FOUND)
  })

  // A missing pointer means the tool cannot PROVE the target is not the latest.
  // Refusing is the conservative reading, and it costs nothing today: the only
  // four features without a pointer are the ones whose runs never finalized, so
  // every run in them is already refused as unfinalized.
  it('refuses a finalized run when there is no latest pointer to check against', () => {
    const decision = plan('20260717T011413Z-6d796d22', { latestRunId: '' })
    expect(decision.allowed).toBe(false)
    expect(decision.refusal).toBe(PRUNE_REFUSAL.LATEST_UNKNOWN)
  })

  it('still reports UNFINALIZED, the run-specific fact, when the pointer is also missing', () => {
    expect(plan('20260727T111947Z-b9510658', { latestRunId: '' }).refusal).toBe(PRUNE_REFUSAL.UNFINALIZED)
  })

  it('refuses everything when the feature has no runs at all', () => {
    expect(planPrune({ runs: [], latestRunId: '', runId: 'anything' }).refusal).toBe(PRUNE_REFUSAL.NOT_FOUND)
    expect(planPrune({ runId: 'anything' }).refusal).toBe(PRUNE_REFUSAL.NOT_FOUND)
  })
})

describe('planPrune — a malformed latest pointer', () => {
  // The adversarial review's P0, reproduced: `readLatestPointer` only trims, so
  // a pointer repaired with `>>` instead of `>` reads back as "r2\nr1" — which
  // equals no run id, so the `latest === target` guard passed and prune DELETED
  // the run the pointer named. The LATEST_UNKNOWN message tells operators to
  // "restore the pointer", which is exactly when that typo happens.
  it('refuses when the pointer holds two ids, rather than deleting the pointee', () => {
    const decision = plan(LATEST, { latestRunId: `${LATEST}\n20260717T011413Z-6d796d22` })
    expect(decision.allowed).toBe(false)
    expect(decision.refusal).toBe(PRUNE_REFUSAL.LATEST_MALFORMED)
  })

  it('refuses for any run in the feature while the pointer is malformed, not just the pointee', () => {
    const decision = plan('20260717T011413Z-6d796d22', { latestRunId: `${LATEST}\nsomething-else` })
    expect(decision.allowed).toBe(false)
    expect(decision.refusal).toBe(PRUNE_REFUSAL.LATEST_MALFORMED)
  })

  it('treats interior whitespace of any kind as malformed', () => {
    for (const pointer of ['r a', 'r\tb', 'r\rc']) {
      expect(plan('20260717T011413Z-6d796d22', { latestRunId: pointer }).refusal)
        .toBe(PRUNE_REFUSAL.LATEST_MALFORMED)
    }
  })

  it('still accepts a normal pointer whose trailing newline was trimmed', () => {
    expect(plan('20260717T011413Z-6d796d22', { latestRunId: LATEST }).allowed).toBe(true)
  })
})

describe('planPrune — hygiene', () => {
  it('every refusal carries a non-empty, run-naming reason', () => {
    for (const runId of [LATEST, '20260727T111947Z-b9510658', 'missing-run']) {
      const decision = plan(runId)
      expect(decision.reason, `refusal for ${runId}`).toBeTruthy()
    }
  })

  it('does not mutate the run list it is given', () => {
    const snapshot = JSON.parse(JSON.stringify(RUNS))
    plan(LATEST)
    expect(RUNS).toEqual(snapshot)
  })
})
