// The trace ratchet's comparison and its baseline arithmetic.
//
// It ratchets in TWO DIRECTIONS at once, which is the whole design:
//
//   violations (untracedSpawnSites, untracedDispatch) are a CEILING — a new one
//   fails, and one that disappears is a stale baseline entry to prune.
//
//   traceEmitters is a FLOOR — a module that emits FEWER trace records than the
//   baseline says has lost instrumentation, and that is the regression the plan
//   asks to be demonstrable ("delete one appendTrace call, show it red"). A
//   module that emits MORE is an improvement, and the stale entry `--update`
//   resolves is the floor being raised.
//
// Getting the direction right per list is the point. One direction for both
// would either bank every removed trace call as fine, or refuse every new one.
import { describe, it, expect } from 'vitest'
import { compareTraceBaseline, pruneTraceBaseline, EMPTY_TRACE_BASELINE } from '../trace-ratchet/traceRatchet.mjs'

const spawn = (path, line = 1) => ({ path, line, callee: 'runSingleAgent', reason: 'no runDir in the options object' })
const dispatch = (path, line = 1) => ({ path, line, routing: 'routePhase', bracket: 'beginPhaseTrace', reason: 'x' })

const findings = (over = {}) => ({
  untracedSpawnSites: [],
  unverifiableSpawnSites: [],
  untracedDispatch: [],
  traceEmitters: [],
  ...over,
})

const baseline = (over = {}) => ({ ...EMPTY_TRACE_BASELINE, ...over })

describe('compareTraceBaseline — a clean tree stays clean', () => {
  it('is ok when current matches the baseline exactly', () => {
    const result = compareTraceBaseline(
      baseline({ traceEmitters: [{ path: 'a.mjs', count: 3 }] }),
      findings({ traceEmitters: [{ path: 'a.mjs', count: 3 }] })
    )
    expect(result.ok).toBe(true)
    expect(result.staleBaselineEntries).toEqual([])
  })

  it('is ok on an empty baseline against an empty tree', () => {
    expect(compareTraceBaseline(EMPTY_TRACE_BASELINE, findings()).ok).toBe(true)
  })
})

describe('compareTraceBaseline — violations are a ceiling', () => {
  it('FAILS a spawn site that is new since the baseline', () => {
    const result = compareTraceBaseline(EMPTY_TRACE_BASELINE, findings({ untracedSpawnSites: [spawn('new.mjs')] }))
    expect(result.ok).toBe(false)
    expect(result.newUntracedSpawnSites).toEqual([spawn('new.mjs')])
  })

  it('FAILS a dispatch that is new since the baseline', () => {
    const result = compareTraceBaseline(EMPTY_TRACE_BASELINE, findings({ untracedDispatch: [dispatch('new.mjs')] }))
    expect(result.ok).toBe(false)
    expect(result.newUntracedDispatch).toHaveLength(1)
  })

  it('tolerates a baselined violation, which is what makes it a ratchet', () => {
    const result = compareTraceBaseline(
      baseline({ untracedSpawnSites: [spawn('known.mjs')] }),
      findings({ untracedSpawnSites: [spawn('known.mjs')] })
    )
    expect(result.ok).toBe(true)
  })

  it('marks a fixed violation as a stale baseline entry, so --update can prune it', () => {
    const result = compareTraceBaseline(baseline({ untracedSpawnSites: [spawn('fixed.mjs')] }), findings())
    expect(result.ok).toBe(true)
    expect(result.staleBaselineEntries).toEqual([{ type: 'untracedSpawnSite', ...spawn('fixed.mjs') }])
  })
})

// The same rule facadeImportAnalysis applies to unresolvable chains. A call the
// analysis could not read is a QUESTION, and a question that can be baselined
// becomes an answer the first time somebody runs --update.
describe('compareTraceBaseline — unverifiable spawn sites are never baselined', () => {
  it('FAILS on an unverifiable site even when the baseline lists it', () => {
    const unreadable = { path: 'x.mjs', line: 4, callee: 'runSingleAgent', reason: 'the options object is built with a spread, so runDir cannot be checked here' }
    const result = compareTraceBaseline(
      baseline({ unverifiableSpawnSites: [unreadable] }),
      findings({ unverifiableSpawnSites: [unreadable] })
    )
    expect(result.ok).toBe(false)
    expect(result.unverifiableSpawnSites).toEqual([unreadable])
  })
})

