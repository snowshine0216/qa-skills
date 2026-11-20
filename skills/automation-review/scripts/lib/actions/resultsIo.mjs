// The attempt results of a case, read by caseKey across the open-call window (SPEC-actions "Clarified in F5",
// reviewer #1): handoff/<jira|fix>/<slug>.result.json of THIS run and of every earlier run of the profile reviewed
// 0..OPEN_CALL_MAX_DAYS days before it (a later run never shows on an earlier report), so every run carrying a call
// agrees on its last attempt. The latest by `at` wins; one without `at` (unreadable) is older than any with one.
// A result is { status, reason?, at, ref? } (ref = the Jira key of a filed / linked result, the PR of a draft-pr).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { parseRunId, runIdOfCaseId, slug } from '../../../../../lib/qa-review/index.mjs'
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween } from '../rules/dates.mjs'
import { listNames } from '../runstate/runFolder.mjs'

export const RESULT_STATUSES = Object.freeze({ jira: ['filed', 'linked', 'failed'], fix: ['draft-pr', 'proposal-only', 'failed'] })

export const resultPath = (target, caseId) => join('handoff', target, `${slug(caseId)}.result.json`)

const unreadable = (rel, detail = '') => ({ status: 'failed', reason: `unreadable result file ${rel}${detail}`, at: null })
const reasonOf = (reason) => (typeof reason === 'string' && reason.trim() !== '' ? { reason: reason.trim() } : {})
const refOf = (value) => [value.jira, value.pr].find((r) => typeof r === 'string' && r.trim() !== '')

const readJson = async (path) => {
  try {
    return { value: JSON.parse(await readFile(path, 'utf8')) }
  } catch (error) {
    return error.code === 'ENOENT' ? { missing: true } : { broken: true }
  }
}

export const readResult = async (runDir, target, caseId) => {
  const rel = resultPath(target, caseId)
  const read = await readJson(join(runDir, rel))
  if (read.missing) return null
  if (read.broken) return unreadable(rel)
  const { value } = read
  if (!RESULT_STATUSES[target].includes(value?.status)) return unreadable(rel, ` (status ${value?.status})`)
  const ref = refOf(value)
  return { status: value.status, ...reasonOf(value.reason), at: value.at ?? null, ...(ref ? { ref } : {}) }
}

/** Pure: is run `other` (runId) this run or an earlier one of the window? */
export const inWindowOf = (own) => (other) => {
  const days = daysBetween(other.reviewDate, own.reviewDate)
  if (days === null || days < 0 || days > OPEN_CALL_MAX_DAYS) return false
  return days > 0 || other.n <= own.n
}

/** Pure: the latest result (by at; a timeless one is the oldest), or null. */
export const latestResult = (results) => results.filter(Boolean)
  .toSorted((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? ''))).at(-1) ?? null

// The run folders of the window, this run included (alone when it has no runId or no data root).
const windowRuns = async (dataRoot, run, runDir) => {
  const own = parseRunId(run?.runId)
  if (!own || !dataRoot) return [{ runId: run?.runId ?? null, runDir }]
  const dir = join(dataRoot, AREVIEW_OUTPUT_DIR, own.profile)
  const others = (await listNames(dir)).map((f) => ({ f, id: parseRunId(`${own.profile}:${f}`) }))
    .filter((o) => o.id && o.f !== run.runId.slice(own.profile.length + 1) && inWindowOf(own)(o.id))
    .map((o) => ({ runId: `${own.profile}:${o.f}`, runDir: join(dir, o.f) }))
  return [{ runId: run.runId, runDir }, ...others]
}

const caseKeyOf = (caseId) => caseId.slice((runIdOfCaseId(caseId) ?? '').length + 1)

const resultFor = (runs, target, caseId) => Promise.all(runs.map((r) =>
  readResult(r.runDir, target, r.runId ? `${r.runId}:${caseKeyOf(caseId)}` : caseId))).then(latestResult)

/** caseId → { jira, fix } for the run's cases, each the latest result of its caseKey across the window. */
export const resultsAcrossWindow = async ({ dataRoot, run, runDir, cases }) => {
  const runs = await windowRuns(dataRoot, run, runDir)
  return Object.fromEntries(await Promise.all(cases.map(async (c) => [
    c.caseId, { jira: await resultFor(runs, 'jira', c.caseId), fix: await resultFor(runs, 'fix', c.caseId) },
  ])))
}
