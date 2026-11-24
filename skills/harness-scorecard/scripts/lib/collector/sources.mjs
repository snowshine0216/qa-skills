// Run every reader for one collect. I/O orchestration only: each reader runs inside a guard, so a
// failure becomes an `error` receipt for that source and never stops the others.
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFixJobs } from '../readers/skills/fixJobsIndex.mjs'
import { readSkillRuns } from '../readers/skills/skillRunsIndex.mjs'
import { readJira } from '../readers/jira/index.mjs'
import { featureInputs } from '../readers/jira/features.mjs'
import { readGitHub } from '../readers/github/index.mjs'
import { readUsage } from '../readers/usage/index.mjs'
import { readAreview } from '../readers/areview/index.mjs'
import { readFormal } from '../readers/formal/index.mjs'
import { githubInputs, recordedPrTargets } from './githubCache.mjs'
import { RECEIPT_IDS } from './families.mjs'

// The retired Grok bots are not a source any more (SPEC-verify-areview-cost §4.2, D6).
export const ALL_SOURCES = Object.freeze(['fixjobs', 'skills', 'jira', 'github', 'usage', 'areview', 'formal'])
const EMPTY = { rows: [], quarantine: [], receipts: [], notes: {} }

const guarded = async (source, fn, readAt) => {
  try {
    return { ...EMPTY, ...(await fn()) }
  } catch (error) {
    const receipts = RECEIPT_IDS[source].map((sourceId) => ({ sourceId, status: 'error', startedAt: readAt, finishedAt: new Date().toISOString(), itemsRead: 0, itemsExpected: null, quarantined: [], warnings: [], error: String(error.message).split('\n')[0] }))
    return { ...EMPTY, receipts }
  }
}

// Every defect needs merged-PR evidence: AI claims for defect.precision, the rest for the real
// defects a test run should have caught (run.detection).
const defectKeysOf = (rows) => rows.filter((r) => r.lane === 'defect').map((r) => r.id.slice('defect:'.length))

// Session stamps under output/ + each session's usage; readings are cached under the data dir.
const usageInputs = (ctx, output) => ({
  outputRoot: output, claudeProjectsRoot: ctx.claudeProjectsRoot ?? join(homedir(), '.claude', 'projects'),
  codexSessionsRoot: ctx.codexSessionsRoot ?? join(homedir(), '.codex', 'sessions'),
  cacheDir: join(ctx.paths.dir, 'cache', 'usage'), readAt: ctx.readAt,
})

export const formalInputs = (ctx, output) => ({
  outputRoot: output, registryDir: join(ctx.paths.root, 'skills', 'qa-test-plan', 'references', 'models'), readAt: ctx.readAt,
})

// ctx: { paths, readAt, asOf, sources: Set, seenKeys: [key], storedDefectKeys: [key], storedRows: [row], githubCache, claudeProjectsRoot?, codexSessionsRoot? }
// Jira runs after the skill readers so it can fetch the features their rows name (spec §4.8);
// the stored rows cover a collect that does not read `skills`.
export const runReaders = async (ctx) => {
  const on = (s) => ctx.sources.has(s)
  const output = join(ctx.paths.root, 'output')
  const fixjobs = on('fixjobs') ? await guarded('fixjobs', () => readFixJobs({ root: join(output, 'qa-wdio-fix-jobs'), readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const skills = on('skills') ? await guarded('skills', () => readSkillRuns({ outputRoot: output, readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const features = featureInputs(skills.rows, ctx.storedRows)
  const jira = on('jira') ? await guarded('jira', () => readJira({ readAt: ctx.readAt, seenKeys: ctx.seenKeys, features }), ctx.readAt) : EMPTY
  const defectKeys = [...new Set([...defectKeysOf(jira.rows), ...ctx.storedDefectKeys])].sort()
  const github = on('github') ? await guarded('github', () => readGitHub({ readAt: ctx.readAt, defectKeys, ...githubInputs(ctx.githubCache, ctx.asOf, recordedPrTargets([...(skills.rows ?? []), ...ctx.storedRows])) }), ctx.readAt) : EMPTY
  const usage = on('usage') ? await guarded('usage', () => readUsage(usageInputs(ctx, output)), ctx.readAt) : EMPTY
  // automation-review runs live under the primary checkout's output/ (the scorecard's own data root).
  const areview = on('areview') ? await guarded('areview', () => readAreview({ dataRoot: ctx.paths.root, readAt: ctx.readAt }), ctx.readAt) : EMPTY
  // Formal records (SPEC-scorecard-formal-tab §1): plan and PBT output, and the base registry and
  // backlogs of the primary checkout's qa-test-plan skill.
  const formal = on('formal') ? await guarded('formal', () => readFormal(formalInputs(ctx, output)), ctx.readAt) : EMPTY
  const parts = [fixjobs, skills, jira, github, usage, areview, formal]
  return {
    rows: parts.flatMap((p) => p.rows ?? []),
    quarantine: parts.flatMap((p) => p.quarantine ?? []),
    receipts: parts.flatMap((p) => p.receipts ?? []),
    notes: { fixjobs: fixjobs.notes, skills: skills.notes, jira: jira.notes, github: github.notes, usage: usage.notes, areview: areview.notes, formal: formal.notes },
    runs: skills.notes?.runs ?? null,
    seenObservations: jira.seenKeys ?? [],
    prs: github.prs ?? [],
    defectEvidence: github.defectEvidence ?? {},
  }
}
