// hand-resume's output I/O (#1267): the CLI reads the evidence mtimes before any write, writes its
// times into the step logs and the final record, and a re-run keeps them.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readHandOutputs, writeHandRecords } from '../../lib/hand/outputs.mjs'

const SLUG = 'slug1'
const request = { caseId: 'r:wdio-jenkins:J:TC1', slug: SLUG, output: `hand/${SLUG}.json` }
const result = { caseId: request.caseId, verdict: 'PASS', class: null, when: '2026-11-24', jira: null, status: 'checked', agentVerdict: 'PASS', errors: [], violations: [], siblings: [] }
const at = (hhmmss) => new Date(`2026-11-24T${hhmmss}Z`)
const T = {
  1: { startedAt: '2026-11-24T06:30:05Z', endedAt: '2026-11-24T06:34:10Z' },
  2: { startedAt: '2026-11-24T06:34:10Z', endedAt: '2026-11-24T06:41:30Z' },
}

let runDir
const folder = () => join(runDir, 'hand', SLUG)
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const put = (name, content, time) => {
  writeFileSync(join(folder(), name), content)
  utimesSync(join(folder(), name), time, time)
}

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'ar-outputs-'))
  mkdirSync(join(folder(), 'dispatch-1'), { recursive: true })
  put('setup.log.json', '[]', at('06:30:05'))
  put('attempt-1.png', 'png', at('06:34:00'))
  put('attempt-1.json', JSON.stringify({ n: 1, startedAt: 'approximately 06:35', steps: [], outcome: 'expected', note: 'pw Secret-77' }), at('06:34:10'))
  put('attempt-2.png', 'png', at('06:41:00'))
  put('attempt-2.json', JSON.stringify({ n: 2, steps: [], outcome: 'expected' }), at('06:41:30'))
  put('REPRO.md', 'steps', at('06:42:00'))
  put('setup.json', '{}', at('05:00:00'))
  const attempts = [1, 2].map((n) => ({ n, outcome: 'expected', observation: 'ok', screenshot: join(folder(), `attempt-${n}.png`) }))
  writeFileSync(join(runDir, request.output), JSON.stringify({ caseId: request.caseId, verdict: 'PASS', attempts, actionsPerformed: [], notes: '', when: '2026-11-24', jira: null }))
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

const resumeOnce = async () => {
  const reads = await readHandOutputs(runDir, [request])
  await writeHandRecords(runDir, reads.map((read) => ({ read, result })), ['Secret-77'])
  return reads
}

describe('readHandOutputs: attempt times from the evidence mtimes', () => {
  it('derives each attempt\'s times from the files in hand/<slug>/ (not setup.json, not dispatch-1/)', async () => {
    const [read] = await readHandOutputs(runDir, [request])
    expect(read.times).toEqual(T)
  })
})

describe('writeHandRecords: the CLI times in the step logs and the final record', () => {
  it('rewrites each step log with the CLI times and the marker, keeping (scrubbed) agent fields', async () => {
    await resumeOnce()
    expect(readJson(join(folder(), 'attempt-1.json'))).toEqual({ n: 1, steps: [], outcome: 'expected', note: 'pw (secret)', ...T[1], timesFrom: 'evidence-mtime' })
    expect(readJson(join(folder(), 'attempt-2.json'))).toMatchObject({ ...T[2], timesFrom: 'evidence-mtime' })
  })

  it('the final record carries the CLI times', async () => {
    await resumeOnce()
    const record = readJson(join(runDir, request.output))
    expect(record.attempts.map(({ startedAt, endedAt }) => ({ startedAt, endedAt }))).toEqual([T[1], T[2]])
    expect(record.timesFrom).toBe('evidence-mtime')
  })

  it('a crash-safe re-run (step logs rewritten, output kept) keeps the same times', async () => {
    await resumeOnce()
    const [again] = await resumeOnce()
    expect(again.times).toEqual(T)
    expect(readJson(join(runDir, request.output)).attempts[1]).toMatchObject(T[2])
    expect(readJson(join(folder(), 'attempt-2.json'))).toMatchObject(T[2])
  })

  it('a re-run after a crash between two step-log writes keeps the times of both', async () => {
    const [read] = await readHandOutputs(runDir, [request])
    writeFileSync(join(folder(), 'attempt-1.json'), JSON.stringify({ ...read.logs['attempt-1.json'], ...T[1], timesFrom: 'evidence-mtime' }))
    const [again] = await readHandOutputs(runDir, [request])
    expect(again.times).toEqual(T)
  })
})
