import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'

function soleRunDir(root, feature) {
  const runsRoot = join(root, 'output', 'qa-wdio-author', feature, 'runs')
  const entries = readdirSync(runsRoot)
  if (entries.length !== 1) {
    throw new Error(`expected one run under ${runsRoot}, found ${entries.length}: ${entries}`)
  }
  return join(runsRoot, entries[0])
}

function readJsonl(path) {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

describe('minted run identity', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-author-id-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  const envFor = () => ({ ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot })

  it('persists the minted directory id on run, task, and traces', async () => {
    const result = await runSkill({ argv: ['FEAT-A'], env: envFor() })
    expect(result.exitCode).toBe(5)
    const runDir = soleRunDir(mainRoot, 'FEAT-A')
    const mintedId = basename(runDir)
    expect(result.runId).toBe(mintedId)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(run.run_id).toBe(mintedId)
    expect(task.run_id).toBe(mintedId)
    expect(mintedId).not.toBe('FEAT-A')
    const traces = readJsonl(join(runDir, 'trace.jsonl'))
    expect(traces.length).toBeGreaterThan(0)
    expect(traces.every((record) => record.run_id === mintedId)).toBe(true)
  })

  it('mints independent run dirs for two features', async () => {
    await runSkill({ argv: ['FEAT-A'], env: envFor() })
    await runSkill({ argv: ['FEAT-B'], env: envFor() })
    const dirA = soleRunDir(mainRoot, 'FEAT-A')
    const dirB = soleRunDir(mainRoot, 'FEAT-B')
    expect(basename(dirA)).not.toBe(basename(dirB))
    expect(dirA).not.toBe(dirB)
  })

  it('stamps --env-url and --user on a fresh mint', async () => {
    await runSkill({
      argv: [
        'FEAT-A',
        '--env-url', 'https://library.example.com/MicroStrategyLibrary/',
        '--user', 'author=alice',
        '--password-env', 'author=AUTHOR_PASSWORD',
      ],
      env: envFor(),
    })
    const task = JSON.parse(readFileSync(join(soleRunDir(mainRoot, 'FEAT-A'), 'task.json'), 'utf8'))
    expect(task.env_url).toBe('https://library.example.com/MicroStrategyLibrary/')
    expect(task.users).toEqual([{ role: 'author', username: 'alice' }])
    expect(task.role_env).toEqual({ author: 'AUTHOR_PASSWORD' })
    expect(task).not.toHaveProperty('password_env')
    expect(JSON.stringify(task)).not.toMatch(/secret/)
  })

  it('stamps --user on resume when the persisted list is empty', async () => {
    await runSkill({ argv: ['FEAT-A'], env: envFor() })
    await runSkill({
      argv: ['FEAT-A', '--resume', '--user', 'author=alice'],
      env: envFor(),
    })
    const task = JSON.parse(readFileSync(join(soleRunDir(mainRoot, 'FEAT-A'), 'task.json'), 'utf8'))
    expect(task.users).toEqual([{ role: 'author', username: 'alice' }])
  })

  it('refuses a second fresh start without --supersede-run', async () => {
    const first = await runSkill({ argv: ['FEAT-A'], env: envFor() })
    expect(first.exitCode).toBe(5)
    const second = await runSkill({ argv: ['FEAT-A'], env: envFor() })
    expect(second.exitCode).toBe(3)
    expect(readdirSync(join(mainRoot, 'output', 'qa-wdio-author', 'FEAT-A', 'runs'))).toHaveLength(1)
  })

  it('supersedes the named unfinalized run and mints a generic-v2 successor', async () => {
    const first = await runSkill({ argv: ['FEAT-A'], env: envFor() })
    expect(first.exitCode).toBe(5)
    const oldId = first.runId
    const oldDir = first.runDir
    const marker = join(oldDir, 'keep-me.txt')
    writeFileSync(marker, 'untouched', 'utf8')

    const second = await runSkill({
      argv: ['FEAT-A', '--supersede-run', oldId],
      env: envFor(),
    })
    expect(second.exitCode).toBe(5)
    expect(second.runId).not.toBe(oldId)
    const runs = readdirSync(join(mainRoot, 'output', 'qa-wdio-author', 'FEAT-A', 'runs'))
    expect(runs).toHaveLength(2)

    const oldRun = JSON.parse(readFileSync(join(oldDir, 'run.json'), 'utf8'))
    expect(oldRun.finalized_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(oldRun.superseded.successor_run_id).toBe(second.runId)
    expect(oldRun.superseded.reason).toBe('supersede-run')
    expect(readFileSync(marker, 'utf8')).toBe('untouched')

    const newRun = JSON.parse(readFileSync(join(second.runDir, 'run.json'), 'utf8'))
    expect(newRun.workflow.profile).toBe('generic-v2')
    expect(newRun.provenance.superseded_run_id).toBe(oldId)
    expect(newRun.provenance.reason).toBe('supersede-run')
  })
})
