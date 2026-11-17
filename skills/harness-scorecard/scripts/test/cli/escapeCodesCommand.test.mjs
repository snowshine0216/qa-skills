// `escape-codes` end to end in a child process: writes a manifest, prints SPAWN_MANIFEST, spawns nothing.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { openStore } from '../../lib/ledger/store.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const run = (root) => spawnSync(process.execPath, ['skills/harness-scorecard/scripts/run.mjs', 'escape-codes'], {
  cwd: REPO_ROOT, env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})
const manifestLine = (stdout) => stdout.split('\n').find((l) => l.startsWith('SPAWN_MANIFEST: '))

const escape = (key, facts) => ({
  id: `defect:${key}`, lane: 'defect', date: '2026-11-05', project: 'BCIN', view: null, job: null, model: null,
  facts: { labels: [], escapeFeature: 'BCIN-100', escapeCustomer: false, ...facts },
  source: { kind: 'jira-search', ref: `jira:${key}`, hash: 'sha256:x', readAt: '2026-11-17T00:00:00Z' },
})

describe('run.mjs escape-codes', () => {
  let root, dir
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'hs-escape-codes-')))
    dir = join(root, 'output', 'harness-scorecard')
    mkdirSync(dir, { recursive: true })
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('with no ledger it still writes a manifest (0 escapes) and exits 0', () => {
    const result = run(root)
    expect(result.status).toBe(0)
    const body = JSON.parse(result.stdout.split('\n')[0])
    expect(body).toMatchObject({ apiVersion: 'harness-scorecard/v1', exitCode: 0, escapes: 0, target: 10 })
    expect(existsSync(manifestLine(result.stdout).slice('SPAWN_MANIFEST: '.length))).toBe(true)
  }, 2 * NODE_TIMEOUT_MS)

  it('lists the confirmed escapes (corrections applied) in the manifest under escape-codes/<date>/', () => {
    const store = openStore(join(dir, 'ledger.sqlite'))
    store.appendRows([escape('BCIN-1', { escapeState: 'candidate' }), escape('BCIN-2', { escapeState: 'confirmed', missedAt: 'plan' })], '2026-11-17T00:00:00Z')
    store.close()
    const c = { id: 'c-1', rowId: 'defect:BCIN-1', field: 'facts.escapeState', from: null, to: 'confirmed', reason: 'dialog never tested', actor: 'owner', at: '2026-11-17T01:00:00.000Z' }
    writeFileSync(join(dir, 'corrections.jsonl'), `${JSON.stringify(c)}\n`)

    const result = run(root)
    expect(result.status).toBe(0)
    const path = manifestLine(result.stdout).slice('SPAWN_MANIFEST: '.length)
    expect(path).toMatch(new RegExp(`^${join(dir, 'escape-codes')}/\\d{4}-\\d{2}-\\d{2}/manifest\\.json$`))
    const body = JSON.parse(result.stdout.split('\n')[0])
    expect(body).toMatchObject({ escapes: 2, target: 10, spawnManifest: path, proposal: join(dirname(path), 'proposal.md') })
    expect(body.guidance).toMatch(/about 10/)
    const { task } = JSON.parse(readFileSync(path, 'utf8')).requests[0].dispatch.args
    expect(task).toContain('"key": "BCIN-1"')
    expect(task).toContain('dialog never tested')
    expect(task).toContain('"key": "BCIN-2"')
    expect(existsSync(join(dirname(path), 'proposal.md'))).toBe(false) // nothing stood in for the agent
  }, 2 * NODE_TIMEOUT_MS)
})
