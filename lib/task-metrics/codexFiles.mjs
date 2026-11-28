// Finds one native Codex rollout and its descendant agents without fully
// reading unrelated transcripts.
import { closeSync, lstatSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/
const MAX_BYTES = 64 * 1024 * 1024
const META_BYTES = 64 * 1024
const MAX_DEPTH = 3
const NEARBY_MS = 7 * 24 * 60 * 60 * 1000

const parse = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const realFile = (path) => {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  return stat?.isFile() === true && stat.size <= MAX_BYTES
}

const filesBelow = (dir, depth = 0) => {
  const stat = lstatSync(dir, { throwIfNoEntry: false })
  if (!stat?.isDirectory() || depth > MAX_DEPTH) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isSymbolicLink()) return []
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return filesBelow(path, depth + 1)
    return entry.isFile() && entry.name.startsWith('rollout-') && entry.name.endsWith('.jsonl') ? [path] : []
  })
}

const readRecords = (path) => (realFile(path)
  ? readFileSync(path, 'utf8').split('\n').map(parse).filter(Boolean)
  : null)

const parentOf = (meta) => meta?.parent_thread_id
  ?? meta?.source?.subagent?.thread_spawn?.parent_thread_id
  ?? null

const readMeta = (path) => {
  if (!realFile(path)) return null
  const fd = openSync(path, 'r')
  try {
    const buffer = Buffer.alloc(META_BYTES)
    const bytes = readSync(fd, buffer, 0, META_BYTES, 0)
    return parse(buffer.subarray(0, bytes).toString('utf8').split('\n')[0])?.payload ?? null
  } finally {
    closeSync(fd)
  }
}

const locatedOf = (path, full = false) => {
  const records = full ? readRecords(path) : null
  const metaRecord = records?.find((record) => record?.type === 'session_meta') ?? null
  const meta = metaRecord?.payload ?? readMeta(path)
  const id = meta?.id ?? meta?.session_id
  return typeof id === 'string'
    ? { id, path, records, meta, metaAt: metaRecord?.timestamp ?? null, parentId: parentOf(meta) }
    : null
}

const descendantsOf = (main, all) => {
  const found = []
  const parents = new Set([main.id])
  let changed = true
  while (changed) {
    changed = false
    for (const child of all) {
      if (child.id === main.id || found.some((item) => item.id === child.id) || !parents.has(child.parentId)) continue
      found.push(child)
      parents.add(child.id)
      changed = true
    }
  }
  return found
}

export const codexHomeOf = (env = process.env) => env?.CODEX_HOME || join(homedir(), '.codex')

export const locateCodexSession = ({ sessionId, codexHome = codexHomeOf() }) => {
  if (!SAFE_ID.test(sessionId ?? '')) return null
  const files = filesBelow(join(codexHome, 'sessions'))
  const mainPath = files.find((path) => basename(path).endsWith(`-${sessionId}.jsonl`))
  const main = mainPath ? locatedOf(mainPath, true) : null
  if (!main || main.id !== sessionId) return null
  const mainTime = lstatSync(mainPath).mtimeMs
  const nearby = files.filter((path) => path !== mainPath && Math.abs(lstatSync(path).mtimeMs - mainTime) <= NEARBY_MS)
    .map((path) => locatedOf(path)).filter(Boolean)
  const children = descendantsOf(main, nearby).map((child) => locatedOf(child.path, true)).filter(Boolean)
  return { ...main, children }
}
