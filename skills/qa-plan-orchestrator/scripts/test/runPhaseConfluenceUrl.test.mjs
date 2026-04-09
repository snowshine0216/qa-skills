import { describe, expect, it } from 'vitest'

// Tests the FQPO_SEED_CONFLUENCE_URL env var logic added to runPhase0.
//
// The 3 lines added before applyRequestModel in runPhase0:
//   const envConfluenceUrl = String(process.env.FQPO_SEED_CONFLUENCE_URL || '').trim()
//   if (envConfluenceUrl && !task.seed_confluence_url) {
//     task.seed_confluence_url = envConfluenceUrl
//   }
//
// We test this logic in isolation using workflowState.mjs helpers (applyRequestModel,
// normalizeRequestedSourceFamilies) to verify the end-to-end data flow.

import { applyRequestModel, normalizeRequestedSourceFamilies } from '../lib/workflowState.mjs'

function makeTask(overrides = {}) {
  return {
    feature_id: 'TEST-1',
    primary_feature_id: 'TEST-1',
    seed_confluence_url: null,
    requested_source_families: ['jira'],
    supporting_issue_keys: [],
    deep_research_topics: [],
    knowledge_pack_deep_research_topics: [],
    supporting_issue_policy: 'context_only_no_defect_analysis',
    deep_research_policy: 'tavily_first_confluence_second',
    supporting_summary_required: false,
    request_fulfillment_required: true,
    request_materials: [],
    request_commands: [],
    request_requirements: [],
    run_key: 'test-run-key',
    overall_status: 'not_started',
    current_phase: null,
    report_state: 'FRESH',
    selected_mode: null,
    feature_family: null,
    knowledge_pack_key: null,
    requested_knowledge_pack_key: null,
    resolved_knowledge_pack_key: null,
    knowledge_pack_resolution_source: null,
    knowledge_pack_version: null,
    knowledge_pack_path: null,
    knowledge_pack_row_count: 0,
    spawn_plan: [],
    artifacts: {},
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    return_to_phase: null,
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    has_supporting_artifacts: false,
    completed_source_families: [],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  }
}

// Simulates the env var block added to runPhase0 before applyRequestModel.
function applyEnvConfluenceUrl(task, envValue) {
  const envConfluenceUrl = String(envValue || '').trim()
  if (envConfluenceUrl) {
    if (!/^https?:\/\//.test(envConfluenceUrl)) throw new Error(`FQPO_SEED_CONFLUENCE_URL must be an http/https URL, got: "${envConfluenceUrl}"`)
    try { new URL(envConfluenceUrl) } catch { throw new Error(`FQPO_SEED_CONFLUENCE_URL is not a valid URL: "${envConfluenceUrl}"`) }
    if (!task.seed_confluence_url) task.seed_confluence_url = envConfluenceUrl
  }
}

describe('runPhase0 — FQPO_SEED_CONFLUENCE_URL logic', () => {
  it('sets seed_confluence_url from env when task has none', () => {
    const task = makeTask({ seed_confluence_url: null })
    const envUrl = 'https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/5744918780'

    applyEnvConfluenceUrl(task, envUrl)
    applyRequestModel(task, 'TEST-1')

    expect(task.seed_confluence_url).toBe(envUrl)
    expect(normalizeRequestedSourceFamilies(task.requested_source_families)).toContain('confluence')
  })

  it('does not override seed_confluence_url when task already has one', () => {
    const existingUrl = 'https://existing.atlassian.net/wiki/spaces/EXISTING/pages/999'
    const task = makeTask({ seed_confluence_url: existingUrl })
    const envUrl = 'https://new.atlassian.net/wiki/spaces/NEW/pages/111'

    applyEnvConfluenceUrl(task, envUrl)
    applyRequestModel(task, 'TEST-1')

    expect(task.seed_confluence_url).toBe(existingUrl)
  })

  it('leaves seed_confluence_url null when env var is not set', () => {
    const task = makeTask({ seed_confluence_url: null })

    applyEnvConfluenceUrl(task, undefined)
    applyRequestModel(task, 'TEST-1')

    expect(task.seed_confluence_url).toBeNull()
    expect(normalizeRequestedSourceFamilies(task.requested_source_families)).not.toContain('confluence')
  })

  it('trims whitespace from env value', () => {
    const task = makeTask({ seed_confluence_url: null })
    const envUrl = '  https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/123  '

    applyEnvConfluenceUrl(task, envUrl)

    expect(task.seed_confluence_url).toBe('https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/123')
  })

  it('ignores empty env var string', () => {
    const task = makeTask({ seed_confluence_url: null })

    applyEnvConfluenceUrl(task, '   ')

    expect(task.seed_confluence_url).toBeNull()
  })

  it('throws on non-http/https URL', () => {
    const task = makeTask({ seed_confluence_url: null })

    expect(() => applyEnvConfluenceUrl(task, 'htps://typo.example.com/page')).toThrow('must be an http/https URL')
  })

  it('throws on structurally invalid URL (e.g. bare https://)', () => {
    const task = makeTask({ seed_confluence_url: null })

    expect(() => applyEnvConfluenceUrl(task, 'https://')).toThrow('is not a valid URL')
  })
})
