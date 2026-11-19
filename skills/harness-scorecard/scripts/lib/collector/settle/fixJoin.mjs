// Settle: fix-jobs tasks → the Grok Fix Bot's episode or a direct call, never both. Pure.
// Owner decision 2026-11-14: an explicit Fix Bot signal (approval note, bot actor) or a Grok
// episode of the same TC within 14 days makes a task the Fix Bot's.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

const JOIN_WINDOW_DAYS = 14
const DEFAULT_REPO = 'mstr-kiai/web-dossier'
const STEP_ORDER = ['handed', 'plan', 'approved', 'implemented', 'local-green', 'pr']
const STEP_ALIAS = { planned: 'plan' }

const days = (a, b) => Math.abs(Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000
const stepOf = (step) => STEP_ALIAS[step] ?? step ?? 'handed'
const furthest = (a, b) => (STEP_ORDER.indexOf(stepOf(b)) > STEP_ORDER.indexOf(stepOf(a)) ? stepOf(b) : stepOf(a))

// "#25184", 25184 or "owner/repo#25184" → "owner/repo#25184".
export const normalizePr = (pr) => {
  if (pr === null || pr === undefined || pr === '') return null
  const text = String(pr).trim()
  if (/^[\w.-]+\/[\w.-]+#\d+$/.test(text)) return text
  const number = text.match(/^#?(\d+)$/)?.[1]
  return number ? `${DEFAULT_REPO}#${number}` : null
}

const unionRisky = (a = [], b = []) => {
  const byFlag = new Map([...a, ...b].map((r) => [r.flag, r]))
  return [...byFlag.values()].sort((x, y) => x.flag.localeCompare(y.flag))
}

const prsOf = (facts) => [...new Set([...(facts.prs ?? []), facts.pr].map(normalizePr).filter(Boolean))].sort()

const merge = (grok, task) => ({
  ...grok,
  job: grok.job ?? task.job,
  model: grok.model ?? task.model,
  facts: {
    ...grok.facts,
    step: furthest(grok.facts.step, task.facts.step),
    approved: grok.facts.approved ?? task.facts.approved ?? null,
    pr: normalizePr(grok.facts.pr) ?? normalizePr(task.facts.pr),
    prs: [...new Set([...prsOf(grok.facts), ...prsOf(task.facts)])].sort(),
    risky: unionRisky(grok.facts.risky, task.facts.risky),
    attempts: [...new Set([...(grok.facts.attempts ?? []), ...(task.facts.attempts ?? [task.date])])].sort(),
    disposition: grok.facts.disposition ?? task.facts.disposition ?? null,
    fixJobsRefs: [...(grok.facts.fixJobsRefs ?? []), task.source.ref],
  },
})

const asOrigin = (task, origin) => ({
  ...task,
  id: rowId('fix', origin, task.facts.tc, task.date),
  facts: { ...task.facts, origin, step: stepOf(task.facts.step), pr: normalizePr(task.facts.pr), prs: prsOf(task.facts), fixJobsRefs: [task.source.ref] },
})

const isTask = (row) => row.lane === 'fix' && row.facts.origin === 'fixjobs'
const isGrok = (row) => row.lane === 'fix' && row.facts.origin === 'grok'

const grokFor = (grokRows, task) => {
  const same = grokRows.filter((g) => g.facts.tc === task.facts.tc)
  const near = same.filter((g) => days(g.date, task.date) <= JOIN_WINDOW_DAYS).sort((a, b) => days(a.date, task.date) - days(b.date, task.date))[0]
  if (near) return near
  return task.facts.fixBotSignal ? same.sort((a, b) => days(a.date, task.date) - days(b.date, task.date))[0] ?? null : null
}

// One task at a time: it enriches a Grok row (by id), becomes a new Grok row, or a direct row.
const place = (acc, task) => {
  const grok = grokFor([...acc.grok.values()], task)
  if (grok) return { ...acc, grok: new Map(acc.grok).set(grok.id, merge(grok, task)) }
  if (task.facts.fixBotSignal) { const row = asOrigin(task, 'grok'); return { ...acc, grok: new Map(acc.grok).set(row.id, row) } }
  return { ...acc, direct: [...acc.direct, asOrigin(task, 'direct')] }
}

const byDate = (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)

export const joinFixJobs = (rows) => {
  const tasks = rows.filter(isTask).sort(byDate)
  if (!tasks.length) return rows
  const start = { grok: new Map(rows.filter(isGrok).map((g) => [g.id, g])), direct: [] }
  const { grok, direct } = tasks.reduce(place, start)
  const rest = rows.filter((r) => !isTask(r) && !isGrok(r))
  return [...rest, ...[...direct, ...grok.values()].sort((a, b) => a.id.localeCompare(b.id))]
}
