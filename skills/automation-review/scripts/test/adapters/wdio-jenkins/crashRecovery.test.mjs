import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recoverCrashed, specScope } from '../../../lib/adapters/wdio-jenkins/crashRecovery.mjs'
import { failureInventory } from '../../../lib/adapters/wdio-jenkins/inventory.mjs'
import { toLines } from '../../../lib/adapters/wdio-jenkins/parse/lines.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'parse', 'fixtures')
const fixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const PROMPTS = 'tests/wdio/specs/regression/reportEditor/reportFilterTransitions/ReportEditor_filterPrompts.spec.js'

describe('specScope', () => {
  it('bounds a crashed spec by its worker, from the start up to its FAILED line', () => {
    expect(specScope(toLines(fixture('reportFilterTransitions-24.console.txt')), 356)).toEqual({ worker: '0-1', from: 1, to: 356 })
  })

  it('starts after the previous PASSED/FAILED line of the same worker', () => {
    const lines = ['[0-0] PASSED in chrome - file:///specs/a.spec.js', '[0-1] FAILED in chrome - file:///specs/x.spec.js', '[0-0] FAILED in chrome - file:///specs/b.spec.js']
    expect(specScope(lines, 3)).toEqual({ worker: '0-0', from: 2, to: 3 })
  })

  it('has no scope when the FAILED line has no worker prefix', () => {
    expect(specScope(['FAILED in chrome - file:///specs/a.spec.js'], 1)).toBeNull()
  })
})

describe('recoverCrashed', () => {
  it('recovers BCIN-9416_06 and the crash-cut _13 for the crashed prompts spec of #24', () => {
    const text = fixture('reportFilterTransitions-24.console.txt')
    const out = recoverCrashed(text, failureInventory(text, 'tests/wdio'))
    expect(out.crashed).toEqual([])
    expect(out.recovered.map((r) => [r.spec, r.line, r.tcs.map((t) => t.tcId)])).toEqual([[PROMPTS, 356, ['BCIN-9416_06', 'BCIN-9416_13']]])
  })

  it('splits two crashed specs that ran on one worker by the FAILED line order', () => {
    const text = [
      '[0-0] RUNNING in chrome - file:///specs/a.spec.js',
      '[0-0] 👉👇 [X-1_01] one',
      '[0-0] 👉❌ [X-1_01] one',
      '[0-0] FAILED in chrome - file:///specs/a.spec.js',
      '[0-0] RUNNING in chrome - file:///specs/b.spec.js',
      '[0-0] 👉👇 [X-1_02] two',
      '[0-0] 👉❌ [X-1_02] two',
      '[0-0] 👉👇 [X-1_03] three',
      '[0-0] FAILED in chrome - file:///specs/b.spec.js',
    ].join('\n')
    const out = recoverCrashed(text, failureInventory(text, 'tests/wdio'))
    expect(out.recovered.map((r) => [r.spec, r.tcs.map((t) => t.tcId)])).toEqual([
      ['tests/wdio/specs/a.spec.js', ['X-1_01']],
      ['tests/wdio/specs/b.spec.js', ['X-1_02', 'X-1_03']],
    ])
  })

  it('keeps a crashed spec with no failed or crash-cut TC in the crashed list', () => {
    const text = ['[0-0] 👉👇 [X-1_01] one', '[0-0] 👉✅ [X-1_01] one', '[0-0] FATAL ERROR: heap', '[0-0] FAILED in chrome - file:///specs/a.spec.js'].join('\n')
    const out = recoverCrashed(text, failureInventory(text, 'tests/wdio'))
    expect(out).toEqual({ recovered: [], crashed: [{ spec: 'tests/wdio/specs/a.spec.js', line: 4 }] })
  })

  it('recovers even when the console has a Failed Detail block for other specs, skipping ids it already has', () => {
    const inventory = { tcs: [{ tcId: 'X-1_02' }], crashed: [{ spec: 'tests/wdio/specs/a.spec.js', line: 5 }], details: [{ tcId: 'X-1_02' }] }
    const text = ['[0-0] 👉👇 [X-1_01] one', '[0-0] 👉❌ [X-1_01] one', '[0-0] 👉👇 [X-1_02] two', '[0-0] 👉❌ [X-1_02] two', '[0-0] FAILED in chrome - file:///specs/a.spec.js'].join('\n')
    const out = recoverCrashed(text, inventory)
    expect(out.crashed).toEqual([])
    expect(out.recovered.map((r) => [r.spec, r.tcs.map((t) => t.tcId)])).toEqual([['tests/wdio/specs/a.spec.js', ['X-1_01']]])
  })
})
