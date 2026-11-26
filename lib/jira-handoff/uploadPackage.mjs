// One package upload: zip a folder, attach it to the issue, optionally comment, and record it in uploads.jsonl.
// Refuses (sending nothing) when a packaged file looks like it holds a secret or the package is over maxBytes.
// The same event with the same content is never attached twice; a recorded attach whose comment failed retries only
// the comment; changed content for an event already uploaded gets a time-stamped name, never a duplicate one.
// `jira` is the createJiraCli() edge (injectable); dryRun writes nothing and calls nothing.
import { join } from 'node:path'
import { appendLedger, findUpload, readLedger } from './ledger.mjs'
import { timeStamp } from './names.mjs'
import { collectFiles, contentDigest, writeZip } from './packageFiles.mjs'

export const DEFAULT_MAX_BYTES = 100 * 1024 * 1024
const MB = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

const failed = (step, reason, extra = {}) => ({ status: 'failed', step, reason, ...extra })
const refused = (reason, extra = {}) => ({ status: 'refused', reason, ...extra })

/** Pure: why these files may not leave the machine, or null. */
export function packageProblem(files, maxBytes) {
  if (files.length === 0) return refused('nothing to package')
  const leaks = files.filter((f) => f.secrets.length > 0).map((f) => ({ file: f.rel, found: f.secrets }))
  if (leaks.length > 0) return refused(`${leaks.length} file(s) look like they hold secrets; nothing sent`, { secrets: leaks })
  const bytes = files.reduce((sum, f) => sum + f.bytes, 0)
  return bytes > maxBytes ? refused(`the package is ${MB(bytes)}, over the ${MB(maxBytes)} limit; nothing sent`) : null
}

/** Pure: the planned name, or a time-stamped one when an earlier upload already used it. */
export function uniqueName(fileName, entries, at) {
  if (!entries.some((e) => e.file === fileName)) return fileName
  return fileName.replace(/\.zip$/, `-${timeStamp(at)}.zip`)
}

async function postComment({ jira, key, commentDoc, file }) {
  if (!commentDoc) return { ok: true, id: null }
  return jira.comment(key, commentDoc({ file }))
}

async function record({ packageDir, base, posted }) {
  const entry = { ...base, ...(posted.ok ? { commentId: posted.id } : { commentError: posted.reason }) }
  await appendLedger(packageDir, entry)
  return posted.ok
    ? { status: 'uploaded', file: base.file, files: base.files, commentId: posted.id }
    : failed('comment', posted.reason, { file: base.file })
}

async function retryComment({ jira, key, commentDoc, packageDir, previous, now }) {
  const posted = await postComment({ jira, key, commentDoc, file: previous.file })
  const { commentError, ...kept } = previous
  return record({ packageDir, base: { ...kept, at: now().toISOString() }, posted })
}

export async function uploadPackage({
  jira, key, event, sourceDir, packageDir, rules, fileName, rootName, commentDoc = null, dryRun = false,
  maxBytes = DEFAULT_MAX_BYTES, now = () => new Date(),
}) {
  const files = await collectFiles(sourceDir, rules)
  const problem = packageProblem(files, maxBytes)
  if (problem) return problem
  const digest = contentDigest(files)
  const entries = await readLedger(packageDir)
  const previous = findUpload(entries, { event, digest })
  if (previous && !previous.commentError) return { status: 'unchanged', file: previous.file, files: files.length }
  const name = previous?.file ?? uniqueName(fileName, entries, now())
  if (dryRun) return { status: 'dry-run', file: name, files: files.length, comment: Boolean(commentDoc) }
  if (previous) return retryComment({ jira, key, commentDoc, packageDir, previous, now })

  await writeZip({ files, rootName, outFile: join(packageDir, name) })
  const attached = await jira.attach(key, join(packageDir, name))
  if (!attached.ok) return failed('attach', attached.reason, { file: name })
  const posted = await postComment({ jira, key, commentDoc, file: name })
  const base = { event, digest, key, file: name, files: files.length, at: now().toISOString() }
  return record({ packageDir, base, posted })
}
