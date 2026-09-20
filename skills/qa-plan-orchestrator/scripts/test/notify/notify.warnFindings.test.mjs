// Stage 6: Phase 7 Feishu fail-closed on an unparseable promoted
// Change-impact findings table. Mocks HTTP clients and the wiki injector
// only — never notify.mjs or the card builders.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderFindings } from '../../lib/changeImpact/renderFindings.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const PUBLICATION_FIXTURE_PLAN = readFileSync(
  join(TEST_DIR, '..', 'fixtures', 'publication', 'qa_plan_final.md'), 'utf8',
)

const postAdaptiveCard = vi.fn(async () => ({ ok: true }))
const sendInteractiveCard = vi.fn(async () => ({ ok: true }))
const createFeishuClient = vi.fn(() => ({}))

vi.mock('../../../../../lib/teams/client.mjs', () => ({ postAdaptiveCard }))
vi.mock('../../../../../lib/feishu/client.mjs', () => ({ createFeishuClient, sendInteractiveCard }))
vi.mock('../../../../strategy-knowledge/scripts/lib/compile/knowledgeInjector.mjs', () => ({
  injectKnowledge: vi.fn().mockResolvedValue({ compiled: false, reason: 'no-files-collected' }),
}))

const { runPhase7 } = await import('../../lib/final/phase7Finalization.mjs')

const FEATURE_ID = 'TEST-PHASE7-WARN-1'

const WARN_ROWS = [
  {
    change_id: 'PR-9999',
    kind: 'named-coordinate-drop',
    subject: 'Library-Report/authoring',
    mint: 'surfaces',
    state: 'open',
    status: 'warn',
    covers: '—',
    reason: 'unmet',
  },
  {
    change_id: 'PR-9999',
    kind: 'unexercised-fallback',
    subject: 'pause mode still returns before that branch',
    mint: 'fallbacks',
    state: 'open',
    status: 'warn',
    covers: '—',
    reason: 'unmet',
  },
]

function seedRunDir({ planSuffix, generator = 'simplified' } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-phase7-warn-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), `${PUBLICATION_FIXTURE_PLAN}\n\n${planSuffix}`)
  writeFileSync(join(runDir, 'context', `request_fulfillment_${FEATURE_ID}.json`), JSON.stringify({ requirements: [] }))
  writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), '# Jira Issue\n\nSummary: test fixture\n')
  writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [] }))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: FEATURE_ID,
    primary_feature_id: FEATURE_ID,
    run_key: 'test-run-phase7-warn',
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
    capability_draft_pending_review: null,
    generator,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'test-run-phase7-warn',
    generator,
    wiki_knowledge_slugs: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))
  return runDir
}

async function withRunDir(options, fn) {
  const runDir = seedRunDir(options)
  const shardDir = mkdtempSync(join(tmpdir(), 'fqpo-phase7-warn-shard-'))
  vi.stubEnv('FQPO_PARITY_MAP_DIR', shardDir)
  vi.stubEnv('KNOWLEDGE_DIR', resolve(shardDir, 'knowledge'))
  vi.stubEnv('FEISHU_APP_ID', 'test-app-id')
  vi.stubEnv('FEISHU_APP_SECRET', 'test-app-secret')
  vi.stubEnv('FEISHU_CHAT_ID', 'test-chat-id')
  vi.stubEnv('TEAMS_WEBHOOK_URL', 'https://example.com/webhook')
  try { return await fn(runDir) } finally {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(shardDir, { recursive: true, force: true })
  }
}

afterEach(() => {
  vi.clearAllMocks()
  sendInteractiveCard.mockResolvedValue({ ok: true })
  postAdaptiveCard.mockResolvedValue({ ok: true })
  createFeishuClient.mockReturnValue({})
  vi.unstubAllEnvs()
})

describe('Phase 7 Change-impact findings warn notify', () => {
  it('does not send a Feishu card when the promoted table is unparseable; writes notification_pending; keeps the plan', async () => {
    await withRunDir({ planSuffix: '## Change-impact findings\n\n| nope |\n' }, async (runDir) => {
      await expect(runPhase7(FEATURE_ID, runDir, false)).resolves.toBeUndefined()
      expect(sendInteractiveCard).not.toHaveBeenCalled()
      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      expect(run.notification_pending).toMatchObject({ channel: 'feishu' })
      expect(run.notification_pending).toHaveProperty('type')
      expect(typeof run.notification_pending.error).toBe('string')
      expect(run.notification_pending.error).toMatch(/missing or unparseable/)
      expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
    })
  })

  it('persists AUTH_FAILURE on notification_pending when Feishu token mint fails and still finalizes', async () => {
    sendInteractiveCard.mockRejectedValue(Object.assign(
      new Error("Cannot destructure property 'tenant_access_token' of 'undefined' as it is undefined."),
      { type: 'AUTH_FAILURE' },
    ))
    await withRunDir({ planSuffix: renderFindings(WARN_ROWS) }, async (runDir) => {
      await expect(runPhase7(FEATURE_ID, runDir, false)).resolves.toBeUndefined()
      expect(sendInteractiveCard).toHaveBeenCalled()
      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      expect(run.notification_pending).toMatchObject({ channel: 'feishu', type: 'AUTH_FAILURE' })
      expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
    })
  })

  it('persists SEND_FAILURE on notification_pending when Feishu card send fails and still finalizes', async () => {
    sendInteractiveCard.mockRejectedValue(Object.assign(
      new Error('Request failed with status code 400'),
      { type: 'SEND_FAILURE' },
    ))
    await withRunDir({ planSuffix: renderFindings(WARN_ROWS) }, async (runDir) => {
      await expect(runPhase7(FEATURE_ID, runDir, false)).resolves.toBeUndefined()
      expect(sendInteractiveCard).toHaveBeenCalled()
      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      expect(run.notification_pending).toMatchObject({ channel: 'feishu', type: 'SEND_FAILURE' })
      expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(true)
    })
  })

  it('passes runDir into notifyTeams so Teams gets the same warn list', async () => {
    vi.stubEnv('NOTIFY_TEAMS', 'true')
    await withRunDir({ planSuffix: renderFindings(WARN_ROWS) }, async (runDir) => {
      await runPhase7(FEATURE_ID, runDir, false)
      expect(sendInteractiveCard).toHaveBeenCalledTimes(1)
      expect(postAdaptiveCard).toHaveBeenCalledTimes(1)
      const feishuText = JSON.stringify(sendInteractiveCard.mock.calls[0][2])
      const teamsText = JSON.stringify(postAdaptiveCard.mock.calls[0][1])
      for (const payload of [feishuText, teamsText]) {
        expect(payload).toContain('2 unmet on open PRs')
        expect(payload).toContain('PR-9999 · named-coordinate-drop · Library-Report/authoring')
        expect(payload).toContain('PR-9999 · unexercised-fallback · pause mode still returns before that branch')
      }
    })
  })
})
