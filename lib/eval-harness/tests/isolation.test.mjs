import { describe, it, expect, afterEach } from 'vitest'
import { allocIsolatedRunDir, sanitizeEnv, cleanupRunDir } from '../isolation.mjs'
import { mkdtempSync, writeFileSync, readdirSync, mkdirSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const _tmpRoots = []

function tmpRoot() {
  const dir = mkdtempSync(join(tmpdir(), 'iso-'))
  _tmpRoots.push(dir)
  return dir
}

afterEach(() => {
  while (_tmpRoots.length > 0) {
    rmSync(_tmpRoots.pop(), { recursive: true, force: true })
  }
})

describe('allocIsolatedRunDir', () => {
  it('creates a fresh per-case runDir under the root', async () => {
    const root = tmpRoot()
    const a = await allocIsolatedRunDir({ root, adapter: 'skill', runId: 'r1', caseId: 'c1' })
    const b = await allocIsolatedRunDir({ root, adapter: 'skill', runId: 'r1', caseId: 'c2' })
    expect(a).not.toBe(b)
    expect(statSync(a).isDirectory()).toBe(true)
    expect(statSync(b).isDirectory()).toBe(true)
    expect(a).toMatch(/skill/)
    expect(a).toMatch(/c1/)
  })

  it('copies the fixture directory into the runDir when fixtureDir is given', async () => {
    const root = tmpRoot()
    const fx = tmpRoot()
    mkdirSync(join(fx, 'context'), { recursive: true })
    writeFileSync(join(fx, 'task.json'), '{"feature_id":"F"}')
    writeFileSync(join(fx, 'context', 'jira.md'), 'body')

    const runDir = await allocIsolatedRunDir({
      root, adapter: 'skill', runId: 'r', caseId: 'c', fixtureDir: fx,
    })
    const entries = readdirSync(runDir)
    expect(entries.sort()).toEqual(['context', 'task.json'])
    expect(readdirSync(join(runDir, 'context'))).toEqual(['jira.md'])
  })

  it('keeps runDirs separate even when two cases share the same id across runs', async () => {
    const root = tmpRoot()
    const a = await allocIsolatedRunDir({ root, adapter: 'skill', runId: 'A', caseId: 'c' })
    const b = await allocIsolatedRunDir({ root, adapter: 'skill', runId: 'B', caseId: 'c' })
    expect(a).not.toBe(b)
  })

  it('sanitizes path-traversal sequences in caseId, adapter, and runId', async () => {
    const root = tmpRoot()
    const runDir = await allocIsolatedRunDir({
      root,
      adapter: '../escape',
      runId: 'run/../../bad',
      caseId: '../../etc/passwd',
    })
    // The resulting path must stay inside root
    expect(runDir.startsWith(root)).toBe(true)
    expect(runDir).not.toContain('..')
  })

  it('sanitizes null-byte and backslash in path segments', async () => {
    const root = tmpRoot()
    const runDir = await allocIsolatedRunDir({
      root,
      adapter: 'skill\0evil',
      runId: 'r',
      caseId: 'c\\windows',
    })
    expect(runDir.startsWith(root)).toBe(true)
    expect(runDir).not.toContain('\0')
  })
})

describe('sanitizeEnv', () => {
  it('drops variables on the deny list and keeps the rest', () => {
    const src = {
      JIRA_API_TOKEN: 'secret',
      GH_TOKEN: 'secret2',
      ANTHROPIC_API_KEY: 'secret3',
      TEAMS_WEBHOOK_URL: 'https://...',
      FEISHU_WEBHOOK_URL: 'https://...',
      PATH: '/usr/bin',
      FOO: 'bar',
    }
    const result = sanitizeEnv(src)
    expect(result.JIRA_API_TOKEN).toBeUndefined()
    expect(result.GH_TOKEN).toBeUndefined()
    expect(result.ANTHROPIC_API_KEY).toBeUndefined()
    expect(result.TEAMS_WEBHOOK_URL).toBeUndefined()
    expect(result.FEISHU_WEBHOOK_URL).toBeUndefined()
    expect(result.PATH).toBe('/usr/bin')
    expect(result.FOO).toBe('bar')
  })

  it('always forces SPAWN_BRIDGE=stub for hermetic test runs when stubBridge is true', () => {
    const result = sanitizeEnv({ SPAWN_BRIDGE: 'orchestrator' }, { stubBridge: true })
    expect(result.SPAWN_BRIDGE).toBe('stub')
  })

  it('preserves caller-supplied SPAWN_BRIDGE by default', () => {
    const result = sanitizeEnv({ SPAWN_BRIDGE: 'orchestrator' })
    expect(result.SPAWN_BRIDGE).toBe('orchestrator')
  })

  it('returns an empty object for empty input', () => {
    expect(sanitizeEnv({})).toEqual({})
  })
})

describe('cleanupRunDir', () => {
  it('deletes the runDir recursively', async () => {
    const root = tmpRoot()
    const run = await allocIsolatedRunDir({ root, adapter: 'skill', runId: 'r', caseId: 'c' })
    writeFileSync(join(run, 'x'), 'y')
    await cleanupRunDir(run)
    expect(() => statSync(run)).toThrow()
  })

  it('is a no-op if the dir is already gone', async () => {
    await cleanupRunDir(join(tmpRoot(), 'does-not-exist'))
  })
})
