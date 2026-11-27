// The backfill run, in the design's order (design-backfill.md T35): inventory → read ledger (read-only) → choose →
// build with each skill's own builder → validate all (a transcript run too far from its ledger split is rebuilt
// from the ledger, fallback.mjs) → reconcile (and T0, warn only) → plan writes → write, only when asked and nothing
// aborted. Every step before the last only reads, so a dry run writes nothing anywhere.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { assembleItems } from './assemble.mjs'
import { chooseCosts } from './choose.mjs'
import { transcriptFallbacks, withFallbacks } from './fallback.mjs'
import { readInventory } from './inventory.mjs'
import { readLedgerUsage } from './ledgerRead.mjs'
import { reconcile } from './reconcile.mjs'
import { summarize } from './report.mjs'
import { buildRunRecords } from './skillRecords.mjs'
import { compareT0 } from './t0.mjs'
import { indexUsageRows } from './usageIndex.mjs'
import { applyWrites, planProblems, planWrites } from './writeIo.mjs'

const runKey = (run) => `${run.skill}\u0000${run.runDir}`

// Runs one after another: the builders read transcripts and run folders, and the order keeps reports stable.
const buildAll = async ({ runs, sessionsOf, outputRoot, mainRoot, projectsDir }) => new Map(await runs.reduce(async (pending, run) => {
  const done = await pending
  const records = await buildRunRecords({ run: { ...run, sessions: sessionsOf.get(runKey(run)) ?? [] }, outputRoot, mainRoot, projectsDir })
  return [...done, [run.runDir, records]]
}, Promise.resolve([])))

// Chooser problems carry no skill; take it from the run they name.
const chooserProblems = (chosen, skills) => {
  const skillOf = new Map(chosen.runs.map((r) => [r.runDir, r.skill]))
  return chosen.problems.map((p) => ({ skill: skillOf.get(p.runDir) ?? null, runDir: p.runDir, code: p.code, detail: null }))
    .filter((p) => skills.includes(p.skill))
}

// Transcript runs too far from their ledger split are rebuilt from the ledger-only chosen run (fallback.mjs).
const withLedgerFallbacks = async ({ chosen, ledgerOnly, built, skills, sessionsOf, outputRoot, mainRoot, projectsDir }) => {
  const first = assembleItems({ chosen, ledgerOnly, built, skills })
  const fallbacks = transcriptFallbacks({ items: first.items, ledgerOnly })
  if (fallbacks.length === 0) return { ...first, chosen, fallbacks }
  const next = withFallbacks(chosen, ledgerOnly, fallbacks)
  const fallen = next.runs.filter((r) => fallbacks.some((f) => f.runDir === r.runDir))
  const rebuilt = await buildAll({ runs: fallen, sessionsOf, outputRoot, mainRoot, projectsDir })
  return { ...assembleItems({ chosen: next, ledgerOnly, built: new Map([...built, ...rebuilt]), skills }), chosen: next, fallbacks }
}

const readT0 = (path) => (path ? JSON.parse(readFileSync(path, 'utf8')) : null)

/** { mainRoot, ledgerPath, t0Path, skills, write, projectsDir } → the summarize() result, with written paths. */
export const runBackfill = async ({ mainRoot, ledgerPath, t0Path = null, skills, write = false, projectsDir }) => {
  const outputRoot = join(mainRoot, 'output')
  const inventory = readInventory({ outputRoot, projectsDir })
  const { rows } = readLedgerUsage({ path: ledgerPath })
  const usage = indexUsageRows(rows)
  const chosen = chooseCosts({ runs: inventory.runs, usage, transcripts: inventory.transcripts })
  const ledgerOnly = chooseCosts({ runs: inventory.runs, usage })
  const sessionsOf = new Map(inventory.runs.map((r) => [runKey(r), r.sessions]))
  const built = await buildAll({ runs: chosen.runs.filter((r) => skills.includes(r.skill)), sessionsOf, outputRoot, mainRoot, projectsDir })
  const final = await withLedgerFallbacks({ chosen, ledgerOnly, built, skills, sessionsOf, outputRoot, mainRoot, projectsDir })
  const reconciliation = reconcile({ skills, rows, items: final.items, ledgerOnly })
  const status = readT0(t0Path)
  const t0 = status ? compareT0({ status, skillRows: reconciliation.skills, rows }) : null
  const plans = planWrites({ outputRoot, items: final.items })
  const result = summarize({
    mode: write ? 'write' : 'dry-run', chosen: final.chosen, plans,
    problems: [...chooserProblems(final.chosen, skills), ...final.problems, ...planProblems(plans)],
    reconciliation, t0, fallbacks: final.fallbacks, inventory, skills,
  })
  if (!write || result.aborted) return result
  const { written, error } = applyWrites({ outputRoot, plans })
  return { ...result, written, writeError: error, aborted: error !== null }
}
