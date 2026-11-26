// The credential store's I/O edge: the managed block of the main checkout's `.env` and the value-free index.
// Writes are atomic (temp + rename), mode 0600 (a stricter existing mode kept), serialized by `.env.areview-lock`.
import { readFileSync } from 'node:fs'
import { chmod, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { resolveMainRepoRoot } from '../run-trace/paths.mjs'
import { credentialKey, isStorable, mergeEntries, parseBlock, parseLines, withBlock } from './keys.mjs'

export const LOCK_STALE_MS = 30_000
const LOCK_WAIT_MS = 15_000

export const mainRootOf = ({ env = process.env, cwd = process.cwd() } = {}) => resolveMainRepoRoot({ cwd, env })
export const envPathOf = (opts) => join(mainRootOf(opts), '.env')
export const indexPathOf = (opts) => join(mainRootOf(opts), 'output', 'automation-review', 'registry', 'credentials.json')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const readOr = async (path, fallback) => readFile(path, 'utf8').catch((e) => (e.code === 'ENOENT' ? fallback : Promise.reject(e)))

const takeLock = async (lock, now = Date.now()) => {
  try {
    await (await open(lock, 'wx', 0o600)).close()
    return true
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    const age = now - (await stat(lock).catch(() => ({ mtimeMs: now }))).mtimeMs
    if (age > LOCK_STALE_MS) await rm(lock, { force: true })
    return false
  }
}

const acquire = async (lock, deadline) => {
  if (await takeLock(lock)) return
  if (Date.now() > deadline) throw new Error(`credential store lock busy: ${lock}`)
  await sleep(20)
  return acquire(lock, deadline)
}

const withLock = async (envPath, work) => {
  await mkdir(dirname(envPath), { recursive: true })
  const lock = `${envPath}.areview-lock`
  await acquire(lock, Date.now() + LOCK_WAIT_MS)
  try {
    return await work()
  } finally {
    await rm(lock, { force: true })
  }
}

const modeFor = async (path) => {
  const st = await stat(path).catch(() => null)
  return st && (st.mode & 0o077) === 0 ? st.mode & 0o777 : 0o600
}

const writeAtomic = async (path, text, mode) => {
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`
  await mkdir(dirname(path), { recursive: true })
  await writeFile(tmp, text, { mode })
  await chmod(tmp, mode)
  await rename(tmp, path)
}

const usable = (r) => r && isStorable(r.password) && r.host && r.user && !/^\(|unresolved/i.test(`${r.host}${r.user}`)

const readIndex = async (indexPath) => {
  try {
    const parsed = JSON.parse(await readOr(indexPath, '[]'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const upsertIndex = (index, rows) => rows.reduce((acc, row) => {
  const at = acc.findIndex((r) => r.key === row.key)
  return at === -1 ? [...acc, row] : acc.map((r, i) => (i === at ? row : r))
}, index)

const rowOf = (r, key, updatedAt) => ({ key, host: r.host, user: r.user, role: r.role, source: r.source, updatedAt })

/** @returns {Promise<{ changed: {key, action}[] }>} */
export const saveCredentials = async ({ envPath, indexPath, records, now = () => new Date() }) => {
  const byKey = new Map(records.filter(usable).map((r) => [credentialKey(r), r]))
  if (byKey.size === 0) return { changed: [] }
  return withLock(envPath, async () => {
    const text = await readOr(envPath, '')
    const merged = mergeEntries(parseBlock(text).entries, [...byKey].map(([key, r]) => ({ key, value: r.password })))
    if (merged.changed.length > 0) await writeAtomic(envPath, withBlock(text, merged.entries), await modeFor(envPath))
    const index = await readIndex(indexPath)
    const stamp = now().toISOString()
    const fresh = [...byKey].filter(([key]) => merged.changed.some((c) => c.key === key) || !index.some((r) => r.key === key))
    if (fresh.length > 0) await writeAtomic(indexPath, `${JSON.stringify(upsertIndex(index, fresh.map(([key, r]) => rowOf(r, key, stamp))), null, 2)}\n`, 0o600)
    return { changed: merged.changed }
  })
}

/** The password of `key`: the managed block first, then any plain line; null when absent. */
export const readCredential = async ({ envPath, key }) => lookup(await readOr(envPath, ''), key)

const lookup = (text, key) => {
  const inBlock = parseBlock(text).entries.find((e) => e.key === key)
  if (inBlock) return inBlock.value
  const plain = parseLines(text).filter((e) => e.key === key).at(-1)
  return plain ? plain.value : null
}

/** Sync twin of readCredential for the typing scripts (hand-login, hand-setup). */
export const readCredentialSync = ({ envPath, key }) => {
  try {
    return lookup(readFileSync(envPath, 'utf8'), key)
  } catch {
    return null
  }
}

/** Remove `key` from the block and the index. @returns {Promise<{ removed: boolean }>} */
export const forgetCredential = async ({ envPath, indexPath, key }) => withLock(envPath, async () => {
  const text = await readOr(envPath, '')
  const parsed = parseBlock(text)
  const had = parsed.entries.some((e) => e.key === key)
  if (had) await writeAtomic(envPath, withBlock(text, parsed.entries.filter((e) => e.key !== key)), await modeFor(envPath))
  const index = await readIndex(indexPath)
  const kept = index.filter((r) => r.key !== key)
  if (kept.length !== index.length) await writeAtomic(indexPath, `${JSON.stringify(kept, null, 2)}\n`, 0o600)
  return { removed: had || kept.length !== index.length }
})

/** The index rows (no values). */
export const listCredentials = ({ indexPath }) => readIndex(indexPath)
