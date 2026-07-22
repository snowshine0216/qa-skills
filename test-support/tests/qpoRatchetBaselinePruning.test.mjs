// Direct unit coverage for baselinePruning.mjs's pruneBaseline (batch-9 task
// 4). Recorded during workstream 0: pruneBaseline handled duplicate
// `path::name` oversizedFunctions entries less robustly than
// ratchet.mjs's diffSized (the C1 fix — a duplicate function-name key
// collision that once hid a 55->199-line growth — was applied to diffSized
// only). Harmless at 0 duplicates (today's baseline), but silently wrong the
// moment two functions in one file share a name: the old single-key `Set`
// approach pruned EVERY baseline entry sharing a path::name key whenever ANY
// one of them resolved, discarding grandfathering for a sibling function
// that never actually shrank. That sibling's very next size check then fails
// LOUD with a false "NEW oversized function" report — wrong, but not silent.
import { describe, it, expect } from 'vitest'
import { pruneBaseline } from '../qpo-ratchet/baselinePruning.mjs'

describe('pruneBaseline — duplicate path::name oversizedFunctions entries', () => {
  const PATH = 'skills/qa-plan-orchestrator/scripts/lib/example.mjs'
  const NAME = '<anonymous>'

  it('prunes only the SPECIFIC resolved entry, leaving a same-key sibling at a different line count untouched', () => {
    // Two distinct oversized functions in the same file happen to share a
    // name (a common real case: two anonymous callbacks). Only the 55-line
    // one was actually fixed (shrunk below the limit, so absent from
    // `resolved.functions` is wrong — it MUST be named there since it's the
    // one diffSized determined is gone); the 199-line one is untouched and
    // still oversized.
    const baseline = {
      oversizedModules: [],
      oversizedFunctions: [
        { path: PATH, name: NAME, lines: 55 },
        { path: PATH, name: NAME, lines: 199 },
      ],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }
    const resolved = {
      modules: [],
      functions: [{ path: PATH, name: NAME, lines: 55 }],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }

    const pruned = pruneBaseline(baseline, resolved)

    expect(pruned.oversizedFunctions).toEqual([{ path: PATH, name: NAME, lines: 199 }])
  })

  it('prunes exactly one occurrence per resolved entry when baseline holds TRUE duplicates (identical path+name+lines)', () => {
    const baseline = {
      oversizedModules: [],
      oversizedFunctions: [
        { path: PATH, name: NAME, lines: 60 },
        { path: PATH, name: NAME, lines: 60 },
      ],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }
    const resolved = {
      modules: [],
      functions: [{ path: PATH, name: NAME, lines: 60 }],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }

    const pruned = pruneBaseline(baseline, resolved)

    // One of the two identical 60-line entries is consumed; the other stays
    // — never both (that would silently over-prune a still-live violation).
    expect(pruned.oversizedFunctions).toEqual([{ path: PATH, name: NAME, lines: 60 }])
  })

  it('prunes BOTH duplicate entries when both are individually named in resolved', () => {
    const baseline = {
      oversizedModules: [],
      oversizedFunctions: [
        { path: PATH, name: NAME, lines: 55 },
        { path: PATH, name: NAME, lines: 199 },
      ],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }
    const resolved = {
      modules: [],
      functions: [
        { path: PATH, name: NAME, lines: 55 },
        { path: PATH, name: NAME, lines: 199 },
      ],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }

    const pruned = pruneBaseline(baseline, resolved)

    expect(pruned.oversizedFunctions).toEqual([])
  })

  it('leaves the baseline function list untouched (byte-identical entries) when nothing resolved', () => {
    const baseline = {
      oversizedModules: [],
      oversizedFunctions: [
        { path: PATH, name: NAME, lines: 55 },
        { path: PATH, name: NAME, lines: 199 },
      ],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }
    const resolved = { modules: [], functions: [], cycles: [], reverseDeps: [], unresolvableDynamic: [] }

    const pruned = pruneBaseline(baseline, resolved)

    expect(pruned.oversizedFunctions).toEqual(baseline.oversizedFunctions)
  })

  it('preserves an unknown top-level baseline key across a prune (no top-level key is dropped)', () => {
    const baseline = {
      schemaVersion: 3,
      oversizedModules: [],
      oversizedFunctions: [{ path: PATH, name: NAME, lines: 55 }],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }
    const resolved = {
      modules: [],
      functions: [{ path: PATH, name: NAME, lines: 55 }],
      cycles: [],
      reverseDeps: [],
      unresolvableDynamic: [],
    }

    const pruned = pruneBaseline(baseline, resolved)

    expect(pruned.schemaVersion).toBe(3)
    expect(pruned.oversizedFunctions).toEqual([])
  })
})
