// Run every reader for one collect. I/O orchestration only: each reader runs inside a guard, so a
// failure becomes an `error` receipt for that source and never stops the others.
import { join } from 'node:path'
import { readGrok } from '../readers/grok/index.mjs'
import { readFixJobs } from '../readers/skills/fixJobsIndex.mjs'
import { readSkillRuns } from '../readers/skills/skillRunsIndex.mjs'
import { readJira } from '../readers/jira/index.mjs'
import { readGitHub } from '../readers/github/index.mjs'
import { githubInputs } from './githubCache.mjs'

export const ALL_SOURCES = Object.freeze(['grok', 'fixjobs', 'skills', 'jira', 'github'])
const RECEIPT_IDS = {
  grok: ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts'], fixjobs: ['qa-wdio-fix-jobs'],
  skills: ['qa-test-plan', 'qa-test-run', 'qa-wdio-author'], jira: ['jira'], github: ['github'],
}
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

// ctx: { paths, qaRuns, readAt, asOf, sources: Set, seenKeys: [key], storedDefectKeys: [key], githubCache }
export const runReaders = async (ctx) => {
  const on = (s) => ctx.sources.has(s)
  const output = join(ctx.paths.root, 'output')
  const grok = on('grok') ? await guarded('grok', () => readGrok({ root: ctx.qaRuns, extractRoot: ctx.paths.extracted, readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const fixjobs = on('fixjobs') ? await guarded('fixjobs', () => readFixJobs({ root: join(output, 'qa-wdio-fix-jobs'), readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const skills = on('skills') ? await guarded('skills', () => readSkillRuns({ outputRoot: output, readAt: ctx.readAt }), ctx.readAt) : EMPTY
  const jira = on('jira') ? await guarded('jira', () => readJira({ readAt: ctx.readAt, seenKeys: ctx.seenKeys }), ctx.readAt) : EMPTY
  const defectKeys = [...new Set([...defectKeysOf(jira.rows), ...ctx.storedDefectKeys])].sort()
  const github = on('github') ? await guarded('github', () => readGitHub({ readAt: ctx.readAt, defectKeys, ...githubInputs(ctx.githubCache, ctx.asOf) }), ctx.readAt) : EMPTY
  const parts = [grok, fixjobs, skills, jira, github]
  return {
    rows: parts.flatMap((p) => p.rows ?? []),
    quarantine: parts.flatMap((p) => p.quarantine ?? []),
    receipts: parts.flatMap((p) => p.receipts ?? []),
    notes: { grok: grok.notes, fixjobs: fixjobs.notes, skills: skills.notes, jira: jira.notes, github: github.notes },
    jiraKeyCandidates: grok.jiraKeyCandidates ?? [],
    runs: skills.notes?.runs ?? null,
    seenObservations: jira.seenKeys ?? [],
    prs: github.prs ?? [],
    defectEvidence: github.defectEvidence ?? {},
  }
}