describe('compareTraceBaseline — the emitter count is a floor', () => {
  it('FAILS a module that now emits fewer trace records than the baseline', () => {
    const result = compareTraceBaseline(
      baseline({ traceEmitters: [{ path: 'phaseTrace.mjs', count: 6 }] }),
      findings({ traceEmitters: [{ path: 'phaseTrace.mjs', count: 5 }] })
    )
    expect(result.ok).toBe(false)
    expect(result.shrunkEmitters).toEqual([{ path: 'phaseTrace.mjs', count: 5, baselineCount: 6 }])
  })

  // Deleting the last appendTrace in a module drops it out of the findings
  // entirely; "absent" must not read as "unchanged".
  it('FAILS a module that has stopped emitting altogether', () => {
    const result = compareTraceBaseline(
      baseline({ traceEmitters: [{ path: 'gone.mjs', count: 2 }] }),
      findings()
    )
    expect(result.ok).toBe(false)
    expect(result.shrunkEmitters).toEqual([{ path: 'gone.mjs', count: 0, baselineCount: 2 }])
  })

  it('passes a module that emits MORE, and marks the floor as raisable', () => {
    const result = compareTraceBaseline(
      baseline({ traceEmitters: [{ path: 'a.mjs', count: 2 }] }),
      findings({ traceEmitters: [{ path: 'a.mjs', count: 4 }] })
    )
    expect(result.ok).toBe(true)
    expect(result.staleBaselineEntries).toEqual([{ type: 'traceEmitters', path: 'a.mjs', count: 4, baselineCount: 2 }])
  })

  it('treats a newly-instrumented module as a floor to record, not a failure', () => {
    const result = compareTraceBaseline(EMPTY_TRACE_BASELINE, findings({ traceEmitters: [{ path: 'fresh.mjs', count: 1 }] }))
    expect(result.ok).toBe(true)
    expect(result.staleBaselineEntries).toEqual([{ type: 'traceEmitters', path: 'fresh.mjs', count: 1, baselineCount: 0 }])
  })
})

describe('pruneTraceBaseline — --update writes the improvements and nothing else', () => {
  it('drops a violation that has been fixed', () => {
    const next = pruneTraceBaseline(
      baseline({ untracedSpawnSites: [spawn('fixed.mjs'), spawn('still.mjs')] }),
      compareTraceBaseline(baseline({ untracedSpawnSites: [spawn('fixed.mjs'), spawn('still.mjs')] }),
        findings({ untracedSpawnSites: [spawn('still.mjs')] }))
    )
    expect(next.untracedSpawnSites).toEqual([spawn('still.mjs')])
  })

  it('raises a floor that the tree has grown past', () => {
    const before = baseline({ traceEmitters: [{ path: 'a.mjs', count: 2 }] })
    const next = pruneTraceBaseline(before, compareTraceBaseline(before, findings({ traceEmitters: [{ path: 'a.mjs', count: 5 }] })))
    expect(next.traceEmitters).toEqual([{ path: 'a.mjs', count: 5 }])
  })

  it('records a module that has become instrumented since the baseline', () => {
    const next = pruneTraceBaseline(EMPTY_TRACE_BASELINE,
      compareTraceBaseline(EMPTY_TRACE_BASELINE, findings({ traceEmitters: [{ path: 'fresh.mjs', count: 1 }] })))
    expect(next.traceEmitters).toEqual([{ path: 'fresh.mjs', count: 1 }])
  })

  it('keeps the floors sorted, so an --update diff shows only what changed', () => {
    const before = baseline({ traceEmitters: [{ path: 'b.mjs', count: 1 }] })
    const next = pruneTraceBaseline(before, compareTraceBaseline(before, findings({
      traceEmitters: [{ path: 'b.mjs', count: 1 }, { path: 'a.mjs', count: 1 }],
    })))
    expect(next.traceEmitters.map((row) => row.path)).toEqual(['a.mjs', 'b.mjs'])
  })

  // Accepting a NEW violation is deliberately not reachable by running a
  // command — the CLI refuses to write in that state, so loosening the ratchet
  // has to show up as a hand edit in the diff.
  it('leaves an unfixed violation exactly as it was', () => {
    const before = baseline({ untracedSpawnSites: [spawn('known.mjs')] })
    const next = pruneTraceBaseline(before, compareTraceBaseline(before, findings({ untracedSpawnSites: [spawn('known.mjs')] })))
    expect(next.untracedSpawnSites).toEqual([spawn('known.mjs')])
  })

  it('preserves any baseline key it does not know about', () => {
    const before = { ...EMPTY_TRACE_BASELINE, note: 'why these are here' }
    expect(pruneTraceBaseline(before, compareTraceBaseline(before, findings())).note).toBe('why these are here')
  })
})
