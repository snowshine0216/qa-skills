// machineIo.mjs: the TLC runs, coverage record and PBT summaries a plan folder's machine time comes from
// (SPEC-plan-run-metrics M2). Real temp folders; bad, escaping and symlinked inputs are skipped.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { readMachineInputs } from '../../lib/metrics/machineIo.mjs'

let root
let featureDir
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'qtp-machine-'))
  featureDir = join(root, 'output', 'qa-test-plan', 'BCIN-1-formal')
  mkdirSync(join(featureDir, 'formal'), { recursive: true })
})
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

const put = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value))
}
const pointer = (run) => JSON.stringify({ schema: 'formal-tlc-run-pointer/v1', run })
const RUN = { schema: 'formal-tlc-run/v1', startedAt: '2026-11-26T09:16:00.000Z', wallMs: 42_400 }

describe('readMachineInputs', () => {
  it('follows runs.jsonl pointers under the main root, skipping bad lines, missing, escaping and symlinked runs', () => {
    const good = 'output/qa-test-plan/models/M/1/run.json'
    put(join(root, good), RUN)
    put(join(root, 'outside.json'), RUN)
    put(join(root, 'output/qa-test-plan/models/M/real.json'), RUN)
    mkdirSync(join(root, 'output/qa-test-plan/models/M/2'), { recursive: true })
    symlinkSync(join(root, 'output/qa-test-plan/models/M/real.json'), join(root, 'output/qa-test-plan/models/M/2/run.json'))
    const lines = [pointer(good), 'not json', pointer('../escape/run.json'), pointer('/etc/hosts'), pointer('output/qa-test-plan/models/M/2/run.json'), pointer('output/missing/run.json'), JSON.stringify({ schema: 'other', run: good })]
    put(join(featureDir, 'formal', 'runs.jsonl'), `${lines.join('\n')}\n`)
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: 'BCIN-1' }).tlcRuns).toEqual([RUN])
  })

  it('reads formal/coverage.json, and null when it is absent or a symlink', () => {
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: 'BCIN-1' }).coverage).toBeNull()
    const coverage = { schema: 'formal-coverage/v1', at: '2026-11-26T09:24:00.000Z', wallMs: 3000 }
    put(join(root, 'cov.json'), coverage)
    symlinkSync(join(root, 'cov.json'), join(featureDir, 'formal', 'coverage.json'))
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: 'BCIN-1' }).coverage).toBeNull()
    rmSync(join(featureDir, 'formal', 'coverage.json'))
    put(join(featureDir, 'formal', 'coverage.json'), coverage)
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: 'BCIN-1' }).coverage).toEqual(coverage)
  })

  it('keeps only this feature\'s PBT summaries under <main>/output/qa-formal/pbt/', () => {
    const own = { schema: 'formal-pbt-run/v1', featureKey: 'BCIN-1', startedAt: '2026-11-26T09:22:00.000Z', wallMs: 90_000 }
    put(join(root, 'output/qa-formal/pbt/a/summary.json'), own)
    put(join(root, 'output/qa-formal/pbt/b/summary.json'), { ...own, featureKey: 'BCIN-2' })
    put(join(root, 'output/qa-formal/pbt/c/summary.json'), { ...own, featureKey: null })
    put(join(root, 'output/qa-formal/pbt/d/summary.json'), '{oops')
    put(join(root, 'elsewhere.json'), own)
    mkdirSync(join(root, 'output/qa-formal/pbt/e'))
    symlinkSync(join(root, 'elsewhere.json'), join(root, 'output/qa-formal/pbt/e/summary.json'))
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: 'BCIN-1' }).pbtRuns).toEqual([own])
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: null }).pbtRuns).toEqual([])
  })

  it('lists the activity timestamps: each TLC run start, the coverage `at`, and each own PBT run start', () => {
    put(join(root, 'output/qa-test-plan/models/M/1/run.json'), RUN)
    put(join(featureDir, 'formal', 'runs.jsonl'), `${pointer('output/qa-test-plan/models/M/1/run.json')}\n`)
    put(join(featureDir, 'formal', 'coverage.json'), { schema: 'formal-coverage/v1', at: '2026-11-26T09:24:00.000Z', wallMs: 3000 })
    const own = { schema: 'formal-pbt-run/v1', featureKey: 'BCIN-1', startedAt: '2026-11-26T09:22:00.000Z', wallMs: 90_000 }
    put(join(root, 'output/qa-formal/pbt/a/summary.json'), own)
    put(join(root, 'output/qa-formal/pbt/b/summary.json'), { ...own, featureKey: 'BCIN-2', startedAt: '2026-11-26T09:23:00.000Z' })
    put(join(root, 'output/qa-formal/pbt/c/summary.json'), { ...own, startedAt: 42 })
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: 'BCIN-1' }).activity)
      .toEqual(['2026-11-26T09:16:00.000Z', '2026-11-26T09:24:00.000Z', '2026-11-26T09:22:00.000Z'])
  })

  it('gives empty inputs for a folder with nothing formal', () => {
    rmSync(join(featureDir, 'formal'), { recursive: true })
    expect(readMachineInputs({ featureDir, mainRoot: root, featureKey: 'BCIN-1' })).toEqual({ tlcRuns: [], coverage: null, pbtRuns: [], activity: [] })
  })
})
