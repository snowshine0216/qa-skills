// record-pr (SPEC-unit-details §2.5): a feature PR opened outside the `pr` stage is recorded in its
// run folder (pr.json with source: manual, and task.pr_url) so the scorecard counts it.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { parseRecordPrArgs, prRecord, recordDecision, recordPr } from '../../lib/pr/recordPr.mjs'

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'run.mjs')
const URL_25313 = 'https://github.com/mstr-kiai/web-dossier/pull/25313'
const NOW = () => '2026-11-18T09:00:00.000Z'

describe('parseRecordPrArgs', () => {
  it('reads the feature, --run and --url, and --replace', () => {
    expect(parseRecordPrArgs(['BCIN-152', '--run', '20261021T012244Z-976894ef', '--url', URL_25313])).toEqual({
      ok: true, value: { key: 'BCIN-152', runId: '20261021T012244Z-976894ef', url: URL_25313, replace: false },
    })
    expect(parseRecordPrArgs(['BCIN-152', '--url', URL_25313, '--run', 'r1', '--replace']).value.replace).toBe(true)
  })
  it.each([
    [[], 'FEATURE'],
    [['bcin-152', '--run', 'r1', '--url', URL_25313], 'FEATURE'],
    [['BCIN-152', '--url', URL_25313], '--run'],
    [['BCIN-152', '--run', '../x', '--url', URL_25313], '--run'],
    [['BCIN-152', '--run', 'r1'], '--url'],
    [['BCIN-152', '--run', 'r1', '--url', 'https://example.com/pull/1'], '--url'],
    [['BCIN-152', '--run', 'r1', '--url', 'https://github.com/o/r/issues/3'], '--url'],
    [['BCIN-152', '--run', 'r1', '--url', URL_25313, '--force'], 'unknown'],
  ])('%j is a usage error naming %s', (argv, word) => {
    const parsed = parseRecordPrArgs(argv)
    expect(parsed.ok).toBe(false)
    expect(parsed.error).toContain(word)
  })
})

describe('prRecord and recordDecision', () => {
  it('a manual record names the repository and number', () => {
    expect(prRecord({ url: `${URL_25313}/`, recordedAt: NOW() })).toEqual({
      url: URL_25313, repository: 'mstr-kiai/web-dossier', number: 25313, source: 'manual', recordedAt: NOW(),
    })
  })
  it('no pr.json: write; the same URL: nothing to do; another URL: refuse unless --replace', () => {
    const record = prRecord({ url: URL_25313, recordedAt: NOW() })
    expect(recordDecision(null, record, false)).toBe('write')
    expect(recordDecision({ url: URL_25313 }, record, false)).toBe('unchanged')
    expect(recordDecision({ url: 'https://github.com/mstr-kiai/web-dossier/pull/1' }, record, false)).toBe('conflict')
    expect(recordDecision({ url: 'https://github.com/mstr-kiai/web-dossier/pull/1' }, record, true)).toBe('write')
  })
})

