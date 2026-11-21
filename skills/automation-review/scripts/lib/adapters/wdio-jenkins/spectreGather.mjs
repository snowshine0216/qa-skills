// L0.5 Spectre: for each failed TC's screenshot mismatch (the last attempt's link per
// screenshot name), read the run page once per run, take baseline/test/diff and download
// them to evidence/<caseSlug>/spectre/. I/O through io.spectre ({ fetchPage, download })
// and io.fs.writeText only. Every shot gets a record; a shot without all three images
// carries the reason (the contract has no unresolved evidence entry: run.json warns).
// After each verified download, io.spectre.derive (when present) writes the page's JPEG
// copies next to the image (lib/media/derivatives.mjs naming); the record's images stay the
// full-size originals. Roles whose copies were not made are listed in `unconverted`.
// Shots run SHOT_CONCURRENCY at a time (each shot: its run page once, then its downloads and
// conversions in order); records keep the input order. A shot whose Spectre GET failed takes an
// earlier run's saved copy when options.recover finds one (F1i; the record names it: savedFrom).
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { caseId, caseKey, slug } from '../../../../../../lib/qa-review/index.mjs'
import { ADAPTER_ID } from './caseBase.mjs'
import { mapLimit } from './mapLimit.mjs'
import { latestShots, parseSpectreLinks } from './parse/spectreLinks.mjs'
import { shotUrls } from './parse/spectrePage.mjs'

export const MAX_SHOTS_PER_CASE = 3
export const SHOT_CONCURRENCY = 4

export const runPageFile = (runId) => `evidence/_spectre/run-${runId}.html`

/** Relative path (no extension) of one image: the first shot flat, later ones in shot-<k>/. */
export const shotFile = (caseSlug, k, role) =>
  k === 0 ? `evidence/${caseSlug}/spectre/${role}` : `evidence/${caseSlug}/spectre/shot-${k + 1}/${role}`

const isReadable = (raw) => typeof raw.consoleText === 'string' && raw.consoleText.trim() !== ''

/** Pure: the shots to fetch for one raw. */
export const spectrePlan = (raw, runId) => {
  if (!isReadable(raw)) return []
  const shots = latestShots(parseSpectreLinks(raw.consoleText))
  return [...shots].flatMap(([tcId, links]) => links.slice(0, MAX_SHOTS_PER_CASE).map((link, k) => ({
    ...link, k, caseId: caseId(runId, caseKey(ADAPTER_ID, raw.job, tcId)),
  })))
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

// One page reader per run: each run URL is fetched and saved once (I/O edge state).
const createPageReader = (io, runDir) => {
  const pages = new Map()
  const read = async (runUrl, runId) => {
    try {
      const html = await io.spectre.fetchPage(runUrl)
      const path = runPageFile(runId)
      await io.fs.writeText(join(runDir, path), html)
      return { html, path, sha256: sha256(html) }
    } catch (error) {
      return { error: error.message, status: error.status ?? null }
    }
  }
  return (runUrl, runId) => {
    if (!pages.has(runUrl)) pages.set(runUrl, read(runUrl, runId))
    return pages.get(runUrl)
  }
}

// Both JPEG copies made? No converter on the io (test fakes) counts as nothing to flag.
const converted = async (io, path) => {
  if (typeof io.spectre.derive !== 'function') return true
  const copies = await io.spectre.derive(path)
  return Boolean(copies?.thumb && copies?.view)
}

const downloadAll = async (io, runDir, shot, urls) => {
  const caseSlug = slug(shot.caseId)
  return urls.reduce(async (acc, { role, url }) => {
    const done = await acc
    const rel = shotFile(caseSlug, shot.k, role)
    try {
      const out = await io.spectre.download(url, join(runDir, rel))
      const image = { role, path: `${rel}.${out.ext}`, url, sha256: out.sha256 }
      const unconverted = (await converted(io, out.path)) ? done.unconverted : [...done.unconverted, role]
      return { ...done, images: [...done.images, image], unconverted }
    } catch (error) {
      return { ...done, failed: [...done.failed, `${role} not downloaded (${error.message})`] }
    }
  }, Promise.resolve({ images: [], failed: [], unconverted: [] }))
}

const shotRecord = (shot, page, images, reason, unconverted = []) => ({
  tcId: shot.tcId, caseId: shot.caseId, name: shot.name, url: shot.url, runUrl: shot.runUrl, runId: shot.runId,
  testId: shot.testId, line: shot.line, page, images, reason, unconverted,
})

// Spectre keeps only the newest runs of a suite: a run page that answers 404 was purged (a
// second run of the day can find the first run's pages gone). Say so instead of the curl text.
export const pageReason = (page, runId) => (page.status === 404
  ? `Spectre run ${runId} is gone (HTTP 404): Spectre keeps only the newest runs of a suite, so its images can no longer be fetched`
  : `Spectre run page not read (${page.error})`)

// getFailed: a Spectre GET (the page or an image) failed, so an earlier run's copy may stand in.
const fetchFresh = async (io, runDir, readPage, shot) => {
  const page = await readPage(shot.runUrl, shot.runId)
  if (page.error) return { getFailed: true, record: shotRecord(shot, null, [], pageReason(page, shot.runId)) }
  const pageRef = { path: page.path, sha256: page.sha256 }
  const found = shotUrls(page.html, shot.runUrl, shot.testId)
  if (!found.ok) return { getFailed: false, record: shotRecord(shot, pageRef, [], found.reason) }
  const { images, failed, unconverted } = await downloadAll(io, runDir, shot, found.urls)
  return { getFailed: failed.length > 0, record: shotRecord(shot, pageRef, images, failed.length > 0 ? failed.join('; ') : null, unconverted) }
}

// The shot from an earlier run (runstate/savedSpectre.mjs): its page JPEG copies are made again here.
const savedRecord = async (io, shot, saved) => {
  const made = await Promise.all(saved.files.map((path) => converted(io, path)))
  const unconverted = saved.images.filter((_, i) => !made[i]).map((i) => i.role)
  return { ...shotRecord(shot, saved.page, saved.images, null, unconverted), savedFrom: saved.savedFrom }
}

const fetchShot = async (io, runDir, readPage, shot, recover) => {
  const fresh = await fetchFresh(io, runDir, readPage, shot)
  if (!fresh.getFailed || typeof recover !== 'function') return fresh.record
  const saved = await recover(shot).catch(() => null)
  return saved ? savedRecord(io, shot, saved) : fresh.record
}

/**
 * Raws with `spectre` records attached (raws without Spectre sentences are returned unchanged).
 * options.recover(shot) → an earlier run's saved copy of a shot whose Spectre GET failed, or null.
 */
export const gatherSpectre = async (raws, io, runDir, runId, { recover } = {}) => {
  const readPage = createPageReader(io, runDir)
  const plans = raws.map((raw) => spectrePlan(raw, runId))
  const jobs = plans.flatMap((plan, r) => plan.map((shot) => ({ r, shot })))
  const records = await mapLimit(jobs, SHOT_CONCURRENCY, ({ shot }) => fetchShot(io, runDir, readPage, shot, recover))
  return raws.map((raw, r) => {
    if (plans[r].length === 0) return raw
    return { ...raw, spectre: records.filter((_, i) => jobs[i].r === r) }
  })
}
