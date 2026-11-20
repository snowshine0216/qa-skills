// Failing-build consoles for clearance (F0): before asking Jenkins (which may have discarded the
// build), reuse the console an earlier run of this profile already saved. Only a location that run
// recorded in its gathered.json (raws[].consolePath + consoleSha256, or clearance.consoles[]) is
// used, and only when the file still matches that sha256; it is copied into this run's evidence.
// Anything else goes to Jenkins as before (gatherJob). Reads this profile's run folders only.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { consoleFile, gatherJob } from '../adapters/wdio-jenkins/gather.mjs'
import { mapLimit } from '../adapters/wdio-jenkins/mapLimit.mjs'
import { GATHERED_FILE, isRunRelative } from './gatherStore.mjs'
import { earlierRuns } from './historyAssemble.mjs'
import { listNames } from './runFolder.mjs'
import { readJsonOrNull } from './runFiles.mjs'

const READ_LIMIT = 8
const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const mapSeries = (items, fn) => items.reduce(async (acc, item) => [...(await acc), await fn(item)], Promise.resolve([]))

const savedOf = ({ stored }) => [
  ...(Array.isArray(stored?.raws) ? stored.raws : []).map((r) => ({ job: r.job, build: r.build?.number, path: r.consolePath, sha256: r.consoleSha256 })),
  ...(Array.isArray(stored?.clearance?.consoles) ? stored.clearance.consoles : []),
].filter((s) => isRunRelative(s.path) && typeof s.sha256 === 'string')

/** Pure: `job#build` → { runId, dir, path, sha256 } of the first (newest) run that saved it. */
export const savedIndex = (runs) => new Map(runs
  .flatMap((run) => savedOf(run).map((s) => [`${s.job}#${s.build}`, { runId: run.runId, dir: run.dir, path: s.path, sha256: s.sha256 }]))
  .reverse())

const loadIndex = async ({ dataRoot, profile, runId }) => {
  const profileDir = join(dataRoot, 'output', 'automation-review', profile.id)
  const runs = earlierRuns(await listNames(profileDir), profile.id, runId)
  return savedIndex(await mapLimit(runs, READ_LIMIT, async (r) => {
    const dir = join(profileDir, r.folder)
    return { runId: r.runId, dir, stored: await readJsonOrNull(join(dir, GATHERED_FILE)) }
  }))
}

const readSaved = async (entry) => {
  const text = await readFile(join(entry.dir, entry.path), 'utf8').catch(() => null)
  return text !== null && sha256(text) === entry.sha256 ? text : null
}

const reuseSaved = async (ref, index, { io, runDir }) => {
  const entry = index.get(`${ref.job}#${ref.build.number}`)
  const text = entry ? await readSaved(entry) : null
  if (text === null) return null
  const consolePath = consoleFile(ref.job, ref.build.number)
  await io.fs.writeText(join(runDir, consolePath), text)
  return { ...ref, consolePath, consoleText: text, consoleError: null, savedFrom: entry.runId }
}

/** @param ctx { dataRoot, profile: { id }, runId, runDir, io } → raws, as gatherJob returns (plus savedFrom when reused). */
export const gatherFailConsolesSaved = async (refs, ctx) => {
  if (refs.length === 0) return []
  const index = await loadIndex(ctx).catch(() => new Map()) // unlistable earlier runs: Jenkins, as before
  return mapSeries(refs, async (ref) => (await reuseSaved(ref, index, ctx)) ?? gatherJob(ref, ctx.io, ctx.runDir))
}
