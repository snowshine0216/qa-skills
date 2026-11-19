// qa-wdio-author run → one `author-pr` row (SPEC-skill-run-reader, owner decisions 1 and 4). Pure.
// `merged` / `firstCiGreen` stay null here; the collector's settle step fills them from GitHub.
import { isIsoDate } from '../../ledger/schema.mjs'
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'

export const parsePrUrl = (url) => {
  const m = /github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)/.exec(String(url ?? ''))
  return m ? { repo: m[1], number: Number(m[2]) } : null
}

const isoDay = (value) => {
  const day = String(value ?? '').slice(0, 10)
  return isIsoDate(day) ? day : null
}
const runIdDay = (runId) => {
  const m = /^(\d{4})(\d{2})(\d{2})T/.exec(runId ?? '')
  return m && isIsoDate(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null
}

// The run's own date (run.json start), else the task's creation, else the run folder's name.
export const runDateOf = ({ run, task, runId }) => isoDay(run?.started_at) ?? isoDay(task?.created_at) ?? runIdDay(runId)

const modelOf = (...receipts) => {
  const model = receipts.map((r) => r?.model).find((m) => typeof m === 'string' && m.trim() !== '')
  return model && model !== 'unavailable' ? model : null
}

const stage = (task, name) => task?.stages?.[name]?.status ?? null

// TCs of an approved contract, each with its purpose (cut) and spec file. Whether a TC was authored
// comes from the merged PRs' files in settle (settle/authorPrs.mjs, SPEC-unit-details §2.6).
const PURPOSE_CHARS = 200
const text = (value) => (typeof value === 'string' && value.trim() !== '' ? value : null)
const cut = (value) => (value && value.length > PURPOSE_CHARS ? `${value.slice(0, PURPOSE_CHARS - 1)}…` : value)
const contractOf = (task, contract) => {
  if (task?.plan_approval?.approved !== true) return []
  return (contract?.selected_cases ?? []).filter((c) => c?.id).map((c) => ({ tc: c.id, purpose: cut(text(c.purpose)), specPath: text(c.spec_path) }))
}

// Distinct spec files the run's contract names, approved or not (the PR join reads them).
const specPathsOf = (contract) => [...new Set((contract?.selected_cases ?? []).map((c) => c?.spec_path).filter((s) => typeof s === 'string' && s !== ''))]

const prOf = (input) => {
  const parsed = parsePrUrl(input.pr?.url) ?? parsePrUrl(input.task?.pr_url)
  const repo = parsed?.repo ?? input.pr?.repository ?? input.contract?.repository ?? null
  return { repo, number: parsed?.number ?? null }
}

const factsOf = (input, pr) => ({
  key: input.key, runId: input.runId, repo: pr.repo,
  pr: pr.number ? `${pr.repo}#${pr.number}` : null, prNumber: pr.number,
  prStatus: stage(input.task, 'pr'), runStatus: input.task?.status ?? null, authorStage: stage(input.task, 'author'), specPaths: specPathsOf(input.contract),
  merged: null, firstCiGreen: null,
  contractApproved: input.task?.plan_approval?.approved === true, contract: contractOf(input.task, input.contract),
})

export const buildAuthorRow = (input, { readAt, cutoff }) => {
  const date = runDateOf(input)
  if (!date) return { quarantine: { ref: input.ref, reason: 'NO_RUN_DATE', detail: null } }
  if (date < cutoff) return { skipped: 'BEFORE_CUTOFF', date }
  const pr = prOf(input)
  const id = pr.number ? rowId('author-pr', `${pr.repo}#${pr.number}`) : rowId('author-pr', input.key, input.runId)
  return {
    row: {
      id, lane: 'author-pr', date, project: input.key.split('-')[0] || null, view: null,
      job: input.task?.ci_job || null, model: modelOf(input.authorReceipt, input.analyzeReceipt),
      facts: factsOf(input, pr),
      source: { kind: 'author-run', ref: input.ref, hash: input.hash ?? null, readAt },
    },
  }
}

const later = (a, b) => (b.date > a.date || (b.date === a.date && b.facts.runId > a.facts.runId) ? b : a)

// Two runs that name the same PR (a resume or supersede) give one row: the latest run.
export const dedupeAuthorRows = (rows) => {
  const byId = rows.reduce((map, row) => new Map(map).set(row.id, map.has(row.id) ? later(map.get(row.id), row) : row), new Map())
  return { rows: [...byId.values()], duplicates: rows.length - byId.size }
}
