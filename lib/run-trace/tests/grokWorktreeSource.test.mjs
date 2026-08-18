import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { lookupGrokSourceRepo, resolveGrokWorktreesDbPath } from '../grokWorktreeSource.mjs'

function tempRoot() {
  return realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-grok-db-')))
}

function writeFixture(dbPath, rows) {
  const db = new DatabaseSync(dbPath)
  db.exec('CREATE TABLE worktrees (path TEXT UNIQUE NOT NULL, source_repo TEXT NOT NULL)')
  const insert = db.prepare('INSERT INTO worktrees (path, source_repo) VALUES (?, ?)')
  for (const [path, source] of rows) insert.run(path, source)
  db.close()
}

describe('grokWorktreeSource', () => {
  const sandboxes = []
  afterEach(() => {
    for (const dir of sandboxes.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it('resolves GROK_WORKTREES_DB before the home default', () => {
    const sandbox = tempRoot()
    sandboxes.push(sandbox)
    const dbPath = join(sandbox, 'worktrees.db')
    expect(resolveGrokWorktreesDbPath({
      env: { GROK_WORKTREES_DB: dbPath },
      home: join(sandbox, 'home'),
    })).toBe(dbPath)
  })

  it('reads source_repo from a fixture db and never needs the live home db', () => {
    const sandbox = tempRoot()
    sandboxes.push(sandbox)
    const clone = join(sandbox, '.grok', 'worktrees', 'repo', 'clone')
    const primary = join(sandbox, 'primary')
    const dbPath = join(sandbox, 'worktrees.db')
    writeFixture(dbPath, [[clone, primary]])

    expect(lookupGrokSourceRepo(clone, {
      env: { GROK_WORKTREES_DB: dbPath },
      home: join(sandbox, 'missing-home'),
    })).toBe(primary)
  })

  it('returns undefined for a missing row or a non-Grok path', () => {
    const sandbox = tempRoot()
    sandboxes.push(sandbox)
    const dbPath = join(sandbox, 'worktrees.db')
    writeFixture(dbPath, [['/tmp/.grok/worktrees/other/clone', '/tmp/primary']])
    const options = { env: { GROK_WORKTREES_DB: dbPath }, home: join(sandbox, 'missing-home') }

    expect(lookupGrokSourceRepo(join(sandbox, '.grok', 'worktrees', 'repo', 'clone'), options)).toBeUndefined()
    expect(lookupGrokSourceRepo(join(sandbox, 'primary'), options)).toBeUndefined()
  })
})
