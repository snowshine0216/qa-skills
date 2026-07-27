// The run boundary — PURE decision table.
//
// Today `run.sh:109` is `--resume) ;;` (parsed, discarded) and
// `runStateIO.mjs:82` inherits run_key AND started_at from any existing
// task.json, so a re-run is byte-indistinguishable from a resume and silently
// continues the previous run's record. That is what these rules stop.
import { describe, it, expect } from 'vitest'
import {
  decideRunResolution,
  formatRefusal,
  REFUSAL,
} from '../runResolution.mjs'

const FINALIZED = { runId: '20260712T024642Z-52d8abcd', finalizedAt: '2026-07-15T06:13:57.482Z' }
const ACTIVE_A = { runId: '20260724T084616Z-bd9fc994', finalizedAt: null }
const ACTIVE_B = { runId: '20260725T090000Z-aaaa1111', finalizedAt: null }

const CTX = { skill: 'qa-plan-orchestrator', feature: 'BCIN-8194' }

describe('fresh start (no --resume), strict policy', () => {
  it('mints when there are no runs at all', () => {
    expect(decideRunResolution({ runs: [], resume: false })).toEqual({ action: 'mint' })
  })

  it('mints when every existing run is finalized — a re-run must NOT clobber the baseline', () => {
    expect(decideRunResolution({ runs: [FINALIZED], resume: false })).toEqual({ action: 'mint' })
  })

  it('REFUSES rather than silently forking a half-finished run', () => {
    const decision = decideRunResolution({ runs: [FINALIZED, ACTIVE_A], resume: false })
    expect(decision.action).toBe('refuse')
    expect(decision.code).toBe(REFUSAL.UNFINALIZED_RUN_EXISTS)
    expect(decision.candidates).toEqual([ACTIVE_A])
  })

  it('lists every unfinalized run when it refuses', () => {
    const decision = decideRunResolution({ runs: [ACTIVE_A, ACTIVE_B], resume: false })
    expect(decision.candidates).toEqual([ACTIVE_A, ACTIVE_B])
  })
})

describe('--resume, strict policy', () => {
  it('refuses with NOTHING_TO_RESUME when no run is unfinalized', () => {
    const decision = decideRunResolution({ runs: [FINALIZED], resume: true })
    expect(decision.action).toBe('refuse')
    expect(decision.code).toBe(REFUSAL.NOTHING_TO_RESUME)
  })

  it('refuses with NOTHING_TO_RESUME when there are no runs at all', () => {
    expect(decideRunResolution({ runs: [], resume: true }).code).toBe(REFUSAL.NOTHING_TO_RESUME)
  })

  it('reuses the unique unfinalized run', () => {
    expect(decideRunResolution({ runs: [FINALIZED, ACTIVE_A], resume: true }))
      .toEqual({ action: 'reuse', runId: ACTIVE_A.runId })
  })

  it('REFUSES on two unfinalized runs and lists both, requiring --run-id', () => {
    const decision = decideRunResolution({ runs: [ACTIVE_A, ACTIVE_B], resume: true })
    expect(decision.action).toBe('refuse')
    expect(decision.code).toBe(REFUSAL.AMBIGUOUS_RESUME)
    expect(decision.candidates.map((r) => r.runId)).toEqual([ACTIVE_A.runId, ACTIVE_B.runId])
  })
})

describe('explicit --run-id', () => {
  it('disambiguates two unfinalized runs', () => {
    expect(decideRunResolution({ runs: [ACTIVE_A, ACTIVE_B], resume: true, runId: ACTIVE_B.runId }))
      .toEqual({ action: 'reuse', runId: ACTIVE_B.runId })
  })

  it('implies resume even without the flag — naming a run is an unambiguous intent', () => {
    expect(decideRunResolution({ runs: [ACTIVE_A], resume: false, runId: ACTIVE_A.runId }))
      .toEqual({ action: 'reuse', runId: ACTIVE_A.runId })
  })

  it('can reopen a finalized run when named explicitly', () => {
    expect(decideRunResolution({ runs: [FINALIZED], resume: true, runId: FINALIZED.runId }))
      .toEqual({ action: 'reuse', runId: FINALIZED.runId })
  })

  it('refuses an unknown run id instead of minting one under that name', () => {
    const decision = decideRunResolution({ runs: [ACTIVE_A], resume: true, runId: 'nope' })
    expect(decision.action).toBe('refuse')
    expect(decision.code).toBe(REFUSAL.RUN_ID_NOT_FOUND)
  })
})

