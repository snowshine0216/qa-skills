import { readdir as defaultReaddir, unlink as defaultUnlink } from 'node:fs/promises'
import { join } from 'node:path'

export const SOURCE_RECORD_FILENAME = /^[A-Z][A-Z0-9]+-\d+\.json$/

export const issueKeyOf = (bundle) => bundle?.issue?.key ?? null

export const unionIssuesByKey = (openIssues, staleIssues) => {
  const merged = new Map()
  for (const bundle of [...(openIssues ?? []), ...(staleIssues ?? [])]) {
    const key = issueKeyOf(bundle)
    if (key && !merged.has(key)) merged.set(key, bundle)
  }
  return [...merged.values()]
}

const issueKeyFromFilename = (name) => name.slice(0, -'.json'.length)

const departedRecordNames = ({ names, snapshotKeys }) => {
  const keep = new Set(snapshotKeys ?? [])
  return names.filter((name) =>
    SOURCE_RECORD_FILENAME.test(name) && !keep.has(issueKeyFromFilename(name)))
}

const listSourceNames = async ({ sourceDir, readdir }) => {
  try {
    return await readdir(sourceDir)
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

export async function pruneSourceRecords({
  sourceDir,
  snapshotKeys,
  readdir = defaultReaddir,
  unlink = defaultUnlink,
} = {}) {
  const names = await listSourceNames({ sourceDir, readdir })
  const departed = departedRecordNames({ names, snapshotKeys })
  await Promise.all(departed.map((name) => unlink(join(sourceDir, name))))
}
