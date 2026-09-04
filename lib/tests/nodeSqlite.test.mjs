import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { describeSpawn, spawnResilient } from '../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../test-support/childTimeouts.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const LIB = join(HERE, '..')
const GROK_SOURCE = join(LIB, 'run-trace', 'grokWorktreeSource.mjs')
const PATHS = join(LIB, 'run-trace', 'paths.mjs')
const PROCESS_MUTEX = join(LIB, 'processMutex.mjs')
const NODE_SQLITE = join(LIB, 'nodeSqlite.mjs')
const SQLITE_EXPERIMENTAL = 'SQLite is an experimental feature'
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

const sandboxes = []
afterEach(() => {
  for (const dir of sandboxes.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempRoot() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'node-sqlite-')))
  sandboxes.push(dir)
  return dir
}

function writeFixture(dbPath, rows) {
  const db = new DatabaseSync(dbPath)
  db.exec('CREATE TABLE worktrees (path TEXT UNIQUE NOT NULL, source_repo TEXT NOT NULL)')
  const insert = db.prepare('INSERT INTO worktrees (path, source_repo) VALUES (?, ?)')
  for (const [path, source] of rows) insert.run(path, source)
  db.close()
}

function runNodeEval(script) {
  return spawnResilient(
    process.execPath,
    ['--input-type=module', '-e', script],
    { encoding: 'utf8', timeout: NODE_TIMEOUT_MS },
  )
}

function expectNoSqliteWarning(result) {
  expect(result.status, describeSpawn(result)).toBe(0)
  expect(result.stderr).not.toContain(SQLITE_EXPERIMENTAL)
}

describe('node sqlite load hygiene', () => {
  it('does not statically import node:sqlite from grokWorktreeSource', () => {
    const source = readFileSync(GROK_SOURCE, 'utf8')
    expect(source).not.toMatch(/from ['"]node:sqlite['"]/)
  })

  it('does not warn when looking up a non-Grok path', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const url = pathToFileURL(GROK_SOURCE).href
    const result = runNodeEval(
      `import { lookupGrokSourceRepo } from ${JSON.stringify(url)}; lookupGrokSourceRepo('/tmp/not-grok');`,
    )
    expectNoSqliteWarning(result)
  })

  it('does not warn when importing paths.mjs', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const url = pathToFileURL(PATHS).href
    const result = runNodeEval(`import ${JSON.stringify(url)};`)
    expectNoSqliteWarning(result)
  })

  it('does not warn when looking up a Grok worktree against a fixture db', {
    timeout: TWO_SPAWN_BUDGET_MS,
  }, () => {
    const sandbox = tempRoot()
    const clone = join(sandbox, '.grok', 'worktrees', 'repo', 'clone')
    const primary = join(sandbox, 'primary')
    const dbPath = join(sandbox, 'worktrees.db')
    const home = join(sandbox, 'missing-home')
    writeFixture(dbPath, [[clone, primary]])

    const url = pathToFileURL(GROK_SOURCE).href
    const result = runNodeEval(`
      import { lookupGrokSourceRepo } from ${JSON.stringify(url)};
      const source = lookupGrokSourceRepo(${JSON.stringify(clone)}, {
        env: { GROK_WORKTREES_DB: ${JSON.stringify(dbPath)} },
        home: ${JSON.stringify(home)},
      });
      process.stdout.write(source ?? '');
    `)
    expectNoSqliteWarning(result)
    expect(result.stdout).toBe(primary)
  })

  it('does not warn when acquiring a process mutex', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const root = join(tempRoot(), 'mutex')
    const url = pathToFileURL(PROCESS_MUTEX).href
    const result = runNodeEval(`
      import { createProcessMutex } from ${JSON.stringify(url)};
      await createProcessMutex(${JSON.stringify(root)}, 'node-sqlite-silence').run(async () => 1);
    `)
    expectNoSqliteWarning(result)
  })

  it('does not swallow a non-sqlite ExperimentalWarning', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const url = pathToFileURL(NODE_SQLITE).href
    const result = runNodeEval(`
      import { loadNodeSqlite } from ${JSON.stringify(url)};
      loadNodeSqlite();
      process.emitWarning('Widgets are an experimental feature', 'ExperimentalWarning');
    `)
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(result.stderr).toContain('Widgets are an experimental feature')
    expect(result.stderr).not.toContain(SQLITE_EXPERIMENTAL)
  })
})
