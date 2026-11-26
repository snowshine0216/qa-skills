// `pending` (#1268), I/O edge, read-only: read the manifest the run awaits outputs for (pending.mjs
// names it), stat it and each request's output_file, and, for a judge request whose output is
// missing or stale, read its frozen input (bytes, images). Nothing is written, moved or dispatched.
import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { awaitingManifest, dispatchTime, imageCount, outputFileOf, outputStatus, pendingSummary, requestView, wantsInputFacts } from './pending.mjs'

const mtimeOrNull = (path) => (path === null ? Promise.resolve(null) : stat(path).then((s) => s.mtimeMs, () => null))
const readTextOrNull = (path) => readFile(path, 'utf8').catch(() => null)

const parseOrNull = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const isJudgmentRel = (p) => typeof p === 'string' && p.startsWith('judgment/') && !isAbsolute(p) && !p.split('/').includes('..')

/** The frozen judge input's size in bytes and the images it references (null when unreadable). */
export const inputFacts = async (runDir, file) => {
  const text = isJudgmentRel(file) ? await readTextOrNull(join(runDir, file)) : null
  if (text === null) return { file: file ?? null, bytes: null, images: null }
  return { file, bytes: Buffer.byteLength(text, 'utf8'), images: imageCount(parseOrNull(text)) }
}

const viewOf = (runDir, stage, dispatchMs) => async (request) => {
  const mtimeMs = await mtimeOrNull(outputFileOf(request))
  const input = wantsInputFacts(stage, outputStatus(mtimeMs, dispatchMs)) ? await inputFacts(runDir, request.input) : undefined
  return requestView({ request, mtimeMs, dispatchMs, input })
}

const none = () => ({ stage: null, manifest: null, requests: [], summary: pendingSummary([]) })

/**
 * @param {string} runDir absolute run folder
 * @param {object} run its run.json
 * @returns {Promise<{ stage, manifest, batch?, dispatchedAt, dispatchedAtSource, requests, summary } | { error: string }>}
 */
export const readPending = async (runDir, run) => {
  const awaiting = awaitingManifest(run)
  if (!awaiting) return none()
  const path = join(runDir, awaiting.file)
  const manifest = parseOrNull(await readTextOrNull(path))
  const manifestMtime = await mtimeOrNull(path)
  if (!Array.isArray(manifest?.requests) || manifestMtime === null) return { error: `${awaiting.file} is missing or not a manifest (no requests list)` }
  const time = dispatchTime(awaiting.recorded, manifestMtime)
  const requests = await Promise.all(manifest.requests.map(viewOf(runDir, awaiting.stage, time.ms)))
  return {
    stage: awaiting.stage, manifest: path, ...(awaiting.batch ? { batch: awaiting.batch } : {}),
    dispatchedAt: time.at, dispatchedAtSource: time.source, requests, summary: pendingSummary(requests),
  }
}
