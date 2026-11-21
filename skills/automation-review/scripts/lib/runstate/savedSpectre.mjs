// Spectre shots an earlier run saved (F1i, the F0 saved-console pattern): Spectre keeps only the
// newest runs of a suite, so a later run can find a run page gone (HTTP 404). When a Spectre GET
// fails, spectreGather asks `recover(shot)`: the newest earlier run of this profile within 30 days
// whose gathered.json (raws[].spectre) recorded the same shot (its Spectre URL: run id + test id)
// with the page and all three images, each path + sha256. Only files that still match are copied,
// to this run's own paths; one mismatch or missing file and nothing is written. Run folders that
// cannot be listed or read never fail the run (no recovery). The index is read once, on first use.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { parseRunId, slug } from '../../../../../lib/qa-review/index.mjs'
import { mapLimit } from '../adapters/wdio-jenkins/mapLimit.mjs'
import { runPageFile, shotFile } from '../adapters/wdio-jenkins/spectreGather.mjs'
import { daysBetween } from '../rules/dates.mjs'
import { GATHERED_FILE, isRunRelative } from './gatherStore.mjs'
import { earlierRuns } from './historyAssemble.mjs'
import { listNames, writeTextAtomic } from './runFolder.mjs'
import { readJsonOrNull } from './runFiles.mjs'

export const SAVED_WINDOW_DAYS = 30
const READ_LIMIT = 8
const ROLES = Object.freeze(['baseline', 'test', 'diff'])
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

const isFileRef = (f) => isRunRelative(f?.path) && typeof f?.sha256 === 'string'
const isComplete = (shot) => typeof shot?.url === 'string' && isFileRef(shot.page) && Array.isArray(shot.images)
  && ROLES.every((role) => shot.images.filter((i) => i.role === role && isFileRef(i)).length === 1)

const shotsOf = (stored) => (Array.isArray(stored?.raws) ? stored.raws : []).flatMap((r) => (Array.isArray(r.spectre) ? r.spectre : []))

/** Pure: Spectre shot URL → { runId, dir, page, images } of the first (newest) run that saved it whole. */
export const spectreIndex = (runs) => new Map(runs
  .flatMap((run) => shotsOf(run.stored).filter(isComplete).map((s) => [s.url, { runId: run.runId, dir: run.dir, page: s.page, images: s.images }]))
  .reverse())

const loadIndex = async ({ dataRoot, profile, runId }, windowDays) => {
  const profileDir = join(dataRoot, 'output', 'automation-review', profile.id)
  const today = parseRunId(runId).reviewDate
  const recent = earlierRuns(await listNames(profileDir), profile.id, runId).filter((r) => daysBetween(r.reviewDate, today) <= windowDays)
  return spectreIndex(await mapLimit(recent, READ_LIMIT, async (r) => {
    const dir = join(profileDir, r.folder)
    return { runId: r.runId, dir, stored: await readJsonOrNull(join(dir, GATHERED_FILE)) }
  }))
}

const readMatching = async (dir, ref) => {
  const buf = await readFile(join(dir, ref.path)).catch(() => null)
  return buf !== null && sha256(buf) === ref.sha256 ? buf : null
}

const IMAGE_EXT = /^\.(png|jpg)$/

// Read and check every file first; write only when all of them match.
const copySaved = async (entry, shot, runDir) => {
  const images = ROLES.map((role) => entry.images.find((i) => i.role === role))
  if (!images.every((i) => IMAGE_EXT.test(extname(i.path)))) return null
  const bufs = await Promise.all([entry.page, ...images].map((ref) => readMatching(entry.dir, ref)))
  if (bufs.some((b) => b === null)) return null
  const page = { path: runPageFile(shot.runId), sha256: entry.page.sha256 }
  const copies = images.map((i) => ({ role: i.role, path: `${shotFile(slug(shot.caseId), shot.k, i.role)}${extname(i.path)}`, url: i.url, sha256: i.sha256 }))
  await Promise.all([page, ...copies].map((ref, n) => writeTextAtomic(join(runDir, ref.path), bufs[n])))
  return { savedFrom: entry.runId, page, images: copies, files: copies.map((c) => join(runDir, c.path)) }
}

/**
 * @param ctx { dataRoot, profile: { id }, runId, runDir }
 * @returns {(shot: { url, runId, caseId, k }) => Promise<{ savedFrom, page, images, files } | null>}
 */
export const loadShotRecovery = (ctx, { windowDays = SAVED_WINDOW_DAYS } = {}) => {
  const memo = new Map() // I/O edge: the earlier runs are read once, on the first failed GET
  const index = () => {
    if (!memo.has('index')) memo.set('index', loadIndex(ctx, windowDays).catch(() => new Map()))
    return memo.get('index')
  }
  return async (shot) => {
    const entry = (await index()).get(shot.url)
    return entry ? copySaved(entry, shot, ctx.runDir).catch(() => null) : null
  }
}
