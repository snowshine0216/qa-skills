// readFormal: the formal collector source (SPEC-scorecard-formal-tab §1). Read-only; one receipt per input:
//   formal-tlc   output/qa-test-plan/models/**/run.json                        (formal-tlc-run/v1)
//   formal-plans output/qa-test-plan/<folder>/formal/{runs.jsonl,coverage.json}, model/coverage.md Results,
//                and the plan counts of each model plan and its same-key partner
//   formal-pbt   output/qa-formal/pbt/**/summary.json                          (formal-pbt-run/v1)
//   formal-base  <registryDir>/registry.json and each surface's backlog.md
// A bad file is quarantined with a reason, never a crash. outputRoot and registryDir are parameters: the
// caller resolves the primary checkout (collector/sources.mjs).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { receiptOf } from './files.mjs'
import { readPlanFolders } from './planRead.mjs'
import { readPbtRuns, readTlcRuns } from './recordsRead.mjs'
import { readBase } from './baseRead.mjs'

export const FORMAL_RECEIPTS = Object.freeze(['formal-tlc', 'formal-plans', 'formal-pbt', 'formal-base'])

export const readFormal = ({ outputRoot, registryDir, readAt = new Date().toISOString() }) => {
  const startedAt = new Date().toISOString()
  const roots = { models: join(outputRoot, 'qa-test-plan', 'models'), plans: join(outputRoot, 'qa-test-plan'), pbt: join(outputRoot, 'qa-formal', 'pbt') }
  const tlc = readTlcRuns(roots.models, readAt)
  const plans = readPlanFolders(roots.plans, readAt, outputRoot)
  const pbt = readPbtRuns(roots.pbt, readAt)
  const base = readBase(registryDir, readAt)
  const parts = [tlc, plans, pbt, base]
  const available = [existsSync(roots.models), existsSync(roots.plans), existsSync(roots.pbt), base.available]
  return {
    rows: parts.flatMap((p) => p.rows),
    quarantine: parts.flatMap((p) => p.quarantine),
    receipts: FORMAL_RECEIPTS.map((id, i) => receiptOf(id, available[i], parts[i], startedAt)),
    notes: { tlcRuns: tlc.itemsRead, planFolders: plans.itemsRead, pbtRuns: pbt.itemsRead, surfaces: base.itemsRead },
  }
}
