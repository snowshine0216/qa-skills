// S4: the two shape-C sites in phase7 — `catch (error) { console.log(...) }`.
//
// These print, so S3's tee already persists them to logs/phase7-r<n>.log. What
// they do not do is leave a RECORD: the S6 reducer reads trace.jsonl, so a
// finalization that lost the capability-draft promote or the Teams card was
// indistinguishable there from one that never had either to do.
//
// notify.mjs is mocked because it is a true external I/O boundary (a Teams
// webhook). That is not only the CLAUDE.md rule — it is a safety requirement:
// the only way to make the real notifyTeams throw is to run it outside
// --dry-run, and this repo's .env may hold a live TEAMS_WEBHOOK_URL, so a test
// that forced the real client to fail could post to the team's channel.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const PUBLICATION_FIXTURE_PLAN = readFileSync(
  join(TEST_DIR, '..', 'fixtures', 'publication', 'qa_plan_final.md'), 'utf8',
)

vi.mock('../../lib/notify/notify.mjs', () => ({
  notifyFeishu: vi.fn().mockResolvedValue(undefined),
  notifyTeams: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../../lib/capability/capabilityDraftReview.mjs', () => ({
  finalizeConsumedDraftReview: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs', () => ({
  injectKnowledge: vi.fn().mockResolvedValue({ compiled: false, reason: 'no-files-collected' }),
}))

const { runPhase7, CAPABILITY_DRAFT_REVIEW_STEP, TEAMS_NOTIFY_STEP } =
  await import('../../lib/final/phase7Finalization.mjs')
const { notifyTeams } = await import('../../lib/notify/notify.mjs')
const { finalizeConsumedDraftReview } = await import('../../lib/capability/capabilityDraftReview.mjs')

const FEATURE_ID = 'TEST-PHASE7-TRACE-1'

function seedRunDir({ pendingReview = null } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-phase7-trace-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), PUBLICATION_FIXTURE_PLAN)
  writeFileSync(join(runDir, 'context', `request_fulfillment_${FEATURE_ID}.json`), JSON.stringify({ requirements: [] }))
  writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), '# Jira Issue\n\nSummary: test fixture\n')
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [] }))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: FEATURE_ID,
    primary_feature_id: FEATURE_ID,
    run_key: 'test-run-phase7-trace',
    overall_status: 'in_progress',
    current_phase: 'phase_6_quality_refactor',
    report_state: 'CONTEXT_ONLY',
    selected_mode: 'auto',
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    deep_research_topics: [],
    supporting_issue_keys: [],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    feature_type: 'net-new',
    legacy_reference: null,
    capability_applicability: 'not-applicable',
    capability_draft_pending_review: pendingReview,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'test-run-phase7-trace',
    wiki_knowledge_slugs: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))
  return runDir
}

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const stepNamed = (runDir, name) => readTrace(runDir).filter((r) => r.kind === 'step' && r.name === name)

async function withRunDir(options, fn) {
  const runDir = seedRunDir(options)
  const shardDir = mkdtempSync(join(tmpdir(), 'fqpo-phase7-shard-'))
  vi.stubEnv('FQPO_PARITY_MAP_DIR', shardDir)
  vi.stubEnv('KNOWLEDGE_DIR', resolve(shardDir, 'knowledge'))
  try { return await fn(runDir) } finally {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(shardDir, { recursive: true, force: true })
  }
}

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

describe('phase7 finalization hooks — the console.log-only catches are now records', () => {
  it('a Teams notify failure leaves a failed step naming the error', async () => {
    vi.stubEnv('NOTIFY_TEAMS', 'true')
    notifyTeams.mockRejectedValueOnce(new Error('webhookUrl is required'))

    await withRunDir({}, async (runDir) => {
      await runPhase7(FEATURE_ID, runDir, true)

      const [record] = stepNamed(runDir, TEAMS_NOTIFY_STEP)
      expect(validateRecord(record)).toEqual([])
      expect(record).toMatchObject({ stage: 'phase7', status: 'failed' })
      expect(record.reason).toContain('webhookUrl is required')
    })
  })

  it('a capability-draft-review hook failure leaves its own failed step', async () => {
    finalizeConsumedDraftReview.mockRejectedValueOnce(new Error('knowledge dir unwritable'))

    await withRunDir({ pendingReview: { slug: 'capability-matrix-sort-ab12' } }, async (runDir) => {
      await runPhase7(FEATURE_ID, runDir, true)

      const [record] = stepNamed(runDir, CAPABILITY_DRAFT_REVIEW_STEP)
      expect(record).toMatchObject({ stage: 'phase7', status: 'failed' })
      expect(record.reason).toContain('knowledge dir unwritable')
    })
  })

  it('finalization still SUCCEEDS through both failures — the hooks stay non-fatal', async () => {
    vi.stubEnv('NOTIFY_TEAMS', 'true')
    notifyTeams.mockRejectedValueOnce(new Error('boom'))
    finalizeConsumedDraftReview.mockRejectedValueOnce(new Error('boom'))

    await withRunDir({ pendingReview: { slug: 'x' } }, async (runDir) => {
      await expect(runPhase7(FEATURE_ID, runDir, true)).resolves.toBeUndefined()
      expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
      expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).overall_status).toBe('completed')
    })
  })

  it('writes NO step on the success path — a working hook is not a finding', async () => {
    vi.stubEnv('NOTIFY_TEAMS', 'true')

    await withRunDir({ pendingReview: { slug: 'x' } }, async (runDir) => {
      await runPhase7(FEATURE_ID, runDir, true)
      expect(stepNamed(runDir, TEAMS_NOTIFY_STEP)).toEqual([])
      expect(stepNamed(runDir, CAPABILITY_DRAFT_REVIEW_STEP)).toEqual([])
    })
  })
})