describe('attach policy (node CLI fallback with no explicit run dir)', () => {
  it('attaches to the unique in-flight run without requiring --resume', () => {
    expect(decideRunResolution({ runs: [FINALIZED, ACTIVE_A], resume: false, policy: 'attach' }))
      .toEqual({ action: 'reuse', runId: ACTIVE_A.runId })
  })

  it('mints when nothing is in flight', () => {
    expect(decideRunResolution({ runs: [FINALIZED], resume: false, policy: 'attach' }))
      .toEqual({ action: 'mint' })
  })

  it('still refuses ambiguity — it must never guess which run to write into', () => {
    expect(decideRunResolution({ runs: [ACTIVE_A, ACTIVE_B], resume: false, policy: 'attach' }).code)
      .toBe(REFUSAL.AMBIGUOUS_RESUME)
  })
})

describe('a run directory with no run.json counts as unfinalized', () => {
  it('treats a missing finalizedAt as in-flight — the dir was minted, nothing written yet', () => {
    const bare = { runId: '20260726T010203Z-cafe0001' }
    expect(decideRunResolution({ runs: [bare], resume: false }).code).toBe(REFUSAL.UNFINALIZED_RUN_EXISTS)
    expect(decideRunResolution({ runs: [bare], resume: true })).toEqual({ action: 'reuse', runId: bare.runId })
  })
})

describe('formatRefusal', () => {
  it('prints the EXACT resume command for a fresh start over an unfinalized run', () => {
    const decision = decideRunResolution({ runs: [ACTIVE_A], resume: false })
    const message = formatRefusal(decision, CTX)
    expect(message).toContain('bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 --resume')
    expect(message).toContain(ACTIVE_A.runId)
  })

  it('prints a --run-id-bearing command per candidate when resume is ambiguous', () => {
    const decision = decideRunResolution({ runs: [ACTIVE_A, ACTIVE_B], resume: true })
    const message = formatRefusal(decision, CTX)
    expect(message).toContain(`--resume --run-id ${ACTIVE_A.runId}`)
    expect(message).toContain(`--resume --run-id ${ACTIVE_B.runId}`)
  })

  it('says "nothing to resume" plainly', () => {
    const decision = decideRunResolution({ runs: [FINALIZED], resume: true })
    expect(formatRefusal(decision, CTX).toLowerCase()).toContain('nothing to resume')
  })

  it('names the unknown run id', () => {
    const decision = decideRunResolution({ runs: [ACTIVE_A], resume: true, runId: 'ghost' })
    expect(formatRefusal(decision, CTX)).toContain('ghost')
  })

  it('falls back to a generic command for a skill with no run.sh convention', () => {
    const decision = decideRunResolution({ runs: [ACTIVE_A], resume: false })
    const message = formatRefusal(decision, { skill: 'qa-browser-test', feature: 'BCIN-1' })
    expect(message).toContain('qa-browser-test')
    expect(message).toContain('--resume')
  })
})

describe('purity', () => {
  it('does not mutate the runs it is given', () => {
    const runs = [{ ...ACTIVE_A }, { ...ACTIVE_B }]
    const snapshot = JSON.stringify(runs)
    decideRunResolution({ runs, resume: true })
    expect(JSON.stringify(runs)).toBe(snapshot)
  })

  it('is deterministic', () => {
    const once = decideRunResolution({ runs: [ACTIVE_A, ACTIVE_B], resume: true })
    const twice = decideRunResolution({ runs: [ACTIVE_A, ACTIVE_B], resume: true })
    expect(once).toEqual(twice)
  })
})
