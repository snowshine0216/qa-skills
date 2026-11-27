// Real-shaped inputs for the wdio_fix_run record tests: the trace records stamp.sh writes, the pr-link event
// record-pr writes (prLinkEvent), the fix_plan.json approval planApproval.mjs checks, and the session shape
// the qa-test-run record takes (usage already clipped to the stamp window).
import { authorizationDigest } from '../../lib/validation/planApproval.mjs'
import { parsePrUrl, prLinkEvent } from '../../lib/pr/prLinkEvent.mjs'

export const FOLDER = 'LibraryHomePage_WDIO'
export const RUN_DIR = `/repo/output/qa-wdio-fix-jobs/${FOLDER}`
export const T = (hms) => `2026-11-26T${hms}.000Z`
export const OPUS = 'claude-opus-5-5'

export const entry = (hms, input, output = 0, model = OPUS) =>
  ({ ts: T(hms), model, input, output, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
export const interval = (hms, ms) => ({ ts: T(hms), ms })

// stamp.sh qa_wdio_fix_trace: { schema_version, kind, ts, stage, lifecycle }.
export const stage = (hms, name, lifecycle) => ({ schema_version: 1, kind: 'stage', ts: T(hms), stage: name, lifecycle })
export const verb = (from, to, name, lifecycle = 'close') => [stage(from, name, 'open'), stage(to, name, lifecycle)]

const authorization = (revision) => ({
  config_path: '', source_revision: revision.repeat(40),
  spec_paths: ['tests/wdio/specs/library/home.spec.js'],
  declared_changes: [{ action: 'modify', path: 'tests/wdio/specs/library/home.spec.js' }],
  selected_cases: [{ id: 'TC00001_01', procedure: { steps: [{ action: 'open home', expected: 'probe item shown' }] } }],
})

export const DIGEST_1 = authorizationDigest(authorization('a'))
export const DIGEST_2 = authorizationDigest(authorization('b'))
export const short = (digest) => digest.slice('sha256:'.length, 'sha256:'.length + 8)

export const planWith = (digest, approvedAt) => ({
  version: 'qa-wdio-fix-plan/v1', authorization: authorization('a'),
  approval: {
    approved: true, approved_at: approvedAt, authorization_digest: digest,
    human_plan_sha256: `sha256:${'c'.repeat(64)}`, reuse_digest: `sha256:${'d'.repeat(64)}`,
  },
})
export const DRAFT_PLAN = { version: 'qa-wdio-fix-plan/v1', authorization: authorization('a') }

export const prEvent = (hms, number = 25302, tcs = ['TC00001_01', 'TC00002_02']) => prLinkEvent({
  pr: parsePrUrl(`https://github.com/mstr-kiai/web-dossier/pull/${number}`),
  subject: { job: FOLDER, build: 409, tcs }, now: T(hms),
})

export const session = (id, from, to, main, runtime = 'claude') => ({
  sessionId: id, runtime, startedAt: T(from), endedAt: T(to),
  usage: main === null ? null : { main, active: main.map((e) => ({ ts: e.ts, ms: 10_000 })), subagents: [] },
})

export const base = {
  folder: FOLDER, runDir: RUN_DIR, harnessVersion: '0.2.0', recordedAt: T('12:00:00'),
  evidence: ['work/fix_plan.json', 'trace.jsonl'], priorApprovals: [], prEvents: [], effort: [], traceRecords: [],
}
