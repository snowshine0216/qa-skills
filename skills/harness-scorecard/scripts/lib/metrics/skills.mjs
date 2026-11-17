// Individual skill-call metrics: verify, plan, run, author, escapes (METRICS-CATALOG §3). Pure.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'

const VERIFY_WINDOW_DAYS = 30
const ageDays = (date, asOf) => (Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000
const tri = (value) => (value === null || value === undefined ? null : Boolean(value))

const metric = (id, lane, toUnits) => (rows, ctx) => buildResult(catalogEntry(id), toUnits(byLane(rows, lane), ctx), ctx)
const kind = (rows, k) => rows.filter((r) => r.facts.kind === k)

const PLAN_STATUS = { approved: true, abandoned: false }
const RUN_OUTCOME = { found: true, missed: false, misclassified: false }

export const SKILL_METRICS = Object.freeze({
  // A verdict is a pass or a fail; a block fell back to a person (SPEC-verify-labels).
  'verify.decided': metric('verify.decided', 'verify', (rows) =>
    rows.filter((r) => r.facts.label).map((r) => unit(r, r.facts.label !== 'block'))),
  // The owner's word for the complement of verify.decided (SPEC-by-function §2).
  'verify.fallback': metric('verify.fallback', 'verify', (rows) =>
    rows.filter((r) => r.facts.label).map((r) => unit(r, r.facts.label === 'block'))),
  'verify.precision': metric('verify.precision', 'verify', (rows, ctx) =>
    rows.filter((r) => r.facts.label === 'pass').map((r) => unit(r, ageDays(r.date, ctx.asOf) < VERIFY_WINDOW_DAYS ? null : !r.facts.reopened))),
  'verify.coverage': metric('verify.coverage', 'verify', (rows) =>
    rows.filter((r) => r.facts.eligible).map((r) => unit(r, Boolean(r.facts.label)))),

  'plan.approved': metric('plan.approved', 'plan-scenario', (rows) =>
    kind(rows, 'plan').map((r) => unit(r, PLAN_STATUS[r.facts.status] ?? null))),
  'plan.coverage.precision': metric('plan.coverage.precision', 'plan-scenario', (rows) =>
    kind(rows, 'scenario').filter((r) => r.facts.inDraft).map((r) => unit(r, r.facts.planApproved ? Boolean(r.facts.inApproved) : null))),
  'plan.coverage.recall': metric('plan.coverage.recall', 'plan-scenario', (rows) =>
    kind(rows, 'scenario').filter((r) => r.facts.planApproved && r.facts.inApproved).map((r) => unit(r, Boolean(r.facts.inDraft)))),

  'run.detection.precision': metric('run.detection.precision', 'run-finding', (rows) =>
    kind(rows, 'finding').map((r) => unit(r, r.facts.verdict ? ['real', 'duplicate'].includes(r.facts.verdict) : null))),
  'run.detection.recall-observed': metric('run.detection.recall-observed', 'run-finding', (rows) =>
    kind(rows, 'expected-defect').map((r) => unit(r, RUN_OUTCOME[r.facts.outcome] ?? null))),

  'author.merged': metric('author.merged', 'author-pr', (rows) => rows.map((r) => unit(r, tri(r.facts.merged)))),
  'author.first-ci-green': metric('author.first-ci-green', 'author-pr', (rows) =>
    rows.filter((r) => r.facts.merged === true).map((r) => unit(r, tri(r.facts.firstCiGreen)))),
  'author.contract-coverage': metric('author.contract-coverage', 'author-pr', (rows) =>
    rows.flatMap((r) => (r.facts.contract ?? []).map((c) => unit(r, Boolean(c.covered))))),

  'escape.rate': metric('escape.rate', 'escape', (rows) => rows.map((r) => unit(r, Boolean(r.facts.escape)))),
})
