// Run every reader for one collect. I/O orchestration only: each reader runs inside a guard, so a
// failure becomes an `error` receipt for that source and never stops the others.
import { join } from 'node:path'
import { readFixJobs } from '../readers/skills/fixJobsIndex.mjs'
import { readSkillRuns } from '../readers/skills/skillRunsIndex.mjs'
import { readJira } from '../readers/jira/index.mjs'
import { featureInputs } from '../readers/jira/features.mjs'
import { readGitHub } from '../readers/github/index.mjs'
import { readUsage } from '../readers/usage/index.mjs'
import { readAreview } from '../readers/areview/index.mjs'
import { readFormal } from '../readers/formal/index.mjs'
import { readTaskMetricRows } from '../readers/taskmetrics/index.mjs'
import { readDelivery } from '../readers/delivery/index.mjs'
import { deliveryPlan } from '../readers/delivery/plan.mjs'
import { testedFeatures } from '../metrics/escapeRate.mjs'
import { githubInputs, recordedPrTargets } from './githubCache.mjs'
import { RECEIPT_IDS } from './families.mjs'

// The retired Grok bots are not a source any more (SPEC-verify-areview-cost §4.2, D6).
// `delivery` runs last, after `skills`: aiTested needs the plan and run lanes.
export const ALL_SOURCES = Object.freeze(['fixjobs', 'skills', 'jira', 'github', 'usage', 'areview', 'formal', 'taskmetrics', 'delivery'])
const EMPTY = { rows: [], quarantine: [], receipts: [], notes: {} }

// receiptIds: the receipts a failure stands for; delivery names one per release it meant to read.
const guarded = async (source, fn, readAt, receiptIds = RECEIPT_IDS[source]) => {
  try {
    return { ...EMPTY, ...(await fn()) }
  } catch (error) {
    const receipts = receiptIds.map((sourceId) => ({ sourceId, status: 'error', startedAt: readAt, finishedAt: new Date().toISOString(), itemsRead: 0, itemsExpected: null, quarantined: [], warnings: [], error: String(error.message).split('\n')[0] }))
    return { ...EMPTY, receipts }
  }
}

// Every defect needs merged-PR evidence: AI claims for defect.precision, the rest for the real
// defects a test run should have caught (run.detection).
const defectKeysOf = (rows) => rows.filter((r) => r.lane === 'defect').map((r) => r.id.slice('defect:'.length))

// The usage source reads the session stamps under output/ only (SPEC-records-only, T41).
const usageInputs = (output) => ({ outputRoot: output })

export const formalInputs = (ctx, output) => ({
  outputRoot: output, registryDir: join(ctx.paths.root, 'skills', 'qa-test-plan', 'references', 'models'), readAt: ctx.readAt,
})

// The delivery source (SPEC-feature-delivery §3): the plan picks the tracked releases that are not
// frozen; aiTested = the features the plan / run lanes worked on, fresh rows plus stored rows. The stored
// delivery-pr rows let a partial GitHub read keep the PR rows of keys it did not search.
const runDelivery = (ctx, skillRows) => {
  const { inputs, only = null, refresh = false, jira = {}, gh = {}, cachePath = null } = ctx.delivery
  const plan = deliveryPlan({ inputs, only, refresh, storedRows: ctx.storedRows, asOf: ctx.asOf })
  const tested = testedFeatures([...skillRows, ...ctx.storedRows])
  // T6: customer-defect-analysis outputs live under the primary checkout's output/ (the data root).
  const causationRoot = join(ctx.paths.root, 'output', 'customer-defect-analysis')
  const read = () => readDelivery({ plan, config: inputs.config, tested, readAt: ctx.readAt, ...jira, gh, cachePath, storedRows: ctx.storedRows, causationRoot })
  return guarded('delivery', read, ctx.readAt, plan.receiptIds)
}

// ctx.progress (optional): (event) => void — a `source` event as each reader starts, and the github reader's
// `step` events (collector/progress.mjs). Absent: no progress.
// ctx: { paths, readAt, asOf, sources: Set, seenKeys: [key], storedDefectKeys: [key], storedRows: [row], githubCache,
//   delivery?: { inputs, only, refresh, jira: { scriptPath?, run? }, gh: { run?, now?, sleep? }, cachePath } }
// Jira runs after the skill readers so it can fetch the features their rows name (spec §4.8);
// the stored rows cover a collect that does not read `skills`.
export const runReaders = async (ctx) => {
  const progress = ctx.progress ?? (() => {})
  const on = (s) => {
    if (!ctx.sources.has(s)) return false
    progress({ type: 'source', source: s })
    return true
  }
  const githubStep = (p) => progress({ type: 'step', source: 'github', ...p })
  const output = join(ctx.paths.root, 'output')
  const fixjobs = on('fixjobs') ? await guarded('fixjobs', () => readFixJobs({ root: join(output, 'qa-wdio-fix-jobs'), readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const skills = on('skills') ? await guarded('skills', () => readSkillRuns({ outputRoot: output, readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const features = featureInputs(skills.rows, ctx.storedRows)
  const jira = on('jira') ? await guarded('jira', () => readJira({ readAt: ctx.readAt, seenKeys: ctx.seenKeys, features }), ctx.readAt) : EMPTY
  const defectKeys = [...new Set([...defectKeysOf(jira.rows), ...ctx.storedDefectKeys])].sort()
  const github = on('github') ? await guarded('github', () => readGitHub({ readAt: ctx.readAt, defectKeys, ...githubInputs(ctx.githubCache, ctx.asOf, recordedPrTargets([...(skills.rows ?? []), ...ctx.storedRows])), onProgress: githubStep }), ctx.readAt) : EMPTY
  const usage = on('usage') ? await guarded('usage', () => readUsage(usageInputs(output)), ctx.readAt) : EMPTY
  // automation-review runs live under the primary checkout's output/ (the scorecard's own data root).
  const areview = on('areview') ? await guarded('areview', () => readAreview({ dataRoot: ctx.paths.root, readAt: ctx.readAt }), ctx.readAt) : EMPTY
  // Formal records (SPEC-scorecard-formal-tab §1): plan and PBT output, and the base registry and
  // backlogs of the primary checkout's qa-test-plan skill.
  const formal = on('formal') ? await guarded('formal', () => readFormal(formalInputs(ctx, output)), ctx.readAt) : EMPTY
  // Task-metrics files (qa-task-metrics/v1) under the primary checkout's output/ (SPEC D6).
  const taskmetrics = on('taskmetrics') ? await guarded('taskmetrics', () => readTaskMetricRows({ mainRoot: ctx.paths.root, readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const delivery = on('delivery') ? await runDelivery(ctx, skills.rows ?? []) : EMPTY
  const parts = [fixjobs, skills, jira, github, usage, areview, formal, taskmetrics, delivery]
  return {
    rows: parts.flatMap((p) => p.rows ?? []),
    quarantine: parts.flatMap((p) => p.quarantine ?? []),
    receipts: parts.flatMap((p) => p.receipts ?? []),
    notes: { fixjobs: fixjobs.notes, skills: skills.notes, jira: jira.notes, github: github.notes, usage: usage.notes, areview: areview.notes, formal: formal.notes, taskmetrics: taskmetrics.notes, delivery: delivery.notes },
    runs: skills.notes?.runs ?? null,
    seenObservations: jira.seenKeys ?? [],
    prs: github.prs ?? [],
    defectEvidence: github.defectEvidence ?? {},
  }
}
