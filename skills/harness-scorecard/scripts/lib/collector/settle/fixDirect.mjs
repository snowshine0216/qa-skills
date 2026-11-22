// Settle: every qa-wdio-fix-jobs task → a direct fix row (origin 'direct'). Pure. The Grok Fix Bot is
// retired (SPEC-verify-areview-cost D6), so a task is never joined to a bot episode any more.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

const DEFAULT_REPO = 'mstr-kiai/web-dossier'
const STEP_ALIAS = { planned: 'plan' }

const stepOf = (step) => STEP_ALIAS[step] ?? step ?? 'handed'

// "#25184", 25184 or "owner/repo#25184" → "owner/repo#25184".
export const normalizePr = (pr) => {
  if (pr === null || pr === undefined || pr === '') return null
  const text = String(pr).trim()
  if (/^[\w.-]+\/[\w.-]+#\d+$/.test(text)) return text
  const number = text.match(/^#?(\d+)$/)?.[1]
  return number ? `${DEFAULT_REPO}#${number}` : null
}

const prsOf = (facts) => [...new Set([...(facts.prs ?? []), facts.pr].map(normalizePr).filter(Boolean))].sort()

const asDirect = (task) => ({
  ...task,
  id: rowId('fix', 'direct', task.facts.tc, task.date),
  facts: { ...task.facts, origin: 'direct', step: stepOf(task.facts.step), pr: normalizePr(task.facts.pr), prs: prsOf(task.facts), fixJobsRefs: [task.source.ref] },
})

const isTask = (row) => row.lane === 'fix' && row.facts.origin === 'fixjobs'

export const directFixes = (rows) => rows.map((row) => (isTask(row) ? asDirect(row) : row))