describe('recordPr (temp primary root)', () => {
  let root, runDir
  const env = () => ({ QA_SKILLS_MAIN_ROOT: root })
  const args = (...extra) => ['BCIN-152', '--run', 'r1', '--url', URL_25313, ...extra]
  const json = (name) => JSON.parse(readFileSync(join(runDir, name), 'utf8'))
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'wdio-record-pr-'))
    runDir = join(root, 'output', 'qa-wdio-author', 'BCIN-152', 'runs', 'r1')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ status: 'blocked', pr_url: null, stages: { pr: { status: 'pending' } } }))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('writes pr.json (source manual) and task.pr_url, leaving the stages alone', async () => {
    const result = await recordPr({ argv: args(), env: env(), now: NOW })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(`RECORDED_PR: ${URL_25313}`)
    expect(json('pr.json')).toMatchObject({ url: URL_25313, repository: 'mstr-kiai/web-dossier', number: 25313, source: 'manual' })
    expect(json('task.json')).toEqual({ status: 'blocked', pr_url: URL_25313, stages: { pr: { status: 'pending' } } })
  })
  it('is idempotent for the same URL and refuses another one without --replace', async () => {
    await recordPr({ argv: args(), env: env(), now: NOW })
    expect((await recordPr({ argv: args(), env: env(), now: NOW })).stdout).toContain('ALREADY_RECORDED')
    const other = ['BCIN-152', '--run', 'r1', '--url', 'https://github.com/mstr-kiai/web-dossier/pull/25357']
    const refused = await recordPr({ argv: other, env: env(), now: NOW })
    expect([refused.exitCode, refused.stderr.includes('PR_ALREADY_RECORDED')]).toEqual([2, true])
    expect(json('pr.json').number).toBe(25313)
    expect((await recordPr({ argv: [...other, '--replace'], env: env(), now: NOW })).exitCode).toBe(0)
    expect(json('task.json').pr_url).toBe('https://github.com/mstr-kiai/web-dossier/pull/25357')
  })
  // Security review 2026-11-18: task.json is read again just before the write, so a stage the
  // pipeline wrote meanwhile is kept; a pr.json whose url is not text is replaced like a missing one.
  it('keeps a task.json change made between its read and its write; a malformed pr.json url is not a crash', async () => {
    const now = () => {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ status: 'failed', pr_url: null, stages: { pr: { status: 'pending' }, ci_run: { status: 'failed' } } }))
      return NOW()
    }
    await recordPr({ argv: args(), env: env(), now })
    expect(json('task.json')).toEqual({ status: 'failed', pr_url: URL_25313, stages: { pr: { status: 'pending' }, ci_run: { status: 'failed' } } })
    writeFileSync(join(runDir, 'pr.json'), JSON.stringify({ url: 7 }))
    expect((await recordPr({ argv: args(), env: env(), now: NOW })).exitCode).toBe(0)
  })

  it('an unreadable pr.json, or a task.pr_url naming another PR, is refused without --replace', async () => {
    writeFileSync(join(runDir, 'pr.json'), '{')
    expect((await recordPr({ argv: args(), env: env(), now: NOW })).exitCode).toBe(2)
    rmSync(join(runDir, 'pr.json'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ status: 'blocked', pr_url: 'https://github.com/mstr-kiai/web-dossier/pull/1' }))
    const refused = await recordPr({ argv: args(), env: env(), now: NOW })
    expect([refused.exitCode, refused.stderr.includes('pull/1')]).toEqual([2, true])
    expect((await recordPr({ argv: args('--replace'), env: env(), now: NOW })).exitCode).toBe(0)
  })

  it('a run folder that does not exist (or has no task.json) is refused, and nothing is written', async () => {
    const missing = await recordPr({ argv: ['BCIN-152', '--run', 'nope', '--url', URL_25313], env: env(), now: NOW })
    expect([missing.exitCode, missing.stderr.includes('RUN_NOT_FOUND')]).toEqual([3, true])
    rmSync(join(runDir, 'task.json'))
    expect((await recordPr({ argv: args(), env: env(), now: NOW })).exitCode).toBe(3)
    expect(existsSync(join(runDir, 'pr.json'))).toBe(false)
  })
  it('run.mjs record-pr runs the verb through the real entry point', () => {
    const out = spawnSync(process.execPath, [CLI, 'record-pr', ...args()], { env: { ...process.env, ...env() }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(out.status).toBe(0)
    expect(json('pr.json').url).toBe(URL_25313)
  })
  it('run.mjs record-pr with too few arguments prints the record-pr usage and exits 1', () => {
    const usage = spawnSync(process.execPath, [CLI, 'record-pr', 'BCIN-152'], { env: { ...process.env, ...env() }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect([usage.status, usage.stderr.includes('record-pr <FEATURE>')]).toEqual([1, true])
  })
})
