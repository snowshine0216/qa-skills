// Managed-clone bash twin: load node before delegating to resolveMainRoot.mjs.
//
// Skill entrypoints assign REPO_ROOT= from mainRoot.sh BEFORE load_node_runtime.
// A Grok session that has node only via nvm then dies at `node: command not found`.
// Cursor worktrees are not managed; they stay on the git-common-dir path with no node.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, rmSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { spawnResilient, describeSpawn } from '../../../test-support/spawnResilient.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
import { resolveMainRepoRoot } from '../paths.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const RUN_TRACE_DIR = join(HERE, '..')
const MAIN_ROOT_SH = join(RUN_TRACE_DIR, 'mainRoot.sh')
const RESOLVE_MAIN_ROOT_CLI = join(RUN_TRACE_DIR, 'cli', 'resolveMainRoot.mjs')
const REPO_NVMRC = join(RUN_TRACE_DIR, '..', '..', '.nvmrc')
const BARE_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'
const SPAWN_TIMEOUT_MS = 45000
// 5 git inits (SMALL_BINARY) + spawnResilient (2 attempts × 45000) + 5000 headroom
const ONE_INIT_BUDGET_MS = 120000
// Two initRepo calls plus the skipIf node probe
const TWO_INIT_BUDGET_MS = 145000

const sandboxes = []
afterEach(() => {
  for (const dir of sandboxes.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function emitRepoRootBody(source) {
  const match = source.match(/qa_skills_emit_repo_root\(\) \{([\s\S]*?)\n\}/)
  return match ? match[1] : ''
}

function managedBranch(body) {
  const match = body.match(/if qa_skills_is_managed_checkout[^\n]*\n([\s\S]*?)\n  fi/)
  return match ? match[1] : ''
}

function resolveNvmDir() {
  const dir = process.env.NVM_DIR || join(homedir(), '.nvm')
  return existsSync(join(dir, 'nvm.sh')) ? dir : ''
}

function barePathHasNode() {
  const probe = spawnSync('/bin/bash', ['-c', 'command -v node'], {
    encoding: 'utf8',
    env: { PATH: BARE_PATH },
    timeout: SMALL_BINARY_TIMEOUT_MS,
  })
  return probe.status === 0
}

function tempRoot(prefix) {
  return realpathSync(mkdtempSync(join(tmpdir(), prefix)))
}

function initRepo(dir) {
  mkdirSync(dir, { recursive: true })
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, timeout: SMALL_BINARY_TIMEOUT_MS })
  spawnSync('git', ['config', 'user.name', 'Test'], { cwd: dir, timeout: SMALL_BINARY_TIMEOUT_MS })
  writeFileSync(join(dir, 'VERSION'), 'ok\n')
  spawnSync('git', ['add', '-A'], { cwd: dir, timeout: SMALL_BINARY_TIMEOUT_MS })
  spawnSync('git', ['commit', '-qm', 'init'], { cwd: dir, timeout: SMALL_BINARY_TIMEOUT_MS })
  return realpathSync(dir)
}

function writeWorktreesDb({ dbPath, clone, primary }) {
  const db = new DatabaseSync(dbPath)
  db.exec('CREATE TABLE worktrees (path TEXT UNIQUE NOT NULL, source_repo TEXT NOT NULL);')
  db.prepare('INSERT INTO worktrees (path, source_repo) VALUES (?, ?)').run(clone, primary)
  db.close()
}

function envWithoutNode(overrides = {}) {
  const env = { ...process.env, PATH: BARE_PATH, NODE_RUNTIME_NVMRC: REPO_NVMRC, ...overrides }
  delete env.QA_SKILLS_MAIN_ROOT
  if (!Object.hasOwn(overrides, 'GROK_WORKTREES_DB')) delete env.GROK_WORKTREES_DB
  return env
}

function spawnMainRoot(start, env) {
  return spawnResilient('bash', [
    '-c',
    'set -Eeuo pipefail; source "$1"; qa_skills_main_repo_root "$2"',
    '_',
    MAIN_ROOT_SH,
    start,
  ], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS, env })
}

describe('qa_skills_emit_repo_root managed delegate', () => {
  it('calls load_node_runtime before node resolveMainRoot.mjs in the managed branch', () => {
    const source = readFileSync(MAIN_ROOT_SH, 'utf8')
    const branch = managedBranch(emitRepoRootBody(source))
    expect(branch).not.toBe('')
    const loadAt = branch.search(/\bload_node_runtime\b/)
    const nodeAt = branch.search(/\bnode\b/)
    expect(loadAt).toBeGreaterThanOrEqual(0)
    expect(nodeAt).toBeGreaterThan(loadAt)
    expect(branch).toMatch(/node\s+"\$\{_QA_SKILLS_RESOLVE_MAIN_ROOT_CLI\}"/)
    expect(source).toContain('cli/resolveMainRoot.mjs')
  })

  it('resolves a non-managed checkout with no node on PATH', { timeout: ONE_INIT_BUDGET_MS }, () => {
    const sandbox = tempRoot('run-trace-unmanaged-')
    sandboxes.push(sandbox)
    const main = initRepo(join(sandbox, 'main'))
    const result = spawnMainRoot(main, envWithoutNode({ NVM_DIR: join(sandbox, 'no-nvm') }))
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(result.stdout.trim()).toBe(main)
  })

  it.skipIf(!resolveNvmDir() || barePathHasNode())(
    'loads node via nvm and prints the injected primary for a managed clone',
      { timeout: TWO_INIT_BUDGET_MS },
    () => {
      const sandbox = tempRoot('run-trace-managed-node-')
      sandboxes.push(sandbox)
      const primary = initRepo(join(sandbox, 'primary'))
      const clone = initRepo(join(sandbox, '.grok', 'worktrees', 'repo', 'clone'))
      const dbPath = join(sandbox, 'worktrees.db')
      writeWorktreesDb({ dbPath, clone, primary })
      const result = spawnMainRoot(clone, envWithoutNode({
        NVM_DIR: resolveNvmDir(),
        GROK_WORKTREES_DB: dbPath,
      }))
      expect(result.status, describeSpawn(result)).toBe(0)
      expect(result.stdout.trim()).toBe(primary)
    },
  )
})

describe('resolveMainRoot CLI', () => {
  it('prints resolveMainRepoRoot({ cwd }) on stdout', { timeout: ONE_INIT_BUDGET_MS }, () => {
    const sandbox = tempRoot('run-trace-cli-root-')
    sandboxes.push(sandbox)
    const cwd = initRepo(join(sandbox, 'main'))
    const expected = resolveMainRepoRoot({ cwd, env: {} })
    const result = spawnResilient(process.execPath, [RESOLVE_MAIN_ROOT_CLI, cwd], {
      encoding: 'utf8',
      timeout: SPAWN_TIMEOUT_MS,
    })
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(result.stdout.trim()).toBe(expected)
    expect(expected).toBe(cwd)
  })
})
