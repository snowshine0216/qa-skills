import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { snapshotGlossary, validateGlossary } from '../../../skills/strategy-knowledge/scripts/lib/corpus/glossary.mjs'

const TOKEN = /^[A-Za-z][A-Za-z0-9]*$/
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const atomicJson = async (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`)
  await rename(temporary, path)
}
const currentPath = root => join(root, 'current.json')
const stalePath = root => join(root, 'stale-candidates.json')
const mutationLock = new Map()
const serialize = (root, operation) => {
  const prior = mutationLock.get(root) ?? Promise.resolve()
  const next = prior.then(operation, operation)
  const tracked = next.then(
    () => { if (mutationLock.get(root) === tracked) mutationLock.delete(root) },
    () => { if (mutationLock.get(root) === tracked) mutationLock.delete(root) },
  )
  mutationLock.set(root, tracked)
  return next
}
const assertInput = input => {
  if (!['insert', 'update', 'archive'].includes(input.action)) throw new Error('Glossary action must be insert, update, or archive')
  if (!input.reviewer?.trim()) throw new Error('Glossary reviewer is required')
  if (!input.reason?.trim()) throw new Error('Glossary reason is required')
  if (!TOKEN.test(input.abbreviation ?? '')) throw new Error('Glossary abbreviation is invalid')
  if (input.action !== 'archive' && !input.expansion?.trim()) throw new Error('Glossary expansion is required')
}
const findIndex = (entries, abbreviation) => entries.findIndex(entry => entry.abbreviation.toLowerCase() === abbreviation.toLowerCase())
const transformedEntries = (current, input) => {
  const index = findIndex(current.entries, input.abbreviation)
  if (input.action === 'insert' && index !== -1) throw new Error(`Duplicate glossary abbreviation: ${input.abbreviation}`)
  if (input.action !== 'insert' && index === -1) throw new Error(`Unknown glossary abbreviation: ${input.abbreviation}`)
  if (input.action === 'insert') return [...current.entries, {
    entry_id: `company:${input.abbreviation.toLowerCase()}`, abbreviation: input.abbreviation.toUpperCase(),
    expansion: input.expansion.trim(), version: 1, status: 'active',
  }]
  return current.entries.map((entry, entryIndex) => entryIndex === index ? {
    ...entry, expansion: input.action === 'update' ? input.expansion.trim() : entry.expansion,
    version: entry.version + 1, status: input.action === 'archive' ? 'archived' : 'active',
  } : entry)
}
const projectionFor = (current, input, candidateMatches) => {
  assertInput(input)
  if (input.expected_digest !== current.digest) throw new Error('Glossary snapshot digest is stale')
  const snapshot = snapshotGlossary({ schema_version: 1, entries: transformedEntries(current, input) })
  return {
    ...snapshot, application_state: 'pending-apply', reviewed_by: input.reviewer.trim(), reason: input.reason.trim(),
    impacted_candidates: [...new Set(candidateMatches[input.abbreviation.toUpperCase()] ?? [])].sort(),
  }
}

export async function createGlossaryStore({ root, seedPath, journal, candidateMatches = {} }) {
  await mkdir(join(root, 'snapshots'), { recursive: true })
  try { await readJson(currentPath(root)) } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const snapshot = snapshotGlossary(validateGlossary(await readJson(seedPath)))
    const initial = { ...snapshot, application_state: 'committed', impacted_candidates: [] }
    await atomicJson(currentPath(root), initial)
    await atomicJson(join(root, 'snapshots', `${snapshot.digest.slice(7)}.json`), initial)
  }
  const read = () => readJson(currentPath(root))
  const staleCandidates = async () => {
    try { return (await readJson(stalePath(root))).candidates ?? [] }
    catch (error) { if (error.code === 'ENOENT') return []; throw error }
  }
  const preview = async input => projectionFor(await read(), input, candidateMatches)
  const mutate = input => serialize(root, async () => {
    const next = await preview(input)
    const stale = [...new Set([...(await staleCandidates()), ...next.impacted_candidates])].sort()
    await atomicJson(join(root, 'snapshots', `${next.digest.slice(7)}.json`), next)
    await atomicJson(currentPath(root), next)
    await atomicJson(stalePath(root), {
      schema_version: 1, glossary_digest: next.digest, candidates: stale,
    })
    const eventType = { insert: 'glossary.inserted', update: 'glossary.updated', archive: 'glossary.archived' }[input.action]
    await journal?.append({
      type: eventType,
      actor: input.reviewer.trim(), summary: `${input.action} ${input.abbreviation}: ${input.reason.trim()}`,
      artifact_id: `glossary:${input.abbreviation.toUpperCase()}`, artifact_digest: next.digest,
      application_state: 'pending-apply',
    })
    return next
  })
  return { read, preview, mutate, staleCandidates, root }
}
