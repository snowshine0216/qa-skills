// F1e spec sources (I/O edge; coordinator decision 1, 2026-11-21):
//   - supplement: a URL-helper page object the earlier run did not save is read from the test repo
//     at the case's commit with the git io's read-only `hasCommit` / `show` (never fetch, checkout or
//     write there). A commit the clone does not have, or no git io: nothing is read (the caller warns).
//   - save: every spec file a re-resolved case used (the earlier run's saved files, checked against
//     their sha256 by readGathered, and the ones read from the test repo) is written into THIS run's
//     evidence/_spec/<sha8>/ when absent, so later stages (hand-setup evaluates the custom-app body
//     from this run's evidence) see the same bytes; each is listed { file, sha256, from }. A file
//     already there with other bytes is never overwritten (a warning).
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MAX_FILE_BYTES, specFile } from '../adapters/wdio-jenkins/specSources.mjs'
import { writeTextAtomic } from '../runstate/runFolder.mjs'
import { missingHelpers } from './reresolve.mjs'

export const FROM_TEST_REPO = 'test-repo'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const isReadable = (text) => typeof text === 'string' && Buffer.byteLength(text) <= MAX_FILE_BYTES

/** The raw with the missing URL-helper modules read from the test repo (`from: 'test-repo'`), else unchanged. */
export const supplementRaw = async (raw, { git, specRoot }) => {
  const sources = raw?.specSources
  if (!sources || sources.error || !git) return raw
  const missing = missingHelpers(sources, specRoot)
  if (missing.length === 0 || !(await git.hasCommit(sources.commit))) return raw
  const read = await Promise.all(missing.map(async (path) => [path, await git.show(sources.commit, path)]))
  const added = read.filter(([, text]) => isReadable(text))
    .map(([path, text]) => [path, { text, file: specFile(sources.commit, path), sha256: sha256(text), from: FROM_TEST_REPO }])
  return added.length === 0 ? raw : { ...raw, specSources: { ...sources, files: { ...sources.files, ...Object.fromEntries(added) } } }
}

/** The spec files of a raw as save entries: { file, text, sha256, from } (from = the earlier runId unless read from the test repo). */
export const sourceEntries = (raw, runId) =>
  Object.values(raw.specSources?.files ?? {}).map((f) => ({ file: f.file, text: f.text, sha256: f.sha256, from: f.from ?? runId }))

const saveOne = async (runDir, entry) => {
  const path = join(runDir, entry.file)
  const there = await readFile(path, 'utf8').catch(() => null)
  if (there === null) await writeTextAtomic(path, entry.text)
  else if (sha256(there) !== entry.sha256) return { warning: `hand: ${entry.file} in this run differs from the copy of ${entry.from}; kept this run's` }
  return { source: { file: entry.file, sha256: entry.sha256, from: entry.from } }
}

/** Writes the entries into this run (first entry per file wins); @returns {{ sources, warnings }}. */
export const saveSources = async (runDir, entries) => {
  const unique = entries.filter((e, i) => typeof e.text === 'string' && entries.findIndex((x) => x.file === e.file) === i)
  const done = await Promise.all(unique.map((e) => saveOne(runDir, e)))
  return { sources: done.filter((d) => d.source).map((d) => d.source), warnings: done.filter((d) => d.warning).map((d) => d.warning) }
}
