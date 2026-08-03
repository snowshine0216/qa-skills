import { describe, expect, it } from 'vitest'

// Tests seed URL → source family injection for both Confluence and Figma in runPhase0.
//
// Confluence (FQPO_SEED_CONFLUENCE_URL):
//   applySeedConfluenceUrl(task, rawEnvValue) is exported from runPhase.mjs so
//   tests exercise the real production function, not a local copy. The function:
//     1. Trims the raw env value.
//     2. Validates scheme (must be http/https) and structure (new URL() must succeed).
//     3. Writes to task.seed_confluence_url only when it is currently falsy.
//
// Figma (FQPO_SEED_FIGMA_URL):
//   applyFigmaUrlSeed(task, figmaUrl) is exported from workflowState.mjs.
//   It writes to task.seed_figma_url only when it is currently falsy (idempotent on resume).
//
// In both cases, applyRequestModel (from workflowState.mjs) is called after to verify the
// end-to-end data flow:
//   seed_confluence_url set → 'confluence' added to requested_source_families
//   seed_figma_url set     → 'figma'      added to requested_source_families

import { applySeedConfluenceUrl } from '../lib/phase0/confluenceUrlSeed.mjs'
import { applyFigmaUrlSeed } from '../lib/workflowState/workflowStateDefaults.mjs'
import { applyRequestModel } from '../lib/workflowState/requestModel.mjs'
import { normalizeRequestedSourceFamilies } from '../lib/workflowState/runtimeInputNormalization.mjs'

function makeTask(overrides = {}) {
  return {
    feature_id: 'TEST-1',
    primary_feature_id: 'TEST-1',
    seed_confluence_url: null,
    seed_figma_url: null,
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

describe('runPhase0 — FQPO_SEED_CONFLUENCE_URL logic', () => {
  it('sets seed_confluence_url from env when task has none', () => {
    const task = makeTask({ seed_confluence_url: null })
    const envUrl = 'https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/5744918780'

    applySeedConfluenceUrl(task, envUrl)
    applyRequestModel(task, 'TEST-1')

    expect(task.seed_confluence_url).toBe(envUrl)
    expect(normalizeRequestedSourceFamilies(task.requested_source_families)).toContain('confluence')
  })

  it('does not override seed_confluence_url when task already has one', () => {
    const existingUrl = 'https://existing.atlassian.net/wiki/spaces/EXISTING/pages/999'
    const task = makeTask({ seed_confluence_url: existingUrl })
    const envUrl = 'https://new.atlassian.net/wiki/spaces/NEW/pages/111'

    applySeedConfluenceUrl(task, envUrl)
    applyRequestModel(task, 'TEST-1')

    expect(task.seed_confluence_url).toBe(existingUrl)
  })

  it('leaves seed_confluence_url null when env var is not set', () => {
    const task = makeTask({ seed_confluence_url: null })

    applySeedConfluenceUrl(task, undefined)
    applyRequestModel(task, 'TEST-1')

    expect(task.seed_confluence_url).toBeNull()
    expect(normalizeRequestedSourceFamilies(task.requested_source_families)).not.toContain('confluence')
  })

  it('trims whitespace from env value', () => {
    const task = makeTask({ seed_confluence_url: null })
    const envUrl = '  https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/123  '

    applySeedConfluenceUrl(task, envUrl)

    expect(task.seed_confluence_url).toBe('https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/123')
  })

  it('ignores empty env var string', () => {
    const task = makeTask({ seed_confluence_url: null })

    applySeedConfluenceUrl(task, '   ')

    expect(task.seed_confluence_url).toBeNull()
  })

  it('throws on non-http/https URL', () => {
    const task = makeTask({ seed_confluence_url: null })

    expect(() => applySeedConfluenceUrl(task, 'htps://typo.example.com/page')).toThrow('must be an http/https URL')
  })

  it('throws on structurally invalid URL (e.g. bare https://)', () => {
    const task = makeTask({ seed_confluence_url: null })

    expect(() => applySeedConfluenceUrl(task, 'https://')).toThrow('is not a valid URL')
  })
})

describe('runPhase0 — seed_figma_url → figma source family', () => {
  it('adds figma to requested_source_families when seed_figma_url is set', () => {
    const task = makeTask({ seed_figma_url: null })
    const figmaUrl = 'https://www.figma.com/design/D5Vum6gfWzk0XY5mogDxA0/test'

    const seeded = applyFigmaUrlSeed(task, figmaUrl)
    Object.assign(task, seeded)
    applyRequestModel(task, 'TEST-1')

    expect(normalizeRequestedSourceFamilies(task.requested_source_families)).toContain('figma')
  })

  it('does not add figma when seed_figma_url is null', () => {
    const task = makeTask({ seed_figma_url: null })

    applyRequestModel(task, 'TEST-1')

    expect(normalizeRequestedSourceFamilies(task.requested_source_families)).not.toContain('figma')
  })

  it('adds figma when a provided local-frame manifest replaces a live URL', () => {
    const task = makeTask({
      seed_figma_url: null,
      provided_figma_frames_manifest: 'context/figma_frames_manifest_TEST-1.json',
    })

    applyRequestModel(task, 'TEST-1')

    expect(normalizeRequestedSourceFamilies(task.requested_source_families)).toContain('figma')
  })

  it('does not duplicate figma if already present', () => {
    const task = makeTask({
      seed_figma_url: 'https://www.figma.com/design/abc/test',
      requested_source_families: ['jira', 'figma'],
    })

    applyRequestModel(task, 'TEST-1')

    const families = normalizeRequestedSourceFamilies(task.requested_source_families)
    expect(families.filter((f) => f === 'figma')).toHaveLength(1)
  })

  it('adds both confluence and figma when both seed URLs are set', () => {
    const task = makeTask({
      seed_confluence_url: 'https://microstrategy.atlassian.net/wiki/spaces/BEC/pages/123',
      seed_figma_url: 'https://www.figma.com/design/abc/test',
    })

    applyRequestModel(task, 'TEST-1')

    const families = normalizeRequestedSourceFamilies(task.requested_source_families)
    expect(families).toContain('confluence')
    expect(families).toContain('figma')
  })
})
