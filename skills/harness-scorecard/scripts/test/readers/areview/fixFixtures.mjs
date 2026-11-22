// Test fixtures: automation-review fix folders (handoff/fix/<slug>/) shaped like the two real
// 2026-11-21 fixes (failed: local run red; failed: CI rerun not possible), plus synthetic draft-pr
// and proposal-only cases. Each fixture is { runId, slug, caseId, files, result, packet }: `files`
// maps a path inside the fix folder to its JSON, `result` is <slug>.result.json, `packet` <slug>.json.
import { slug as slugOf } from '../../../../../../lib/qa-review/index.mjs'

const plan = (caseId, tc, approvedAt, extra = {}) => ({
  version: 'qa-wdio-fix-plan/v1',
  authorization: {
    source_revision: '18613c96cf64e385c53395ff0d129b2c85929a09',
    spec_paths: ['tests/wdio/specs/regression/a.spec.js'], config_path: '',
    declared_changes: [{ path: 'tests/wdio/specs/regression/a.spec.js', action: 'modify' }],
    selected_cases: [{ id: tc, procedure: { steps: [{ action: 'Open it', expected: 'It opens' }] } }],
  },
  proposals: [],
  approval: { mode: 'approved-draft', areview_run: '/abs/run', case_id: caseId, approved_at: approvedAt },
  ...extra,
})

const scan = (flags = 'none', findings = []) => ({
  ok: true, base: '18613c96', safetyScan: { kind: 'safety-scan', candidateRevision: 'e7a4738f', flags, scannerVersion: 'diff-scan/2', patchDigest: 'sha256:0e' }, findings,
})

const localRuns = (greens, at) => ({
  candidateRevision: 'e7a4738f', sandboxed: true, at, green: greens.every(Boolean),
  runs: greens.map((green, i) => ({ n: i + 1, exitCode: green ? 0 : 1, green, reason: green ? 'local-green' : 'WDIO exited 1', log: `work/local-run-${i + 1}.log` })),
})

const PROPOSAL = Object.freeze({ kind: 'assertion', summary: 'Also assert that the Create New menu offers no Dashboard item. Not made: an added assertion needs its own approval.' })

const fixture = (runId, job, tc, { files, result = null, packet = true }) => {
  const caseId = `${runId}:wdio-jenkins:${job}:${tc}`
  const slug = slugOf(caseId)
  return {
    runId, slug, caseId, result,
    packet: packet ? { apiVersion: 'qa-review/v1', kind: 'HandoffPacket', runId, target: 'fix', caseIds: [caseId], representative: caseId, mode: 'approved-draft' } : null,
    files: typeof files === 'function' ? files(caseId, tc) : files,
  }
}

const started = (caseId, startedAt) => ({ caseId, startedAt, manifest: '/abs/manifest.json' })

/** reporteditor 2026-11-21-2 TC97485_18: candidate made, local headless run 1 red. */
export const failedLocalRed = () => fixture('reporteditor:2026-11-21-2', 'LibraryWeb_Report_UndoRedo', 'TC97485_18', {
  files: (caseId, tc) => ({
    'fix-session.json': started(caseId, '2026-11-21T13:37:31Z'),
    'work/fix_plan.json': plan(caseId, tc, '2026-11-21T13:01:27Z'),
    'work/worktree.json': { base: 'origin/m2021', branch: 'areview/reporteditor/LibraryWeb_Report_UndoRedo-TC97485_18', at: '2026-11-21T13:38:06.510Z' },
    'work/candidate.json': { status: 'candidate', proposals: [], candidateRevision: 'e7a4738f' },
    'work/safety_scan.json': scan(),
    'work/local_runs.json': localRuns([false], '2026-11-21T15:02:20.681Z'),
  }),
  result: {
    status: 'failed', reason: 'local headless run 1 red: WDIO exited 1 (logs work/local-run-1.log)', at: '2026-11-21T14:45:00Z',
    plan: 'handoff/fix/reporteditor_2026-11-21-2_wdio-jenkins_LibraryWeb_Report_UndoRedo_TC97485_18/work/fix_plan.json', proposals: [],
  },
})

