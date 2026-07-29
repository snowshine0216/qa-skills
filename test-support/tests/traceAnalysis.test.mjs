// The trace ratchet's measurement (plan S11 §2): does every dispatch branch and
// every spawn site still emit a trace record?
//
// THE FAILURE IT EXISTS TO CATCH IS SILENT. spawnAgents.mjs derives its trace
// context as `runDir: opts?.runDir ?? null`, and both onDispatch and
// onCompletion return early when that is null. A spawn site that forgets to
// thread `runDir` therefore dispatches a subagent, costs real tokens, and
// writes NO llm record — and nothing anywhere says so. The run looks like a run
// that never called an agent.
//
// Pure: every function here takes source text and returns findings. The file
// walk belongs to the CLI and the gate test.
import { describe, it, expect } from 'vitest'
import {
  findSpawnSites,
  findDispatchViolations,
  countTraceEmitters,
  deriveTraceFindings,
} from '../trace-ratchet/traceAnalysis.mjs'

// The options object is the last parameter of each declared signature, so its
// INDEX is registry data. Reading the last argument instead would inspect the
// agents array when `runSourceFamilyAgents(agents)` lets its options default.
const SPAWN_FNS = [
  { name: 'runSingleAgent', optionsIndex: 3 },
  { name: 'runSourceFamilyAgents', optionsIndex: 1 },
]

const analyseSpawns = (source, path = 'a.mjs') =>
  findSpawnSites(source, path, { spawnFunctions: SPAWN_FNS, requiredOption: 'runDir' })

describe('findSpawnSites — a spawn must be handed the run it belongs to', () => {
  it('passes a call whose options object carries runDir as a shorthand', () => {
    const found = analyseSpawns(`
      export async function go(runDir) {
        await runSingleAgent('id', 'prompt', '/out.md', { phaseId: 'phase3', runDir })
      }
    `)
    expect(found.untraced).toEqual([])
    expect(found.unverifiable).toEqual([])
    expect(found.total).toBe(1)
  })

  it('passes a call whose options object carries runDir as an explicit key', () => {
    const found = analyseSpawns(`await runSingleAgent('id', 'p', '/o.md', { runDir: someOtherName, phaseId })`)
    expect(found.untraced).toEqual([])
    expect(found.total).toBe(1)
  })

  // The regression this ratchet is for: the call still works, still costs a
  // subagent, and emits nothing.
  it('FAILS a call whose options object omits runDir, naming the file and line', () => {
    const found = analyseSpawns(`
      await runSingleAgent('id', 'p', '/o.md', { phaseId: 'phase3', agentName: 'x' })
    `, 'skills/x/y.mjs')

    expect(found.untraced).toEqual([
      { path: 'skills/x/y.mjs', line: 2, callee: 'runSingleAgent', reason: 'no runDir in the options object' },
    ])
  })

  it('FAILS a call with no options object at all', () => {
    const found = analyseSpawns(`await runSourceFamilyAgents(agents)`)
    expect(found.untraced).toHaveLength(1)
    expect(found.untraced[0].callee).toBe('runSourceFamilyAgents')
  })

  // Never baselined, on the same rule facadeImportAnalysis uses for
  // unresolvable chains: a call the analysis could not verify must always
  // surface. Baselining it would let "we could not check this one" become
  // "this one is fine" the moment somebody ran --update.
  it('reports an options object it cannot read as UNVERIFIABLE, not as passing', () => {
    const spread = analyseSpawns(`await runSingleAgent('id', 'p', '/o.md', { ...opts })`)
    expect(spread.untraced).toEqual([])
    expect(spread.unverifiable).toHaveLength(1)
    expect(spread.unverifiable[0].reason).toMatch(/spread/)

    const variable = analyseSpawns(`await runSingleAgent('id', 'p', '/o.md', opts)`)
    expect(variable.unverifiable).toHaveLength(1)
    expect(variable.unverifiable[0].reason).toMatch(/not an object literal/)
  })

  it('ignores calls to anything that is not a registered spawn function', () => {
    expect(analyseSpawns(`await runSomethingElse('id', { phaseId: 'p' })`).total).toBe(0)
  })

  it('finds a spawn nested inside a callback, not just at the top level', () => {
    const found = analyseSpawns(`
      const results = await Promise.all(items.map(async (item) => {
        return runSingleAgent(item.id, item.prompt, item.out, { phaseId: 'phase1' })
      }))
    `)
    expect(found.untraced).toHaveLength(1)
  })
})

const DISPATCHER = { module: 'd.mjs', routing: 'routePhase', bracket: 'beginPhaseTrace' }

