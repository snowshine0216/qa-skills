import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

const SHA = /^[0-9a-f]{64}$/
const COMMIT = /^[0-9a-f]{40}$/
const knowledgeFamilies = Object.freeze(['wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const forbidden = new Set(['answer', 'answers', 'candidate', 'candidates', 'defect', 'defects', 'golden', 'goldens', 'plan-quality'])
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: trusted knowledge ${message}`) }
const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])])) : value
const canonical = value => Buffer.from(`${JSON.stringify(normalize(value), null, 2)}\n`)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const contained = (root, path) => { const child = relative(resolve(root), resolve(path)); return Boolean(child) && !child.startsWith('..') && !isAbsolute(child) }

const evidenceLedger = outputs => knowledgeFamilies.map(family => {
  if (!SHA.test(outputs?.[family]?.sha256 ?? '')) fail(`requires an attested ${family} digest`)
  return Object.freeze({ family, sha256: outputs[family].sha256 })
})
const validateEntry = entry => {
  if (typeof entry?.path !== 'string' || !entry.path || isAbsolute(entry.path) || !Buffer.isBuffer(entry.bytes) || !new Set(['100644', '100755']).has(entry.mode)) fail('pinned Git tree entry is invalid')
  const segments = entry.path.split('/').filter(Boolean).map(value => value.toLowerCase())
  if (segments[0] !== 'knowledge' || segments.some(segment => forbidden.has(segment))) fail('pinned Git tree contains an answer-set path')
  return entry
}
const validatedEntries = entries => {
  const rows = entries.map(validateEntry).toSorted((left, right) => left.path.localeCompare(right.path))
  if (new Set(rows.map(row => row.path)).size !== rows.length) fail('pinned Git tree has duplicate paths')
  return rows
}
const writeTree = async ({ entries, targetRoot }) => {
  for (const entry of entries) {
    const path = resolve(targetRoot, entry.path.slice('knowledge/'.length))
    if (!contained(targetRoot, path)) fail('pinned Git tree entry escapes the snapshot')
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, entry.bytes, { flag: 'wx' })
  }
}
const directoryDigest = async root => {
  const walk = async path => {
    const info = await lstat(path)
    if (info.isSymbolicLink()) fail('snapshot may not contain symlinks')
    if (info.isFile()) return [path]
    if (!info.isDirectory()) fail('snapshot contains an unsupported entry')
    return (await Promise.all((await readdir(path)).sort().map(name => walk(join(path, name))))).flat()
  }
  const hash = createHash('sha256')
  for (const path of (await walk(root)).toSorted()) hash.update(relative(root, path)).update('\0').update(await readFile(path)).update('\0')
  return hash.digest('hex')
}

export const createTrustedKnowledgeSnapshot = async ({ repositoryRoot, qpoCommit, outputs, targetRoot, readPinnedGitTree }) => {
  if (![repositoryRoot, targetRoot].every(isAbsolute) || !COMMIT.test(qpoCommit ?? '') || typeof readPinnedGitTree !== 'function') fail('requires a pinned Git-tree reader and QPO commit')
  const entries = await readPinnedGitTree({ repositoryRoot, commit: qpoCommit, path: 'knowledge' })
  if (!Array.isArray(entries) || entries.length === 0) fail('pinned Git tree has no knowledge entries')
  const validated = validatedEntries(entries)
  if (await lstat(targetRoot).then(() => true, error => error?.code === 'ENOENT' ? false : Promise.reject(error))) fail('snapshot destination already exists')
  const temporaryRoot = `${targetRoot}.tmp-${randomUUID()}`
  try {
    await mkdir(temporaryRoot)
    await writeTree({ entries: validated, targetRoot: temporaryRoot })
    await rename(temporaryRoot, targetRoot)
  } catch (error) {
    await rm(temporaryRoot, { recursive: true, force: true })
    throw error
  }
  const sourceDigest = await directoryDigest(targetRoot)
  const provenanceId = digest(canonical({ qpo_commit: qpoCommit, repository_knowledge_digest: sourceDigest, knowledge_family_outputs: evidenceLedger(outputs) }))
  return Object.freeze({ sourceRoot: targetRoot, provenanceId, sourceDigest })
}
