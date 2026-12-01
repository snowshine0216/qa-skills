import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'qa-skills-knowledge-check')

const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })

let repo
const put = (rel, body = 'x') => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true })
  writeFileSync(join(repo, rel), body)
}
const run = () =>
  spawnSync('bash', [SCRIPT], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: repo },
  })

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'qa-know-'))
  git(repo, 'init', '-q', '-b', 'main')
  put('.gitignore', 'knowledge/_catalog.json\nknowledge/_index.md\nknowledge/_retrieval.log.jsonl\n')
  put('knowledge/domain/seed.md', 'seed')
  git(repo, 'add', '.')
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'seed')
})
afterEach(() => rmSync(repo, { recursive: true, force: true }))

describe('bin/qa-skills-knowledge-check', () => {
  it('TC-01: silent when knowledge/ is clean', () => {
    const r = run()
    expect(r.stdout).toBe('')
    expect(r.status).toBe(0)
  }, 65000)

  it('TC-02: counts new and modified files under knowledge/', () => {
    put('knowledge/operational/new.md')
    put('knowledge/raw/rca/K-1/1/rca.md')
    put('knowledge/domain/seed.md', 'changed')
    expect(run().stdout.trim()).toBe('KNOWLEDGE_PENDING 3')
  }, 65000)

  it('TC-03: ignores derived (gitignored) files and changes outside knowledge/', () => {
    put('knowledge/_catalog.json', '{}')
    put('knowledge/_index.md')
    put('README.md')
    expect(run().stdout).toBe('')
  }, 65000)

  it('TC-04: silent when the root is not a git repo', () => {
    const r = spawnSync('bash', [SCRIPT], {
      timeout: NODE_TIMEOUT_MS, encoding: 'utf8',
      env: { ...process.env, QA_SKILLS_MAIN_ROOT: tmpdir() },
    })
    expect(r.stdout).toBe('')
    expect(r.status).toBe(0)
  }, 65000)
})
