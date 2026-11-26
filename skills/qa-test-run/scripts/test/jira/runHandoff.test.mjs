import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { runFolders, runStart, runUpload } from '../../lib/jira/runHandoff.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = join(HERE, '..', 'live', 'fixtures', 'approved-plan')
const GOLDEN_RUN = join(HERE, '..', '..', '..', '..', '..', 'lib', 'qa-plans', 'tests', 'fixtures', 'run-golden')
const OWNER = { customfield_10520: { accountId: 'acc-1', displayName: 'Ana QA' } }

// <main>/output/qa-test-plan/DEMO-1086/ + <main>/output/qa-test-run/DEMO-1086/runs/20261126-1100/
const layout = ({ status = 'approved', results = true, state = 'finished' } = {}) => {
  const out = join(mkdtempSync(join(tmpdir(), 'run-')), 'output')
  const planDir = join(out, 'qa-test-plan', 'DEMO-1086')
  cpSync(FIXTURE, planDir, { recursive: true })
  if (status !== 'approved') {
    const plan = join(planDir, 'test-plan.md')
    writeFileSync(plan, readFileSync(plan, 'utf8').replace('Status: approved', `Status: ${status}`))
  }
  const runDir = join(out, 'qa-test-run', 'DEMO-1086', 'runs', '20261126-1100')
  cpSync(GOLDEN_RUN, runDir, { recursive: true })
  const results_ = join(runDir, 'test-results.md')
  if (!results) rmSync(results_)
  else if (state !== 'finished') writeFileSync(results_, readFileSync(results_, 'utf8').replace('**finished**', `**${state}**`))
  mkdirSync(join(runDir, 'audit'), { recursive: true })
  writeFileSync(join(runDir, 'audit', 'TC-01.md'), 'log')
  return { runDir, planDir }
}

const fakeJira = (status = 'Ready For Validation', { move = { ok: true }, comment = { ok: true, id: 'c3' } } = {}) => {
  const calls = []
  return {
    calls,
    view: async (key) => (calls.push(['view', key]), { ok: true, issue: { key, fields: { ...OWNER, status: { name: status } } } }),
    move: async (key, to) => (calls.push(['move', key, to]), move),
    comment: async (key, doc) => (calls.push(['comment', key, doc]), comment),
    attach: async (key, file) => (calls.push(['attach', key, file]), { ok: true }),
  }
}

describe('runFolders', () => {
  it('derives the feature folder, plan folder and run id from the canonical run path', () => {
    const { runDir, planDir } = layout()
    expect(runFolders(runDir)).toEqual({ folder: 'DEMO-1086', runId: '20261126-1100', planDir, packageDir: join(dirname(dirname(runDir)), 'jira') })
  })
  it('is null for a path outside qa-test-run/<folder>/runs/<id>', () => {
    expect(runFolders('/tmp/x/y')).toBeNull()
  })
})