describe('findDispatchViolations — every dispatch branch runs inside the trace bracket', () => {
  it('passes the real shape: one entry point that brackets the routing table', () => {
    const source = `
      export async function dispatchPhase(phaseId, featureId, runDir, dryRun) {
        const trace = await beginPhaseTrace(phaseId, featureId, runDir)
        try {
          await routePhase(phaseId, featureId, runDir, dryRun)
        } catch (error) {
          await endPhaseTrace(trace, error)
          throw error
        }
        await endPhaseTrace(trace, null)
      }
    `
    expect(findDispatchViolations(source, 'd.mjs', DISPATCHER)).toEqual([])
  })

  // The plan's own words: "a new dispatch branch that skips the trace bracket
  // loses parameters as well as lifecycle".
  it('FAILS a second entry point that routes without opening a trace', () => {
    const source = `
      export async function dispatchPhase(phaseId, f, runDir, dry) {
        const trace = await beginPhaseTrace(phaseId, f, runDir)
        await routePhase(phaseId, f, runDir, dry)
        await endPhaseTrace(trace, null)
      }
      export async function dispatchPhaseQuickly(phaseId, f, runDir, dry) {
        await routePhase(phaseId, f, runDir, dry)
      }
    `
    const violations = findDispatchViolations(source, 'd.mjs', DISPATCHER)
    expect(violations).toEqual([
      { path: 'd.mjs', line: 8, routing: 'routePhase', bracket: 'beginPhaseTrace', reason: 'routePhase is called outside any function that opens a beginPhaseTrace bracket' },
    ])
  })

  it('FAILS a routing call at module top level, where no function can bracket it', () => {
    expect(findDispatchViolations(`await routePhase('phase0', f, runDir, false)`, 'd.mjs', DISPATCHER))
      .toHaveLength(1)
  })

  // A routing call inside a callback inside a bracketed function is bracketed:
  // the trace is open for the whole of the outer call.
  it('passes a routing call nested inside a callback of a bracketed function', () => {
    const source = `
      export async function dispatchAll(ids, f, runDir) {
        const trace = await beginPhaseTrace('all', f, runDir)
        await Promise.all(ids.map((id) => routePhase(id, f, runDir, false)))
        await endPhaseTrace(trace, null)
      }
    `
    expect(findDispatchViolations(source, 'd.mjs', DISPATCHER)).toEqual([])
  })

  it('is silent about a module that never routes at all', () => {
    expect(findDispatchViolations(`export const x = 1`, 'd.mjs', DISPATCHER)).toEqual([])
  })
})

describe('countTraceEmitters — how many trace records a module can still write', () => {
  const EMITTERS = ['appendTrace', 'appendTraceSync']

  it('counts every call to a registered emitter, including nested ones', () => {
    const source = `
      import { appendTrace, appendTraceSync } from './writer.mjs'
      export async function open(runDir, ctx) {
        await appendTrace(runDir, stageRecord(ctx, 'open'))
        for (const row of rows) await appendTrace(runDir, buildIoRecord(row))
      }
      export function crash(runDir, ctx) { appendTraceSync(runDir, pauseRecord(ctx)) }
    `
    expect(countTraceEmitters(source, 'x.mjs', EMITTERS)).toBe(3)
  })

  // The import is not a call. Counting it would make a module that imports the
  // writer and never uses it look instrumented.
  it('does not count the import specifier as an emitter', () => {
    expect(countTraceEmitters(`import { appendTrace } from './writer.mjs'`, 'x.mjs', EMITTERS)).toBe(0)
  })

  it('answers 0 for a module that emits nothing', () => {
    expect(countTraceEmitters(`export const x = 1`, 'x.mjs', EMITTERS)).toBe(0)
  })
})

describe('deriveTraceFindings — the whole measurement, from sources the caller read', () => {
  const SCOPE = {
    spawnFunctions: SPAWN_FNS,
    requiredSpawnOption: 'runDir',
    traceEmitters: ['appendTrace'],
    dispatchers: [DISPATCHER],
  }

  const SOURCES = [
    { path: 'a.mjs', source: `export async function go(runDir) { await runSingleAgent('i', 'p', '/o', { runDir }) }` },
    { path: 'b.mjs', source: `export async function bad() { await runSingleAgent('i', 'p', '/o', { phaseId: 'x' }) }` },
    { path: 'c.mjs', source: `export async function emit(runDir) { await appendTrace(runDir, {}) ; await appendTrace(runDir, {}) }` },
    { path: 'd.mjs', source: `export async function loose() { await routePhase('p') }` },
  ]

  const findings = deriveTraceFindings(SOURCES, SCOPE)

  it('names every spawn site that would write nothing', () => {
    expect(findings.untracedSpawnSites).toEqual([
      { path: 'b.mjs', line: 1, callee: 'runSingleAgent', reason: 'no runDir in the options object' },
    ])
  })

  it('names every dispatch that escapes its trace bracket', () => {
    expect(findings.untracedDispatch).toHaveLength(1)
    expect(findings.untracedDispatch[0].path).toBe('d.mjs')
  })

  // A FLOOR, not a ceiling: this is the number the "delete one appendTrace call
  // and watch it go red" demonstration reads.
  it('records the emitter count per module, and omits modules that emit none', () => {
    expect(findings.traceEmitters).toEqual([{ path: 'c.mjs', count: 2 }])
  })

  it('sorts every list, so two runs over one tree produce identical findings', () => {
    const reversed = deriveTraceFindings([...SOURCES].reverse(), SCOPE)
    expect(reversed).toEqual(findings)
  })

  it('propagates a syntax error rather than reading an unparseable file as compliant', () => {
    expect(() => deriveTraceFindings([{ path: 'x.mjs', source: 'function (' }], SCOPE))
      .toThrow(/Failed to parse x\.mjs/)
  })
})
