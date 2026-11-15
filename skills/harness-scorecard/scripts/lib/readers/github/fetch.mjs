// One gh call → a parsed value or a quarantine entry. Never throws for gh or JSON failures.
import { failureDetail } from './ghRunner.mjs'
import { filesArgs, listArgs, revertArgs, searchArgs, viewArgs } from './queries.mjs'

const entry = (ref, reason, detail = null) => ({ ref, reason, detail })

export const callJson = async (run, args, ref) => {
  let stdout
  try {
    ({ stdout } = await run(args))
  } catch (error) {
    return { ok: false, failed: true, issue: entry(ref, 'GH_FAILED', failureDetail(error)) }
  }
  try {
    return { ok: true, value: JSON.parse(stdout) }
  } catch {
    return { ok: false, failed: false, issue: entry(ref, 'MALFORMED_JSON') }
  }
}

const asList = (result, ref) => {
  if (!result.ok || Array.isArray(result.value)) return result
  return { ok: false, failed: false, issue: entry(ref, 'NOT_A_LIST') }
}

export const listRepo = async (run, scope) =>
  asList(await callJson(run, listArgs(scope), `pr-list:${scope.repo}`), `pr-list:${scope.repo}`)

export const viewPr = (run, target) => callJson(run, viewArgs(target), `pr:${target.repo}#${target.number}`)

export const revertCandidates = async (run, scope) =>
  asList(await callJson(run, revertArgs(scope), `revert-search:${scope.repo}`), `revert-search:${scope.repo}`)

const isFile = (file) => file !== null && typeof file === 'object' && typeof file.filename === 'string'

// `--paginate --slurp` prints one array of pages; each page is an array of files.
export const prFiles = async (run, target) => {
  const ref = `pr-files:${target.repo}#${target.number}`
  const result = await callJson(run, filesArgs(target), ref)
  if (!result.ok) return result
  const pages = Array.isArray(result.value) ? result.value : null
  const files = pages && pages.every(Array.isArray) ? pages.flat() : null
  return files && files.every(isFile) ? { ok: true, value: files } : { ok: false, failed: false, issue: entry(ref, 'MALFORMED_FILES') }
}

export const searchKey = async (run, key) => asList(await callJson(run, searchArgs(key), `search:${key}`), `search:${key}`)

// Runs `task` over `items` with at most `limit` in flight; results keep item order.
export const mapLimit = async (items, limit, task) => {
  const results = new Array(items.length)
  let next = 0
  const worker = async () => {
    for (let index = next++; index < items.length; index = next++) results[index] = await task(items[index])
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}
