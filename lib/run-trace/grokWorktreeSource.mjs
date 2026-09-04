// Read-only Grok worktree source_repo lookup.
// Used only for paths under /.grok/worktrees/. Never writes the DB.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { loadNodeSqlite } from '../nodeSqlite.mjs'

const GROK_MARKER = '/.grok/worktrees/'

export function isGrokManagedCheckout(path) {
  return String(path ?? '').replaceAll('\\', '/').includes(GROK_MARKER)
}

export function resolveGrokWorktreesDbPath({ env = process.env, home = homedir() } = {}) {
  const override = String(env?.GROK_WORKTREES_DB || '').trim()
  return override || join(home, '.grok', 'worktrees.db')
}

function defaultOpenDb(dbPath) {
  const { DatabaseSync } = loadNodeSqlite()
  return new DatabaseSync(dbPath, { readOnly: true })
}

export function lookupGrokSourceRepo(path, {
  env = process.env,
  home = homedir(),
  openDb = defaultOpenDb,
} = {}) {
  if (!isGrokManagedCheckout(path)) return undefined
  const dbPath = resolveGrokWorktreesDbPath({ env, home })
  if (!existsSync(dbPath)) return undefined
  let db
  try {
    db = openDb(dbPath)
    const row = db.prepare('SELECT source_repo FROM worktrees WHERE path = ?').get(path)
    const source = row?.source_repo
    return source ? String(source) : undefined
  } catch {
    return undefined
  } finally {
    try { db?.close?.() } catch { /* ignore close of a failed open */ }
  }
}
