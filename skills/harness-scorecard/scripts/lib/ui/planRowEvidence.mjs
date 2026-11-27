// Evidence for one plan (SPEC-unit-details §2.7, N1): the plan row behind "Plans that reached
// approval". Pure: ledger rows + a folder listing of the plan row's own folder (evidenceListing.mjs
// with planFolder) → header (feature, status, case count), coverage of the plan, the plan's files,
// receipt sessions and task-metric records (SPEC-records-only T39), and every run of the feature with its records. Paths are relative to the output folder, for GET
// /api/evidence-file; a missing folder gives an empty section, never an error.
import { list, receiptView, recordsUnder } from './evidenceParts.mjs'
import { coverage, planRecords, sessions } from './planEvidence.mjs'

const featureTitle = (rows, key) => rows.find((r) => r.lane === 'feature' && r.id === `feature:${key}`)?.facts?.summary ?? null

const header = (target, rows) => {
  const f = target.facts
  return {
    key: f.key ?? null, title: featureTitle(rows, f.key), folder: f.folder ?? null, status: f.status ?? null, statusRaw: f.statusRaw ?? null,
    date: target.date ?? null, caseCount: f.caseCount ?? null, hasFrozenDraft: f.hasFrozenDraft ?? null, freezeProvenance: f.freezeProvenance ?? null,
  }
}

const planSection = (target, rows, plan) => ({
  folder: plan?.folder ?? null, planFile: plan?.planFile ?? null, frozen: plan?.frozen ?? null, briefing: plan?.briefing ?? null,
  caseFiles: list(plan?.caseFiles), sessions: sessions(target, rows, plan), records: planRecords(target, rows),
})

const sameRun = (entry) => (row) => row.lane === 'run-finding' && row.facts?.kind === 'run' && row.facts.feature === entry.folder && row.facts.run === entry.run

const runView = (rows) => (entry) => {
  const runRow = rows.find(sameRun(entry))
  return {
    folder: entry.folder, run: entry.run, ref: entry.ref, date: runRow?.date ?? null, state: runRow?.facts?.runState ?? null,
    unread: !entry.hasResults, results: entry.hasResults ? `${entry.ref}/test-results.md` : null,
    session: { receipts: list(entry.receipts).map(receiptView(rows, runRow?.model)), laneBrief: entry.laneBrief ?? null },
    records: recordsUnder(rows, entry.ref),
  }
}

const byRun = (a, b) => a.run.localeCompare(b.run) || a.folder.localeCompare(b.folder)

export const planRowBundle = (target, rows, listing) => {
  const runs = list(listing?.runs)
  return {
    id: target.id, kind: 'plan', header: header(target, rows), coverage: coverage(target, rows, runs),
    plan: planSection(target, rows, listing?.plan), runs: [...runs].sort(byRun).map(runView(rows)),
  }
}