/** afternoon 2026-11-21-2 TC90192_04: three local runs green, draft gate ready, publish failed (no CI rerun). No packet file. */
export const failedCiRerun = () => fixture('afternoon:2026-11-21-2', 'LibraryWeb_CustomApp_GranularControl_Pipeline', 'TC90192_04', {
  packet: false,
  files: (caseId, tc) => ({
    'fix-session.json': started(caseId, '2026-11-21T15:15:20Z'),
    'work/fix_plan.json': plan(caseId, tc, '2026-11-21T15:15:20Z', { proposals: [PROPOSAL] }),
    'work/worktree.json': { base: 'origin/m2021', at: '2026-11-21T15:15:51.982Z' },
    'work/candidate.json': { status: 'candidate', proposals: [PROPOSAL], candidateRevision: '377955c9' },
    'work/safety_scan.json': scan(),
    'work/local_runs.json': localRuns([true, true, true], '2026-11-21T15:25:31.653Z'),
    'work/draft_gate.json': { status: 'ready', proposals: [PROPOSAL], evidence: ['work/local-run-1.log'], candidateRevision: '377955c9', at: '2026-11-21T15:25:41.892Z' },
    'work/publish.json': { ok: false, status: 'failed', reason: 'CI rerun not possible: job LibraryWeb_CustomApp_GranularControl_Pipeline unreadable (fetch failed)', repo: 'web-dossier', proposals: [PROPOSAL], at: '2026-11-21T15:25:47.000Z' },
  }),
  result: {
    status: 'failed', reason: 'publish: CI rerun not possible: job LibraryWeb_CustomApp_GranularControl_Pipeline unreadable (fetch failed)',
    at: '2026-11-21T15:25:47Z', plan: 'handoff/fix/x/work/fix_plan.json', proposals: [PROPOSAL],
  },
})

export const PR_URL = 'https://github.com/mstr-kiai/web-dossier/pull/25300'

/** Synthetic: a draft PR opened; the plan lists the spec and one assertion change; the scan flags two risky changes. */
export const draftPr = () => fixture('afternoon:2026-11-22', 'LibraryHomePage_WDIO', 'TC99187_04', {
  files: (caseId, tc) => ({
    'fix-session.json': started(caseId, '2026-11-22T09:00:00Z'),
    'work/fix_plan.json': plan(caseId, tc, '2026-11-22T08:55:00Z', { assertion_changes: [{ path: 'tests/wdio/specs/regression/a.spec.js' }] }),
    'work/candidate.json': { status: 'candidate', proposals: [], candidateRevision: 'abc' },
    'work/safety_scan.json': scan(['assertion_loosened', 'timeout_increased'], [
      { flag: 'assertion_loosened', path: 'tests/wdio/specs/regression/a.spec.js' },
      { flag: 'timeout_increased', path: 'tests/wdio/pageObjects/Other.js' },
    ]),
    'work/local_runs.json': localRuns([true, true, true], '2026-11-22T09:30:00Z'),
    'work/draft_gate.json': { status: 'ready', proposals: [], at: '2026-11-22T09:31:00Z' },
    'work/publish.json': { ok: true, status: 'draft-pr', pr: PR_URL, draft: true, at: '2026-11-22T09:32:00Z' },
  }),
  result: { status: 'draft-pr', pr: PR_URL, at: '2026-11-22T09:33:00Z' },
})

/** The fix-opened outcome `run.sh fix-record` appends for a draft PR (skills/automation-review/scripts/lib/fix/compose.mjs). */
export const fixOpened = (caseId, pr = PR_URL, observedAt = '2026-11-22T09:33:00Z') => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: caseId.split(':').slice(2).join(':'), settles: caseId, event: 'fix-opened',
  value: { pr, branch: 'areview/afternoon/x', repo: 'web-dossier', specs: ['tests/wdio/specs/regression/a.spec.js'], proposals: [], draft: true },
  observedAt, source: { kind: 'areview-fix', ref: 'claude:s1' },
})

/** Synthetic: the agent made no code change, only proposals (fix-record --status proposal-only). */
export const proposalOnly = () => fixture('reporteditor:2026-11-22', 'LibraryWeb_Report_Sort', 'TC85322', {
  files: (caseId, tc) => ({
    'fix-session.json': started(caseId, '2026-11-22T10:00:00Z'),
    'work/fix_plan.json': plan(caseId, tc, '2026-11-22T09:58:00Z', { proposals: [PROPOSAL] }),
  }),
  result: { status: 'proposal-only', reason: 'the only fix is an added assertion, which needs its own approval', at: '2026-11-22T10:20:00Z', plan: 'handoff/fix/x/work/fix_plan.json', proposals: [PROPOSAL] },
})

/** Synthetic: a fix started (session file, worktree) with no result yet. */
export const openFix = () => fixture('afternoon:2026-11-22', 'DossierAuthoring_WDIO', 'BCIN-152_01', {
  files: (caseId) => ({ 'fix-session.json': started(caseId, '2026-11-22T11:00:00Z'), 'work/worktree.json': { at: '2026-11-22T11:00:30.000Z' } }),
})

export { PROPOSAL, plan, scan }
