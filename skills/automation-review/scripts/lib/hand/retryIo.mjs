// The one automatic re-dispatch at hand-resume (SPEC-hand-check F1), I/O edge, once per batch
// (Clarified 2026-11-22): batch 1's retry manifest is hand/manifest-retry.json, batch n's
// hand/manifest-batch-<n>-retry.json (batch.mjs), built from that batch's manifest.
//   startRetry   writes the batch's retry manifest (retry.mjs), moves each retried check's first
//                dispatch files (hand/<slug>.json, and every top-level regular file of hand/<slug>/
//                but the CLI's setup.json and hand-setup's setup.log.json, #1267: a file left there
//                would date the retry's startedAt(1), attemptTimes.mjs) into hand/<slug>/dispatch-1/;
//                folders, symlinks and dot temp files stay. It records run.json hand.retry
//                ({ manifest, manifestSha256, caseIds, first: [{ caseId, slug, verdict, status }] }).
//                The state stays awaiting-hand and hand/secrets is kept: the body carries
//                spawnManifest + resume like `hand`.
//   verifyRetry  the batch's retry manifest as hand-resume trusts it: its sha256 must be the recorded one.
//   markRetried  the second results marked retryOf their first dispatch.
import { mkdir, readFile, readdir, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { saveRun, writeTextAtomic } from '../runstate/runFolder.mjs'
import { withFields } from '../runstate/state.mjs'
import { batchInfo, batchManifestFile, retryManifestFile } from './batch.mjs'
import { handResumeLine } from './manifest.mjs'
import { retryManifest, withRetry } from './retry.mjs'
import { manifestSha } from './verify.mjs'

// Files of hand/<slug>/ that belong to the check, not to one dispatch (secrets live in hand/secrets/, never here).
const KEPT = Object.freeze(['setup.json', 'setup.log.json'])
const isFirstDispatchFile = (entry) => entry.isFile() && !KEPT.includes(entry.name) && !entry.name.startsWith('.')
const entriesOf = (dir) => readdir(dir, { withFileTypes: true }).catch((error) => (error.code === 'ENOENT' ? [] : Promise.reject(error)))
const moveIfThere = (from, to) => rename(from, to).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))

const moveFirstDispatch = async (runDir, slug) => {
  const dir = join(runDir, 'hand', slug)
  const aside = join(dir, 'dispatch-1')
  await mkdir(aside, { recursive: true })
  const names = (await entriesOf(dir)).filter(isFirstDispatchFile).map((e) => e.name)
  await Promise.all(names.map((n) => moveIfThere(join(dir, n), join(aside, n))))
  await moveIfThere(join(runDir, 'hand', `${slug}.json`), join(aside, 'output.json'))
}

/** @param {object[]} retry the (scrubbed) results to dispatch once more */
export const startRetry = async (ctx, run, retry) => {
  const { index } = batchInfo(run.hand)
  const file = retryManifestFile(index)
  const manifest = JSON.parse(await readFile(join(ctx.runDir, batchManifestFile(index)), 'utf8'))
  const text = `${JSON.stringify(retryManifest({ manifest, retry }), null, 2)}\n`
  await writeTextAtomic(join(ctx.runDir, file), text)
  for (const r of retry) await moveFirstDispatch(ctx.runDir, r.slug)
  const record = {
    manifest: file, manifestSha256: manifestSha(text), caseIds: retry.map((r) => r.caseId),
    first: retry.map(({ caseId, slug, verdict, status }) => ({ caseId, slug, verdict, status })),
  }
  const saved = await saveRun(ctx, withFields(run, { hand: { ...run.hand, retry: record } }))
  return { exitCode: 0, state: saved.state, retry: { caseIds: record.caseIds }, spawnManifest: join(ctx.runDir, file), resume: handResumeLine(ctx.runDir) }
}

/** null when the batch has no retry or its manifest is the recorded one, else the error. @param {object} hand run.json hand */
export const verifyRetry = async (runDir, hand) => {
  if (!hand.retry) return null
  const file = retryManifestFile(batchInfo(hand).index)
  const text = await readFile(join(runDir, file), 'utf8').catch(() => null)
  if (text === null) return `${file} is missing`
  return manifestSha(text) === hand.retry.manifestSha256 ? null : `${file} sha256 differs from the one recorded at the re-dispatch: refused`
}

export const markRetried = (results, retry) => results.map((r) => {
  const first = retry?.first?.find((f) => f.caseId === r.caseId)
  return first ? withRetry(r, first) : r
})
