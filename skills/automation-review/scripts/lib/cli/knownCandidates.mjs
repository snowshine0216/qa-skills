// `known list`: for each proposed entry, the matching cases (caseId + signature) in the
// latest run of each profile, so the owner can pick one for `known activate --from-case`.
// The latest run of a profile is its newest run folder that has a cases/ directory.
// Case files are looked up by slug(caseId), never scanned or parsed beyond the match.
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { PROFILE_PATTERN } from '../../../../../lib/qa-review/ids.mjs'
import { listNames } from '../runstate/runFolder.mjs'

const RUN_FOLDER = /^(\d{4}-\d{2}-\d{2})(?:-(\d+))?$/

/** Run folder names, newest first (date, then -n suffix); other names dropped. Pure. */
export const runFoldersNewestFirst = (names) =>
  names
    .map((name) => ({ name, m: RUN_FOLDER.exec(name) }))
    .filter((x) => x.m)
    .toSorted((a, b) => (a.m[1] === b.m[1] ? Number(b.m[2] ?? 1) - Number(a.m[2] ?? 1) : a.m[1] < b.m[1] ? 1 : -1))
    .map((x) => x.name)

/** The caseKeys an entry names (job + tcIds under the wdio-jenkins adapter, the only V1 adapter). Pure. */
export const entryCaseKeys = (match) => match.caseKeys ?? match.tcIds.map((tc) => `wdio-jenkins:${match.job}:${tc}`)

const isDir = (path) => stat(path).then((s) => s.isDirectory(), () => false)

const latestWithCases = async (profileDir) => {
  for (const name of runFoldersNewestFirst(await listNames(profileDir))) {
    if (await isDir(join(profileDir, name, 'cases'))) return name
  }
  return null
}

/** `{ profile, folder, casesDir, runId }` of each profile's latest run, by profile name. */
export const latestRuns = async (dataRoot) => {
  const base = join(dataRoot, 'output', 'automation-review')
  const profiles = (await listNames(base)).filter((n) => n !== 'registry' && PROFILE_PATTERN.test(n)).toSorted()
  const found = await Promise.all(profiles.map(async (profile) => ({ profile, folder: await latestWithCases(join(base, profile)) })))
  return found.filter((r) => r.folder).map((r) => ({ ...r, casesDir: join(base, r.profile, r.folder, 'cases'), runId: `${r.profile}:${r.folder}` }))
}

const readCase = async (path, caseId) => {
  try {
    const kase = JSON.parse(await readFile(path, 'utf8'))
    return kase?.caseId === caseId ? { caseId, signature: kase.signature ?? null } : null
  } catch {
    return null
  }
}

/** Candidate cases for one entry over the latest runs, in run then caseKey order. */
export const candidatesFor = async (entry, runs) => {
  const ids = runs.flatMap((run) => entryCaseKeys(entry.match).map((key) => ({ run, caseId: `${run.runId}:${key}` })))
  const found = await Promise.all(ids.map(({ run, caseId }) => readCase(join(run.casesDir, `${slug(caseId)}.json`), caseId)))
  return found.filter(Boolean)
}
