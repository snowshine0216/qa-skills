import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

function unsafe(code, label) {
  throw new Error(`${code}: ${label}`)
}

function relativeSegments(rel, label) {
  if (typeof rel !== 'string' || !rel || isAbsolute(rel) || rel.includes('\\')) {
    unsafe('EVIDENCE_PATH_UNSAFE', label)
  }
  const segments = rel.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    unsafe('EVIDENCE_PATH_UNSAFE', label)
  }
  return segments
}

async function checkedEntry(path, kind, code, label) {
  const entry = await lstat(path).catch((error) => {
    throw new Error(`${code}: ${label} (${error.message})`)
  })
  const matches = kind === 'directory' ? entry.isDirectory() : entry.isFile()
  if (!matches || entry.isSymbolicLink()) unsafe(code, label)
  return { path, dev: entry.dev, ino: entry.ino, kind }
}

async function stable(entry, code, label) {
  const current = await checkedEntry(entry.path, entry.kind, code, label)
  if (current.dev !== entry.dev || current.ino !== entry.ino) unsafe(code, `${label} changed during read`)
}

export async function readRootRelative(root, rel, label = rel) {
  const absoluteRoot = resolve(root)
  const segments = relativeSegments(rel, label)
  const chain = [await checkedEntry(absoluteRoot, 'directory', 'EVIDENCE_ROOT_UNSAFE', label)]
  let current = absoluteRoot
  for (const segment of segments.slice(0, -1)) {
    current = join(current, segment)
    chain.push(await checkedEntry(current, 'directory', 'EVIDENCE_ANCESTOR_UNSAFE', label))
  }
  const finalPath = join(current, segments.at(-1))
  const finalEntry = await checkedEntry(finalPath, 'file', 'EVIDENCE_FINAL_UNSAFE', label)
  let handle
  try { handle = await open(finalPath, constants.O_RDONLY | constants.O_NOFOLLOW) }
  catch (error) { throw new Error(`EVIDENCE_FINAL_UNSAFE: ${label} (${error.message})`) }
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.dev !== finalEntry.dev || opened.ino !== finalEntry.ino) {
      unsafe('EVIDENCE_FINAL_UNSAFE', `${label} changed before read`)
    }
    const bytes = await handle.readFile()
    for (const entry of chain) await stable(entry, entry === chain[0] ? 'EVIDENCE_ROOT_UNSAFE' : 'EVIDENCE_ANCESTOR_UNSAFE', label)
    await stable(finalEntry, 'EVIDENCE_FINAL_UNSAFE', label)
    return bytes
  } finally { await handle.close() }
}

export async function readJsonRootRelative(root, rel, label = rel) {
  const bytes = await readRootRelative(root, rel, label)
  try { return { bytes, value: JSON.parse(bytes.toString('utf8')) } } catch (error) {
    throw new Error(`${label} is malformed JSON: ${error.message}`)
  }
}
