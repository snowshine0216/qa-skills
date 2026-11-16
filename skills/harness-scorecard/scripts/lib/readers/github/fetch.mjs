// One gh call → a parsed value or a quarantine entry. Never throws for gh or JSON failures.
import { restChecks } from './checks.mjs'
import { failureDetail } from './ghRunner.mjs'
import { checkRunsArgs, filesArgs, listArgs, prCommitsArgs, revertArgs, searchArgs, statusArgs, viewArgs } from './queries.mjs'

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

// A PR's commit SHAs, oldest first.
export const prCommits = async (run, target) => {
  const ref = `pr-commits:${target.repo}#${target.number}`
  const result = await callJson(run, prCommitsArgs(target), ref)
  if (!result.ok) return result
  const shas = Array.isArray(result.value) ? result.value.map((c) => c?.sha) : null
  return shas && shas.every((sha) => typeof sha === 'string') ? { ok: true, value: shas } : { ok: false, failed: false, issue: entry(ref, 'MALFORMED_COMMITS') }
}

// One commit's checks in the rollup shape: [] when it has none.
export const commitChecks = async (run, target) => {
  const ref = `checks:${target.repo}@${target.sha.slice(0, 12)}`
  const runs = await callJson(run, checkRunsArgs(target), ref)
  if (!runs.ok) return runs
  const status = await callJson(run, statusArgs(target), ref)
  if (!status.ok) return status
  const wellFormed = Array.isArray(runs.value?.check_runs) && Array.isArray(status.value?.statuses)
  return wellFormed ? { ok: true, value: restChecks(runs.value, status.value) } : { ok: false, failed: false, issue: entry(ref, 'MALFORMED_CHECKS') }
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
