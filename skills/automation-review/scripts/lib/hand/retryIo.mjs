// The one automatic re-dispatch at hand-resume (SPEC-hand-check F1), I/O edge.
//   startRetry   writes hand/manifest-retry.json (retry.mjs), moves each retried check's first
//                dispatch files (hand/<slug>.json, and attempt-*, REPRO.md, output.json in
//                hand/<slug>/) into hand/<slug>/dispatch-1/, and records run.json hand.retry
//                ({ manifest, manifestSha256, caseIds, first: [{ caseId, slug, verdict, status }] }).
//                The state stays awaiting-hand and hand/secrets is kept: the body carries
//                spawnManifest + resume like `hand`.
//   verifyRetry  the retry manifest as hand-resume trusts it: its sha256 must be the recorded one.
//   markRetried  the second results marked retryOf their first dispatch.
import { mkdir, readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { listNames, saveRun, writeTextAtomic } from '../runstate/runFolder.mjs'
import { withFields } from '../runstate/state.mjs'
import { HAND_MANIFEST_FILE, handResumeLine } from './manifest.mjs'
import { HAND_RETRY_MANIFEST_FILE, retryManifest, withRetry } from './retry.mjs'
import { manifestSha } from './verify.mjs'

const FIRST_FILES = /^(attempt-\d+\.(png|json)|REPRO\.md|output\.json)$/
const moveIfThere = (from, to) => rename(from, to).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))

const moveFirstDispatch = async (runDir, slug) => {
  const dir = join(runDir, 'hand', slug)
  const aside = join(dir, 'dispatch-1')
  await mkdir(aside, { recursive: true })
  const names = (await listNames(dir)).filter((n) => FIRST_FILES.test(n))
  await Promise.all(names.map((n) => moveIfThere(join(dir, n), join(aside, n))))
  await moveIfThere(join(runDir, 'hand', `${slug}.json`), join(aside, 'output.json'))
}

/** @param {object[]} retry the (scrubbed) results to dispatch once more */
export const startRetry = async (ctx, run, retry) => {
  const manifest = JSON.parse(await readFile(join(ctx.runDir, HAND_MANIFEST_FILE), 'utf8'))
  const text = `${JSON.stringify(retryManifest({ manifest, retry }), null, 2)}\n`
  await writeTextAtomic(join(ctx.runDir, HAND_RETRY_MANIFEST_FILE), text)
  for (const r of retry) await moveFirstDispatch(ctx.runDir, r.slug)
  const record = {
    manifest: HAND_RETRY_MANIFEST_FILE, manifestSha256: manifestSha(text), caseIds: retry.map((r) => r.caseId),
    first: retry.map(({ caseId, slug, verdict, status }) => ({ caseId, slug, verdict, status })),
  }
  const saved = await saveRun(ctx, withFields(run, { hand: { ...run.hand, retry: record } }))
  return { exitCode: 0, state: saved.state, retry: { caseIds: record.caseIds }, spawnManifest: join(ctx.runDir, HAND_RETRY_MANIFEST_FILE), resume: handResumeLine(ctx.runDir) }
}

/** null when there is no retry or its manifest is the recorded one, else the error. */
export const verifyRetry = async (runDir, retry) => {
  if (!retry) return null
  const text = await readFile(join(runDir, HAND_RETRY_MANIFEST_FILE), 'utf8').catch(() => null)
  if (text === null) return `${HAND_RETRY_MANIFEST_FILE} is missing`
  return manifestSha(text) === retry.manifestSha256 ? null : `${HAND_RETRY_MANIFEST_FILE} sha256 differs from the one recorded at the re-dispatch: refused`
}

export const markRetried = (results, retry) => results.map((r) => {
  const first = retry?.first?.find((f) => f.caseId === r.caseId)
  return first ? withRetry(r, first) : r
})
