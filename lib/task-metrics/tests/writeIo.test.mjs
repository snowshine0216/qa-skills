// Integration tests for the task-metrics writer and reader against real temp folders.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { taskMetricsPath } from '../paths.mjs'
import { readTaskMetrics, taskMetricsWriteErrors, writeTaskMetrics } from '../writeIo.mjs'
import { ownerExample } from './fixtures.mjs'

let runDir
beforeEach(() => {
  runDir = realpathSync(mkdtempSync(join(tmpdir(), 'task-metrics-')))
  for (const rel of ownerExample().evidence) {
    mkdirSync(join(runDir, rel, '..'), { recursive: true })
    writeFileSync(join(runDir, rel), '{}')
  }
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

const NOW = new Date('2026-11-26T04:40:00.123Z')
const versionsDir = () => join(runDir, 'metrics', 'versions')

describe('writeTaskMetrics', () => {
  it('writes a valid record to its slugged path as formatted JSON', () => {
    const record = ownerExample()
    const res = writeTaskMetrics(runDir, record, { now: NOW })
    expect(res).toEqual({ path: taskMetricsPath(runDir, record.task_id), versionPath: null })
    expect(JSON.parse(readFileSync(res.path, 'utf8'))).toEqual(record)
    expect(readdirSync(join(runDir, 'metrics'))).toEqual([res.path.split('/').at(-1)])
  })

  it('throws with the validation errors and writes nothing for an invalid record', () => {
    const bad = { ...ownerExample(), attempt: 5 }
    expect(() => writeTaskMetrics(runDir, bad)).toThrow(expect.objectContaining({ errors: [expect.stringMatching(/attempt: must equal/)] }))
    expect(existsSync(join(runDir, 'metrics'))).toBe(false)
  })

  it('rejects evidence that does not exist in the run folder', () => {
    const bad = { ...ownerExample(), evidence: ['cases/missing.json'] }
    expect(() => writeTaskMetrics(runDir, bad)).toThrow(expect.objectContaining({ errors: ['evidence[0]: does not exist in the run folder'] }))
  })

  it('keeps the previous file in versions/ when the content changes', () => {
    const first = writeTaskMetrics(runDir, ownerExample(), { now: NOW })
    const before = readFileSync(first.path, 'utf8')
    const changed = { ...ownerExample(), reference_verdict: 'IMAGE' }
    const second = writeTaskMetrics(runDir, changed, { now: NOW })
    expect(second.versionPath).toMatch(/metrics\/versions\/wdio-jenkins_AGGrid_Format_TC88963_1-[0-9a-f]{8}\.2026-11-26T04-40-00-123Z\.json$/)
    expect(readFileSync(second.versionPath, 'utf8')).toBe(before)
    expect(JSON.parse(readFileSync(second.path, 'utf8'))).toEqual(changed)
  })

  it('keeps no version for an identical rewrite', () => {
    writeTaskMetrics(runDir, ownerExample(), { now: NOW })
    expect(writeTaskMetrics(runDir, ownerExample(), { now: NOW }).versionPath).toBeNull()
    expect(existsSync(versionsDir())).toBe(false)
  })

  it('never overwrites an earlier version written at the same instant', () => {
    writeTaskMetrics(runDir, ownerExample(), { now: NOW })
    writeTaskMetrics(runDir, { ...ownerExample(), reference_verdict: 'IMAGE' }, { now: NOW })
    writeTaskMetrics(runDir, { ...ownerExample(), reference_verdict: 'SCRIPT' }, { now: NOW })
    expect(readdirSync(versionsDir())).toHaveLength(2)
  })

  it('leaves no temp file behind', () => {
    writeTaskMetrics(runDir, ownerExample(), { now: NOW })
    expect(readdirSync(join(runDir, 'metrics')).filter((f) => f.includes('.tmp'))).toEqual([])
  })
})

describe('taskMetricsWriteErrors', () => {
  it('is [] for a record writeTaskMetrics would write, and writes nothing', () => {
    expect(taskMetricsWriteErrors(runDir, ownerExample())).toEqual([])
    expect(existsSync(join(runDir, 'metrics'))).toBe(false)
  })

  it('returns the errors writeTaskMetrics would throw: validation first, then missing evidence', () => {
    expect(taskMetricsWriteErrors(runDir, { ...ownerExample(), task_id: '' })).toContain('task_id: must be a non-empty string')
    expect(taskMetricsWriteErrors(runDir, { ...ownerExample(), evidence: ['nope.json'] })).toEqual(['evidence[0]: does not exist in the run folder'])
  })
})

describe('writeTaskMetrics never loses a measured value (owner, 2026-11-30)', () => {
  const unavailable = (r) => ({ ...r, model: 'unknown', llm_cost_usd: null, llm_cost_source: 'unavailable',
    attempts: r.attempts.map((a) => ({ ...a, model: 'unknown', llm_cost_usd: null })), ...(r.steps ? { steps: r.steps.map((s) => ({ ...s, llm_cost_usd: null })) } : {}) })

  it('refuses to replace a priced record with an unavailable one, keeping the earlier file', () => {
    const first = writeTaskMetrics(runDir, ownerExample(), { now: NOW })
    const before = readFileSync(first.path, 'utf8')
    expect(() => writeTaskMetrics(runDir, unavailable(ownerExample()), { now: NOW })).toThrow(/would replace a known cost/)
    expect(readFileSync(first.path, 'utf8')).toBe(before)
    expect(taskMetricsWriteErrors(runDir, unavailable(ownerExample()))).toEqual(expect.arrayContaining([expect.stringMatching(/^llm_cost_usd: would replace/)]))
  })

  it('still writes a first record that is unavailable', () => {
    expect(() => writeTaskMetrics(runDir, unavailable(ownerExample()), { now: NOW })).not.toThrow()
  })
})

describe('readTaskMetrics', () => {
  it('returns [] when there is no metrics folder', () => {
    expect(readTaskMetrics(runDir)).toEqual([])
  })

  it('reads each record with its errors, sorted by path, and skips versions/', () => {
    writeTaskMetrics(runDir, ownerExample(), { now: NOW })
    writeTaskMetrics(runDir, { ...ownerExample(), reference_verdict: 'IMAGE' }, { now: NOW })
    writeFileSync(join(runDir, 'metrics', 'a-bad.json'), JSON.stringify({ ...ownerExample(), attempt: 9 }))
    writeFileSync(join(runDir, 'metrics', 'b-broken.json'), '{not json')
    writeFileSync(join(runDir, 'metrics', 'notes.txt'), 'ignored')
    const read = readTaskMetrics(runDir)
    expect(read.map((r) => r.path.split('/').at(-1))).toEqual(['a-bad.json', 'b-broken.json', 'wdio-jenkins_AGGrid_Format_TC88963_1-' + read[2].path.split('-').at(-1)])
    expect(read[0].errors.join()).toMatch(/attempt: must equal/)
    expect(read[1]).toEqual({ path: join(runDir, 'metrics', 'b-broken.json'), record: null, errors: ['(file): not valid JSON'] })
    expect(read[2].record.reference_verdict).toBe('IMAGE')
    expect(read[2].errors).toEqual([])
  })
})