describe('runStart', () => {
  it('moves the issue to Validation In Progress and mentions the QA owner', async () => {
    const jira = fakeJira()
    const out = await runStart({ runDir: layout().runDir, jira })
    expect(out).toMatchObject({ code: 0, result: { status: 'moved', key: 'DEMO-1086', from: 'Ready For Validation', to: 'Validation In Progress', owner: 'Ana QA', commentId: 'c3' } })
    expect(jira.calls.map((c) => c[0])).toEqual(['view', 'move', 'comment'])
    expect(JSON.stringify(jira.calls[2][2])).toContain('"id":"acc-1"')
    expect(adfToText(jira.calls[2][2])).toContain('20261126-1100')
  })
  it('a second start on the same run does nothing once it has commented', async () => {
    const { runDir } = layout()
    await runStart({ runDir, jira: fakeJira() })
    const jira = fakeJira('Validation In Progress')
    expect((await runStart({ runDir, jira })).result.status).toBe('unchanged')
    expect(jira.calls.map((c) => c[0])).toEqual(['view'])
  })
  it('a comment that failed after the move is retried on the next start, without moving again', async () => {
    const { runDir } = layout()
    const first = await runStart({ runDir, jira: fakeJira('Ready For Validation', { comment: { ok: false, reason: 'down' } }) })
    expect(first).toMatchObject({ code: 1, result: { status: 'failed', step: 'comment' } })
    const jira = fakeJira('Validation In Progress')
    const retry = await runStart({ runDir, jira })
    expect(retry).toMatchObject({ code: 0, result: { status: 'moved', from: 'Ready For Validation', commentId: 'c3' } })
    expect(jira.calls.map((c) => c[0])).toEqual(['view', 'comment'])
  })
  it('a plan folder that does not exist is refused (exit 2), not a Jira failure', async () => {
    const { runDir, planDir } = layout()
    rmSync(planDir, { recursive: true })
    expect((await runStart({ runDir, jira: fakeJira() })).code).toBe(2)
  })
  it('an issue already in Validation In Progress is left alone (a resumed run)', async () => {
    const jira = fakeJira('validation in progress')
    const out = await runStart({ runDir: layout().runDir, jira })
    expect(out).toMatchObject({ code: 0, result: { status: 'unchanged' } })
    expect(jira.calls.map((c) => c[0])).toEqual(['view'])
  })
  it.each(['Done', 'VALIDATED', 'Rejected'])('a %s issue is never reopened', async (status) => {
    const jira = fakeJira(status)
    const out = await runStart({ runDir: layout().runDir, jira })
    expect(out).toMatchObject({ code: 0, result: { status: 'skipped', from: status } })
    expect(jira.calls.map((c) => c[0])).toEqual(['view'])
  })
  it('a refused transition is exit 1 and posts no comment', async () => {
    const jira = fakeJira('In Progress', { move: { ok: false, reason: 'transition not found' } })
    const out = await runStart({ runDir: layout().runDir, jira })
    expect(out).toMatchObject({ code: 1, result: { status: 'failed', step: 'move', reason: 'transition not found' } })
    expect(jira.calls.map((c) => c[0])).toEqual(['view', 'move'])
  })
  it('refuses (exit 2) a run whose plan is not approved', async () => {
    const jira = fakeJira()
    const out = await runStart({ runDir: layout({ status: 'detailed' }).runDir, jira })
    expect(out.code).toBe(2)
    expect(jira.calls).toEqual([])
  })
  it('dry run only reads', async () => {
    const jira = fakeJira()
    const out = await runStart({ runDir: layout().runDir, jira, dryRun: true })
    expect(out.result).toMatchObject({ status: 'dry-run', action: 'move', from: 'Ready For Validation', to: 'Validation In Progress' })
    expect(jira.calls.map((c) => c[0])).toEqual(['view'])
  })
})

describe('runUpload', () => {
  it('attaches the run folder as one zip beside runs/, with no comment', async () => {
    const { runDir } = layout()
    const jira = fakeJira()
    const out = await runUpload({ runDir, jira })
    const zip = join(dirname(dirname(runDir)), 'jira', 'DEMO-1086-qa-run-20261126-1100.zip')
    expect(out).toMatchObject({ code: 0, result: { status: 'uploaded', key: 'DEMO-1086' } })
    expect(jira.calls).toEqual([['attach', 'DEMO-1086', zip]])
  })
  it('leaves out captures, dotfiles and session receipts', async () => {
    const { runDir } = layout()
    mkdirSync(join(runDir, 'capture'))
    writeFileSync(join(runDir, 'capture', 'requests.jsonl'), '{"x-mstr-authtoken":"5kd8s0aa1b2c"}\n')
    mkdirSync(join(runDir, '.playwright-cli'))
    writeFileSync(join(runDir, '.playwright-cli', 'a.log'), 'x')
    mkdirSync(join(runDir, 'receipts'))
    writeFileSync(join(runDir, 'receipts', 's.json'), '{}')
    const jira = fakeJira()
    const out = await runUpload({ runDir, jira, dryRun: true })
    const expected = readdirSync(GOLDEN_RUN, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length + 1
    expect(out.result).toMatchObject({ status: 'dry-run', files: expected })
  })
  it('refuses a run holding a secret outside the excluded folders', async () => {
    const { runDir } = layout()
    writeFileSync(join(runDir, 'audit', 'net.log'), 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz')
    const out = await runUpload({ runDir, jira: fakeJira() })
    expect(out).toMatchObject({ code: 2, result: { status: 'refused', secrets: [{ file: 'audit/net.log' }] } })
  })
  it('refuses a run that is not finished', async () => {
    const out = await runUpload({ runDir: layout({ state: 'paused: outage' }).runDir, jira: fakeJira() })
    expect(out).toMatchObject({ code: 2, result: { status: 'refused' } })
    expect(out.result.reason).toMatch(/paused/)
  })
  it('refuses a run without test-results.md', async () => {
    const out = await runUpload({ runDir: layout({ results: false }).runDir, jira: fakeJira() })
    expect(out).toMatchObject({ code: 2, result: { status: 'refused' } })
  })
})
