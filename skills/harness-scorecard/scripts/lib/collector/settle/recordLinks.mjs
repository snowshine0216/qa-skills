// Which run units a task-metric record links (SPEC-records-only, T40). Pure.
// A record's run folders are the folder above its metrics/ file (`<skill>/<run_id>`, or
// `<skill>/<key folder>/runs/<run_id>`), plus the runs its context lists (listedRuns.mjs: a shared_session record's
// shared_runs, a defect-verify batch record's batch_runs). A unit links
// a record when one of its refs lies under one of those folders; a verify row by its defect key (the
// record's context.jira_key, or the key folder of a defect-verify run); an author-pr row also by the
// record's context.pr_number and jira key (a PR row no author run folder holds).
import { listedRuns } from '../../readers/taskmetrics/listedRuns.mjs'

// The skills whose records pay for units. automation-review's records are read by taskCost directly.
const LINKED_SKILLS = Object.freeze(['qa-wdio-fix-jobs', 'qa-test-plan', 'qa-test-run', 'qa-wdio-author', 'defect-verify'])
const VERIFY_SKILL = 'defect-verify'
const UNIT_LANES = Object.freeze(['author-pr', 'plan-scenario', 'verify'])

export const isLinkedRecord = (row) => row.lane === 'task-metric' && LINKED_SKILLS.includes(row.facts?.skill)

const refsOf = (row) => [row.source?.ref, ...(Array.isArray(row.facts?.fixJobsRefs) ? row.facts.fixJobsRefs : [])].filter((r) => typeof r === 'string')

// An automation-review fix row (kind areview-fix) is that skill's: never a unit here.
export const isUnit = (row) => {
  if (row.lane === 'fix') return row.source?.kind !== 'areview-fix' && refsOf(row).some((ref) => ref.startsWith('qa-wdio-fix-jobs/'))
  if (row.lane === 'run-finding') return row.source?.kind === 'qa-test-run' && row.facts?.kind !== 'run'
  return UNIT_LANES.includes(row.lane)
}

const METRICS = '/metrics/'
const ownDir = (ref) => {
  const at = typeof ref === 'string' ? ref.lastIndexOf(METRICS) : -1
  return at > 0 ? ref.slice(0, at) : null
}
export const runDirsOf = (record) => [...new Set([ownDir(record.source?.ref), ...listedRuns(record)].filter(Boolean))]

const verifyKeysOf = (record, dirs) => {
  if (record.facts.skill !== VERIFY_SKILL) return new Set()
  const fromDirs = dirs.filter((d) => d.startsWith(`${VERIFY_SKILL}/`)).map((d) => d.split('/')[1])
  return new Set([record.facts.jiraKey, ...fromDirs].filter(Boolean))
}

const prOf = (record) => {
  const n = Number(record.facts.context?.pr_number)
  return record.facts.skill === 'qa-wdio-author' && Number.isInteger(n) && n > 0 ? n : null
}

const byPr = (unit, link) => unit.lane === 'author-pr' && link.pr !== null && unit.facts?.pr === link.pr && unit.facts?.key === link.key

const matches = (unit, link) => {
  if (unit.lane === 'verify') return link.verifyKeys.has(unit.id.slice('verify:'.length))
  return byPr(unit, link) || refsOf(unit).some((ref) => link.dirs.some((dir) => ref.startsWith(`${dir}/`)))
}

/** record: a linked task-metric row; units: the unit rows → the ids of the units it links. */
export const linksOf = (record, units) => {
  const dirs = runDirsOf(record)
  const link = { dirs, verifyKeys: verifyKeysOf(record, dirs), pr: prOf(record), key: record.facts.jiraKey ?? null }
  return units.filter((unit) => matches(unit, link)).map((unit) => unit.id)
}
