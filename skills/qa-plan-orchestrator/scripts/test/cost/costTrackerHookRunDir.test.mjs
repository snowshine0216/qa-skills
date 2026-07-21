// Characterization test for the run-directory read helpers extracted out of
// costTrackerHook.mjs (batch-1 decomposition): readTask/readEvents/
// appendEvent/readPhase4aBreakdown/readRunUsage/parseRunId are pure I/O
// adapters around the run dir's own artifacts (task.json, cost_events.jsonl,
// phase4a_subcategory_breakdown.json, run_usage.{json,md}) — pinned here
// directly against the new module's own export surface.
//
// This does NOT touch costTrackerHook.mjs's fire-and-forget "always exit 0"
// CLI contract (cliMatrix.costTrackerHook.test.mjs / costTrackerHook.smoke/
// .runUsage/.phase45Usage.test.mjs already pin that end-to-end via subprocess)
// — main()'s single top-level catch and the module guard are untouched by
// this extraction; these helpers keep the exact same try/catch shapes they
// always had, just relocated.
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  readTask,
  readEvents,
  appendEvent,
  readPhase4aBreakdown,
  readRunUsage,
  parseRunId,
} from '../../lib/cost/costTrackerHookRunDir.mjs'

const dirs = []
async function newTmp() {
  const d = await mkdtemp(join(tmpdir(), 'cth-rundir-test-'))
  dirs.push(d)
  return d
}
afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})

describe('readTask', () => {
  it('returns {} when task.json is absent', async () => {
    const dir = await newTmp()
    expect(await readTask(dir)).toEqual({})
  })
  it('parses a valid task.json', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'task.json'), JSON.stringify({ feature_id: 'X' }), 'utf8')
    expect(await readTask(dir)).toEqual({ feature_id: 'X' })
  })
  it('returns {} on corrupt JSON (never throws)', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'task.json'), 'not json', 'utf8')
    expect(await readTask(dir)).toEqual({})
  })
})

describe('readEvents', () => {
  it('returns [] when cost_events.jsonl is absent', async () => {
    const dir = await newTmp()
    expect(await readEvents(dir)).toEqual([])
  })
  it('parses valid JSONL lines', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'cost_events.jsonl'), '{"kind":"start"}\n{"kind":"end"}\n', 'utf8')
    expect(await readEvents(dir)).toEqual([{ kind: 'start' }, { kind: 'end' }])
  })
  it('silently skips corrupt lines (no throw)', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'cost_events.jsonl'), '{"kind":"start"}\nNOT JSON\n{"kind":"end"}\n', 'utf8')
    expect(await readEvents(dir)).toEqual([{ kind: 'start' }, { kind: 'end' }])
  })
})

describe('appendEvent', () => {
  it('creates the run dir and appends a JSON line', async () => {
    const dir = await newTmp()
    const target = join(dir, 'nested')
    await appendEvent(target, { kind: 'open', stage: 'phase4a' })
    expect(await readEvents(target)).toEqual([{ kind: 'open', stage: 'phase4a' }])
  })
})

describe('readPhase4aBreakdown', () => {
  it('returns null when the breakdown file is absent', async () => {
    const dir = await newTmp()
    expect(await readPhase4aBreakdown(dir)).toBeNull()
  })
  it('parses a valid breakdown file', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'phase4a_subcategory_breakdown.json'), JSON.stringify({ a: 1 }), 'utf8')
    expect(await readPhase4aBreakdown(dir)).toEqual({ a: 1 })
  })
})

describe('readRunUsage', () => {
  it('returns null when no run-level usage capture is present', async () => {
    const dir = await newTmp()
    expect(await readRunUsage(dir)).toBeNull()
  })
  it('parses run_usage.json into {source, tokens}', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'run_usage.json'), JSON.stringify({
      input_tokens: 10, output_tokens: 20, cache_read_tokens: 0, cache_creation_tokens: 0,
    }), 'utf8')
    const result = await readRunUsage(dir)
    expect(result.tokens.input).toBe(10)
    expect(result.tokens.output).toBe(20)
    expect(result.source).toBe('usage.json')
  })
})

describe('parseRunId', () => {
  it('extracts the --run-id value', () => {
    expect(parseRunId(['--run-id', 'BCIN-1'])).toBe('BCIN-1')
  })
  it('returns undefined when absent', () => {
    expect(parseRunId([])).toBeUndefined()
  })
})
