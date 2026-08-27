import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient, describeSpawn } from '../../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-wdio-author/scripts/run.sh')
const DOCUMENTS_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const LIVE_PRIMARY_OUTPUT = '/Users/xuyin/Documents/Repository/qa-skills/output'

function sandboxEnv(root) {
  return { ...process.env, QA_SKILLS_MAIN_ROOT: root }
}

function combined(result) {
  return `${result.stdout ?? ''}\n${result.stderr ?? ''}`
}

function readJsonl(path) {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function soleRunDir(root, feature) {
  const runsRoot = join(root, 'output', 'qa-wdio-author', feature, 'runs')
  const entries = readdirSync(runsRoot)
  if (entries.length !== 1) {
    throw new Error(`expected one run under ${runsRoot}, found ${entries.length}: ${entries}`)
  }
  return join(runsRoot, entries[0])
}

describe('run.sh usage', () => {
  it('exits 1 when FEATURE is missing', { timeout: 125000 }, () => {
    const result = spawnResilient('bash', [RUN_SH], { encoding: 'utf8', timeout: 60000 })
    expect(result.status, describeSpawn(result)).toBe(1)
    expect(combined(result)).toMatch(/FEATURE is required/)
  })

  it('exits 1 on an unknown flag', { timeout: 125000 }, () => {
    const result = spawnResilient('bash', [RUN_SH, 'BCED-5250', '--nope'], {
      encoding: 'utf8',
      timeout: 60000,
    })
    expect(result.status, describeSpawn(result)).toBe(1)
    expect(combined(result)).toMatch(/unknown flag/)
  })

  it('exits 1 on an unknown --env', { timeout: 125000 }, () => {
    const result = spawnResilient('bash', [RUN_SH, 'BCED-5250', '--env', 'prod'], {
      encoding: 'utf8',
      timeout: 60000,
    })
    expect(result.status, describeSpawn(result)).toBe(1)
    expect(combined(result)).toMatch(/unknown --env/)
  })

  it('exits 1 when --approve-plan is used before the plan halt', { timeout: 125000 }, () => {
    const mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-author-approve-'))
    try {
      const result = spawnResilient('bash', [RUN_SH, 'BCED-5250', '--approve-plan'], {
        env: sandboxEnv(mainRoot),
        encoding: 'utf8',
        timeout: 60000,
      })
      expect(result.status, describeSpawn(result)).toBe(1)
      expect(combined(result)).toMatch(/--approve-plan/)
      expect(existsSync(join(mainRoot, 'output', 'qa-wdio-author'))).toBe(false)
    } finally {
      rmSync(mainRoot, { recursive: true, force: true })
    }
  })
})

describe('run.sh BCED-5250 mint + halt (A2)', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-author-runsh-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  it('exits 5, prints halt tokens, mints under the tmp main root, and leaves inputs cost open', { timeout: 185000 }, () => {
    const result = spawnResilient('bash', [RUN_SH, 'BCED-5250'], {
      env: sandboxEnv(mainRoot),
      encoding: 'utf8',
      timeout: 90000,
    })
    expect(result.status, describeSpawn(result)).toBe(5)
    const output = combined(result)
    expect(output).toContain('HALT_REASON: inputs-unconfirmed')
    expect(output).toContain('NEXT_ACTION:')

    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    expect(runDir.startsWith(join(mainRoot, 'output', 'qa-wdio-author', 'BCED-5250', 'runs'))).toBe(true)
    expect(existsSync(join(runDir, 'run.json'))).toBe(true)
    expect(existsSync(join(runDir, 'halt_inputs.md'))).toBe(true)

    expect(runDir.startsWith(DOCUMENTS_WEB_DOSSIER)).toBe(false)
    expect(runDir.startsWith(LIVE_PRIMARY_OUTPUT)).toBe(false)
    expect(mainRoot.startsWith(DOCUMENTS_WEB_DOSSIER)).toBe(false)
    expect(mainRoot.startsWith(LIVE_PRIMARY_OUTPUT)).toBe(false)

    const events = readJsonl(join(runDir, COST_EVENTS_FILENAME))
    const lifecycle = events.filter((event) => event.kind === 'start' || event.kind === 'end')
    expect(lifecycle.map((event) => `${event.stage}:${event.kind}`)).toEqual([
      'init:start',
      'init:end',
      'inputs:start',
    ])
    expect(lifecycle.some((event) => event.stage === 'bind')).toBe(false)
  })
})
