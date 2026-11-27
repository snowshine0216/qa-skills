// Evidence for one RTT verify (SPEC-unit-details §2.7): the Jira state and each strategy-test run
// folder under output/defect-verify/<KEY>/ (results.md, screenshots, session receipt with its cost).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listVerifyRuns, verifyBundle } from '../../lib/ui/verifyEvidence.mjs'

const source = { kind: 'jira-issue', ref: 'jira:BCED-8036', hash: null, readAt: '2026-11-18T00:00:00Z' }
const verifyRow = {
  id: 'verify:BCED-8036', lane: 'verify', date: '2026-11-18', project: 'BCED', view: null, job: null, model: null, source,
  facts: { label: 'pass', labelName: 'ai-verify-pass', labelAt: '2026-11-18T02:21:49.708-0500', labelDateBasis: 'changelog', reopened: false, eligible: false, featureKeys: [] },
}
const defectRow = {
  id: 'defect:BCED-8036', lane: 'defect', date: '2026-11-16', project: 'BCED', view: null, job: null, model: null, source,
  facts: { key: 'BCED-8036', summary: 'Grid selector targeting a dataset', status: 'Done', resolution: 'Done', resolutiondate: '2026-11-18T02:21:50.811-0500' },
}
// T41: the run's task-metric record gives the session's model; a stored session-usage row is never read.
const record = {
  id: 'task-metric:defect-verify:r1:BCED-8036', lane: 'task-metric', date: '2026-11-18', project: null, view: null, job: null, model: 'claude-opus-5-5',
  source: { kind: 'taskmetrics', ref: 'defect-verify/BCED-8036/r1/metrics/defect_verification_BCED-8036.json', hash: null, readAt: '2026-11-18T03:00:00Z' },
  facts: { skill: 'defect-verify', taskType: 'defect_verification', runId: 'r1', costUsd: 14.47, costSource: 'transcript', elapsedSeconds: 3580, attempts: [] },
}
const session = {
  id: 'session-usage:claude:df5ecbea', lane: 'session-usage', date: '2026-11-18', project: null, view: null, job: null, model: 'claude-sonnet-5', source,
  facts: { runtime: 'claude', sessionId: 'df5ecbea', status: 'reported', costUsd: 14.47, primaryModel: 'claude-sonnet-5', activeMs: 3580870 },
}

describe('listVerifyRuns (temp output folder)', () => {
  let out
  beforeEach(() => {
    out = mkdtempSync(join(tmpdir(), 'harness-verify-ev-'))
    const run = join(out, 'defect-verify', 'BCED-8036', '20261118T0604Z-claude')
    mkdirSync(join(run, 'receipts'), { recursive: true })
    mkdirSync(join(run, 'screenshots'), { recursive: true })
    writeFileSync(join(run, 'results.md'), '# BCED-8036 fix confirmation: Pass\n\n| ID | Case |\n')
    writeFileSync(join(run, 'tc01-network.txt'), 'Authorization: secret')
    writeFileSync(join(run, 'screenshots', '01-TC01.png'), 'png')
    writeFileSync(join(run, 'screenshots', 'notes.md'), 'x')
    writeFileSync(join(run, 'receipts', 'session-claude-df5ecbea.json'), JSON.stringify({ schema: 1, skill: 'rtt-verify', runtime: 'claude', sessionId: 'df5ecbea', startedAt: '2026-11-18T06:04:59.812Z', endedAt: '2026-11-18T07:02:35.243Z' }))
  })
  afterEach(() => rmSync(out, { recursive: true, force: true }))

  it('lists each run with its results file and headline, screenshots and receipts; never the network logs', () => {
    expect(listVerifyRuns({ outputDir: out, key: 'BCED-8036' })).toEqual([{
      run: '20261118T0604Z-claude', ref: 'defect-verify/BCED-8036/20261118T0604Z-claude',
      results: 'defect-verify/BCED-8036/20261118T0604Z-claude/results.md', headline: 'BCED-8036 fix confirmation: Pass',
      shots: ['defect-verify/BCED-8036/20261118T0604Z-claude/screenshots/01-TC01.png'],
      receipts: [{ file: 'defect-verify/BCED-8036/20261118T0604Z-claude/receipts/session-claude-df5ecbea.json', runtime: 'claude', sessionId: 'df5ecbea', startedAt: '2026-11-18T06:04:59.812Z', endedAt: '2026-11-18T07:02:35.243Z' }],
    }])
  })
  it('a run left under the retired output/rtt-verify/<KEY>/ is not listed', () => {
    const old = join(out, 'rtt-verify', 'BCIN-7', '20261117T0900Z-claude')
    mkdirSync(old, { recursive: true })
    writeFileSync(join(old, 'results.md'), '# BCIN-7 fix confirmation: Pass\n')
    expect(listVerifyRuns({ outputDir: out, key: 'BCIN-7' })).toEqual([])
  })
  it('a bad key, a missing folder or a symlinked run lists nothing', () => {
    expect(listVerifyRuns({ outputDir: out, key: '../x' })).toEqual([])
    expect(listVerifyRuns({ outputDir: out, key: 'BCIN-1' })).toEqual([])
    const outside = mkdtempSync(join(tmpdir(), 'harness-verify-out-'))
    mkdirSync(join(out, 'defect-verify', 'BCIN-2'))
    symlinkSync(outside, join(out, 'defect-verify', 'BCIN-2', 'run'))
    expect(listVerifyRuns({ outputDir: out, key: 'BCIN-2' })).toEqual([])
    rmSync(outside, { recursive: true, force: true })
  })
})

describe('verifyBundle', () => {
  const runs = [{ run: 'r1', ref: 'defect-verify/BCED-8036/r1', results: 'defect-verify/BCED-8036/r1/results.md', headline: 'Pass', shots: [], receipts: [{ file: 'f.json', runtime: 'claude', sessionId: 'df5ecbea', startedAt: null, endedAt: null }] }]
  const bundle = verifyBundle(verifyRow, [verifyRow, defectRow, session, record], runs)
  it('header: the defect, its Jira state, the verify label and why', () => {
    expect(bundle).toMatchObject({ id: 'verify:BCED-8036', kind: 'verify' })
    expect(bundle.header).toEqual({
      key: 'BCED-8036', title: 'Grid selector targeting a dataset', status: 'Done', resolution: 'Done', resolved: '2026-11-18',
      label: 'pass', labelName: 'ai-verify-pass', labelDay: '2026-11-18', labelDateBasis: 'changelog', reopened: false, eligible: false,
      features: [], why: 'ai-verify-pass on 2026-11-18: decided by the AI (pass)',
    })
  })
  it('each run keeps its files and shows its session with its record\'s model; the session cost is not recorded', () => {
    expect(bundle.runs[0]).toMatchObject({ run: 'r1', results: 'defect-verify/BCED-8036/r1/results.md', headline: 'Pass' })
    expect(bundle.runs[0].sessions[0]).toMatchObject({ sessionId: 'df5ecbea', costUsd: null, model: 'claude-opus-5-5' })
  })
})
