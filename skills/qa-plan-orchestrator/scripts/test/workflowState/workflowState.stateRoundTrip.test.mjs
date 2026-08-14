// Round-trip fixtures — CRITICAL CONSTRAINT safety net (Batch 4 pre-work).
//
// workflowState.mjs owns task.json/run.json and state serialization must remain byte- and
// schema-compatible across this decomposition. These fixtures were captured from the
// PRE-DECOMPOSITION implementation (loadState + saveState run against a fixed system clock)
// for both a legacy-shaped task.json (missing many fields introduced later) and a
// current-shaped task.json (the full defaultTask()/defaultRun() shape with some populated
// fields). Every subsequent extraction in this module must keep these byte-identical.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState, saveState } from '../../lib/workflowState/runStateIO.mjs'

const FIXED_NOW = '2026-07-21T00:00:00.000Z'

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'workflowState-roundtrip-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  return dir
}

async function roundTrip(featureId, runKey, seedTask, seedRun) {
  const runDir = makeRunDir()
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(seedTask, null, 2) + '\n')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(seedRun, null, 2) + '\n')

  const { taskPath, runPath, task, run } = await loadState(featureId, runDir, { runKey })
  await saveState({ taskPath, runPath, task, run })

  const taskBytes = readFileSync(taskPath, 'utf8')
  const runBytes = readFileSync(runPath, 'utf8')
  rmSync(runDir, { recursive: true, force: true })
  return { taskBytes, runBytes }
}

// Expected bytes captured from the pre-decomposition implementation (see the round-trip
// fixture generation notes in docs/2026-07-19-qa-plan-orchestrator-module-decomposition/).
const EXPECTED_LEGACY_TASK_BYTES = `{
  "feature_id": "BCIN-LEGACY",
  "primary_feature_id": "BCIN-LEGACY",
  "seed_confluence_url": "https://mycompany.atlassian.net/wiki/spaces/X/pages/123/Design",
  "seed_figma_url": null,
  "provided_figma_frames_manifest": null,
  "provisional": [],
  "feature_summary": null,
  "confluence_page_title": null,
  "supporting_issue_keys": [
    "BCIN-999"
  ],
  "supporting_issue_policy": "context_only_no_defect_analysis",
  "deep_research_policy": "tavily_first_confluence_second",
  "deep_research_topics": [],
  "supporting_summary_required": true,
  "request_fulfillment_required": true,
  "request_requirements": [
    {
      "requirement_id": "req-read-primary-confluence",
      "kind": "read_material",
      "user_text": "read the primary Confluence page https://mycompany.atlassian.net/wiki/spaces/X/pages/123/Design",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/confluence_design_BCIN-LEGACY.md"
      ],
      "success_predicate": "primary confluence evidence exists",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-issue-BCIN-999",
      "kind": "read_material",
      "user_text": "read Jira issue BCIN-999",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-999_BCIN-LEGACY.md"
      ],
      "success_predicate": "supporting issue summary exists",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-description-BCIN-999",
      "kind": "read_material",
      "user_text": "read the BCIN-999 description",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-999_BCIN-LEGACY.md"
      ],
      "success_predicate": "supporting issue summary captures description evidence",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-links-BCIN-999",
      "kind": "read_material",
      "user_text": "read linked issues for BCIN-999",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-LEGACY.md"
      ],
      "success_predicate": "supporting issue relation map includes linked issues",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-parent-BCIN-999",
      "kind": "read_material",
      "user_text": "read parent issues for BCIN-999",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-LEGACY.md"
      ],
      "success_predicate": "supporting issue relation map includes parent chain",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-summarize-support-BCIN-999",
      "kind": "summarize_material",
      "user_text": "summarize BCIN-999 and its relations",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-999_BCIN-LEGACY.md",
        "context/supporting_issue_summary_BCIN-LEGACY.md"
      ],
      "success_predicate": "per-issue and aggregate support summaries exist",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-save-support-summary",
      "kind": "summarize_material",
      "user_text": "save the support summary for future reference",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-LEGACY.md",
        "context/supporting_issue_summary_BCIN-LEGACY.md"
      ],
      "success_predicate": "support relation map and aggregate support summary exist",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-support-only-mode",
      "kind": "preserve_mode",
      "user_text": "keep supporting issues in support-only mode",
      "required_phase": "phase0",
      "required_artifacts": [
        "context/supporting_issue_request_BCIN-LEGACY.md"
      ],
      "success_predicate": "supporting issue policy is context_only_no_defect_analysis",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-no-defect-analysis",
      "kind": "preserve_mode",
      "user_text": "do not enter defect-analysis mode",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_request_BCIN-LEGACY.md",
        "context/supporting_issue_summary_BCIN-LEGACY.md"
      ],
      "success_predicate": "no defect-analysis artifacts or routing appear in the workflow",
      "blocking_on_missing": true
    }
  ],
  "request_materials": [
    {
      "material_id": "material-feature-BCIN-LEGACY",
      "material_type": "feature_id",
      "source_value": "BCIN-LEGACY",
      "role": "primary_feature",
      "must_read": true,
      "must_summarize": false
    },
    {
      "material_id": "material-confluence-BCIN-LEGACY",
      "material_type": "confluence_url",
      "source_value": "https://mycompany.atlassian.net/wiki/spaces/X/pages/123/Design",
      "role": "primary_design_doc",
      "must_read": true,
      "must_summarize": false
    },
    {
      "material_id": "material-support-BCIN-999",
      "material_type": "jira_issue",
      "source_value": "BCIN-999",
      "role": "supporting_issue",
      "must_read": true,
      "must_summarize": true
    }
  ],
  "request_commands": [
    {
      "command_id": "cmd-research-tool-order",
      "policy_type": "tool_order",
      "command_text": "use tavily-search before confluence for deep research",
      "enforced_by_phase": "phase3",
      "failure_message": "Deep research must execute tavily-search before any confluence fallback."
    },
    {
      "command_id": "cmd-support-mode-guardrail",
      "policy_type": "mode_guardrail",
      "command_text": "keep supporting issues in context_only_no_defect_analysis mode",
      "enforced_by_phase": "phase0",
      "failure_message": "Supporting issues are context evidence only and must not enter defect-analysis mode."
    },
    {
      "command_id": "cmd-support-relation-expansion",
      "policy_type": "relation_expansion",
      "command_text": "expand parent plus linked inward and linked outward support-issue relations",
      "enforced_by_phase": "phase1",
      "failure_message": "Supporting issue digestion must include parent chain and linked relations."
    }
  ],
  "run_key": "legacy-run-1",
  "overall_status": "in_progress",
  "current_phase": "phase_3_coverage_mapping",
  "report_state": "FRESH",
  "selected_mode": null,
  "requested_source_families": [
    "jira",
    "confluence"
  ],
  "completed_source_families": [],
  "has_supporting_artifacts": false,
  "spawn_plan": [],
  "artifacts": {},
  "latest_draft_version": null,
  "latest_draft_path": null,
  "latest_draft_phase": null,
  "latest_review_version": null,
  "latest_validation_version": null,
  "phase4a_round": 0,
  "phase4b_round": 0,
  "phase5a_round": 0,
  "phase5b_round": 0,
  "phase6_round": 0,
  "phase4a_disk_round": 0,
  "phase4b_disk_round": 0,
  "phase5a_disk_round": 0,
  "phase5b_disk_round": 0,
  "phase6_disk_round": 0,
  "phase1_attempts": 0,
  "phase3_attempts": 0,
  "phase4a_attempts": 0,
  "phase4b_attempts": 0,
  "phase5a_attempts": 0,
  "phase5b_attempts": 0,
  "phase6_attempts": 0,
  "return_to_phase": null,
  "rerun_active_for_phase": "",
  "created_at": "2025-01-01T00:00:00.000Z",
  "updated_at": "2026-07-21T00:00:00.000Z",
  "phase4c_disk_round": 0
}\n`

const EXPECTED_LEGACY_RUN_BYTES = `{
  "run_key": "legacy-run-1",
  "started_at": "2025-01-01T00:00:00.000Z",
  "updated_at": "2026-07-21T00:00:00.000Z",
  "runtime_setup_generated_at": null,
  "wiki_knowledge_loaded_at": null,
  "wiki_knowledge_article_count": 0,
  "wiki_knowledge_slugs": [],
  "data_fetched_at": null,
  "artifact_index_generated_at": null,
  "coverage_ledger_generated_at": null,
  "draft_generated_at": null,
  "review_completed_at": null,
  "refactor_completed_at": null,
  "finalized_at": null,
  "wiki_generation": {
    "status": "not_started",
    "reason": null,
    "error": null,
    "manifest_path": null,
    "llm_output_path": null,
    "article_snapshot_path": null,
    "article_sha256": null,
    "article_title": null,
    "canonical_article_path": null,
    "started_at": null,
    "pending_at": null,
    "completed_at": null,
    "recovered_from_legacy_pending": false
  },
  "notification_pending": false,
  "supporting_context_generated_at": null,
  "deep_research_generated_at": null,
  "deep_research_fallback_used": false,
  "request_fulfillment_generated_at": null,
  "has_supporting_artifacts": false,
  "spawn_history": [],
  "request_execution_log": [],
  "unsatisfied_request_requirements": [],
  "validation_history": [],
  "blocking_issues": [],
  "advisories": [],
  "bypass_audit_log": [],
  "eval_fixture_provenance": {
    "eval_fixture_mode": false,
    "excluded_issue_types": [],
    "supporting_issue_policy": "context_only_no_defect_analysis"
  }
}\n`

const EXPECTED_CURRENT_TASK_BYTES = `{
  "feature_id": "BCIN-CURRENT",
  "primary_feature_id": "BCIN-CURRENT",
  "seed_confluence_url": "https://mycompany.atlassian.net/wiki/spaces/Y/pages/456/Design",
  "seed_figma_url": "https://www.figma.com/design/abc123",
  "provided_figma_frames_manifest": null,
  "provisional": [],
  "feature_summary": null,
  "confluence_page_title": null,
  "supporting_issue_keys": [
    "BCIN-321"
  ],
  "supporting_issue_policy": "context_only_no_defect_analysis",
  "deep_research_policy": "tavily_first_confluence_second",
  "deep_research_topics": [],
  "supporting_summary_required": true,
  "request_fulfillment_required": true,
  "request_requirements": [
    {
      "requirement_id": "req-read-primary-confluence",
      "kind": "read_material",
      "user_text": "read the primary Confluence page https://mycompany.atlassian.net/wiki/spaces/Y/pages/456/Design",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/confluence_design_BCIN-CURRENT.md"
      ],
      "success_predicate": "primary confluence evidence exists",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-issue-BCIN-321",
      "kind": "read_material",
      "user_text": "read Jira issue BCIN-321",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-321_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue summary exists",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-description-BCIN-321",
      "kind": "read_material",
      "user_text": "read the BCIN-321 description",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-321_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue summary captures description evidence",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-links-BCIN-321",
      "kind": "read_material",
      "user_text": "read linked issues for BCIN-321",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue relation map includes linked issues",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-parent-BCIN-321",
      "kind": "read_material",
      "user_text": "read parent issues for BCIN-321",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue relation map includes parent chain",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-summarize-support-BCIN-321",
      "kind": "summarize_material",
      "user_text": "summarize BCIN-321 and its relations",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-321_BCIN-CURRENT.md",
        "context/supporting_issue_summary_BCIN-CURRENT.md"
      ],
      "success_predicate": "per-issue and aggregate support summaries exist",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-save-support-summary",
      "kind": "summarize_material",
      "user_text": "save the support summary for future reference",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-CURRENT.md",
        "context/supporting_issue_summary_BCIN-CURRENT.md"
      ],
      "success_predicate": "support relation map and aggregate support summary exist",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-support-only-mode",
      "kind": "preserve_mode",
      "user_text": "keep supporting issues in support-only mode",
      "required_phase": "phase0",
      "required_artifacts": [
        "context/supporting_issue_request_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue policy is context_only_no_defect_analysis",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-no-defect-analysis",
      "kind": "preserve_mode",
      "user_text": "do not enter defect-analysis mode",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_request_BCIN-CURRENT.md",
        "context/supporting_issue_summary_BCIN-CURRENT.md"
      ],
      "success_predicate": "no defect-analysis artifacts or routing appear in the workflow",
      "blocking_on_missing": true
    }
  ],
  "request_materials": [
    {
      "material_id": "material-feature-BCIN-CURRENT",
      "material_type": "feature_id",
      "source_value": "BCIN-CURRENT",
      "role": "primary_feature",
      "must_read": true,
      "must_summarize": false
    },
    {
      "material_id": "material-confluence-BCIN-CURRENT",
      "material_type": "confluence_url",
      "source_value": "https://mycompany.atlassian.net/wiki/spaces/Y/pages/456/Design",
      "role": "primary_design_doc",
      "must_read": true,
      "must_summarize": false
    },
    {
      "material_id": "material-support-BCIN-321",
      "material_type": "jira_issue",
      "source_value": "BCIN-321",
      "role": "supporting_issue",
      "must_read": true,
      "must_summarize": true
    }
  ],
  "request_commands": [
    {
      "command_id": "cmd-research-tool-order",
      "policy_type": "tool_order",
      "command_text": "use tavily-search before confluence for deep research",
      "enforced_by_phase": "phase3",
      "failure_message": "Deep research must execute tavily-search before any confluence fallback."
    },
    {
      "command_id": "cmd-support-mode-guardrail",
      "policy_type": "mode_guardrail",
      "command_text": "keep supporting issues in context_only_no_defect_analysis mode",
      "enforced_by_phase": "phase0",
      "failure_message": "Supporting issues are context evidence only and must not enter defect-analysis mode."
    },
    {
      "command_id": "cmd-support-relation-expansion",
      "policy_type": "relation_expansion",
      "command_text": "expand parent plus linked inward and linked outward support-issue relations",
      "enforced_by_phase": "phase1",
      "failure_message": "Supporting issue digestion must include parent chain and linked relations."
    }
  ],
  "run_key": "run-current-1",
  "overall_status": "in_progress",
  "current_phase": "phase_4a_subcategory_draft",
  "report_state": "FRESH",
  "selected_mode": null,
  "requested_source_families": [
    "jira",
    "confluence",
    "figma"
  ],
  "completed_source_families": [],
  "has_supporting_artifacts": false,
  "spawn_plan": [],
  "artifacts": {},
  "latest_draft_version": null,
  "latest_draft_path": null,
  "latest_draft_phase": null,
  "latest_review_version": null,
  "latest_validation_version": null,
  "phase4a_round": 2,
  "phase4b_round": 0,
  "phase5a_round": 0,
  "phase5b_round": 0,
  "phase6_round": 0,
  "phase4a_disk_round": 2,
  "phase4b_disk_round": 0,
  "phase5a_disk_round": 0,
  "phase5b_disk_round": 0,
  "phase6_disk_round": 0,
  "phase1_attempts": 0,
  "phase3_attempts": 0,
  "phase4a_attempts": 1,
  "phase4b_attempts": 0,
  "phase5a_attempts": 0,
  "phase5b_attempts": 0,
  "phase6_attempts": 0,
  "return_to_phase": null,
  "rerun_active_for_phase": "",
  "created_at": "2026-07-21T00:00:00.000Z",
  "updated_at": "2026-07-21T00:00:00.000Z",
  "phase4c_disk_round": 0
}\n`

const EXPECTED_CURRENT_RUN_BYTES = `{
  "run_key": "run-current-1",
  "started_at": "2026-07-21T00:00:00.000Z",
  "updated_at": "2026-07-21T00:00:00.000Z",
  "runtime_setup_generated_at": null,
  "wiki_knowledge_loaded_at": null,
  "wiki_knowledge_article_count": 0,
  "wiki_knowledge_slugs": [],
  "data_fetched_at": "2026-07-20T12:00:00.000Z",
  "artifact_index_generated_at": null,
  "coverage_ledger_generated_at": null,
  "draft_generated_at": null,
  "review_completed_at": null,
  "refactor_completed_at": null,
  "finalized_at": null,
  "wiki_generation": {
    "status": "not_started",
    "reason": null,
    "error": null,
    "manifest_path": null,
    "llm_output_path": null,
    "article_snapshot_path": null,
    "article_sha256": null,
    "article_title": null,
    "canonical_article_path": null,
    "started_at": null,
    "pending_at": null,
    "completed_at": null,
    "recovered_from_legacy_pending": false
  },
  "notification_pending": false,
  "supporting_context_generated_at": null,
  "deep_research_generated_at": null,
  "deep_research_fallback_used": false,
  "request_fulfillment_generated_at": null,
  "has_supporting_artifacts": false,
  "spawn_history": [],
  "request_execution_log": [],
  "unsatisfied_request_requirements": [],
  "validation_history": [
    {
      "phase": "phase3",
      "verdict": "pass"
    }
  ],
  "blocking_issues": [],
  "advisories": [],
  "bypass_audit_log": [],
  "eval_fixture_provenance": {
    "eval_fixture_mode": false,
    "excluded_issue_types": [],
    "supporting_issue_policy": "context_only_no_defect_analysis"
  }
}\n`

describe('workflowState — state round-trip byte compatibility (legacy + current shapes)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(FIXED_NOW))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // Legacy shape: a sparse pre-request-fulfillment-model task.json/run.json, representative
  // of a run directory created before request_requirements/request_materials/request_commands,
  // *_disk_round, rerun_active_for_phase, seed_figma_url, etc. existed. loadState must migrate
  // it forward (via the defaultTask/defaultRun merge + applyRequestModel) to the exact same
  // bytes captured from the pre-decomposition implementation.
  it('migrates a legacy-shaped task.json/run.json to the pinned current byte shape', async () => {
    const legacyTask = {
      feature_id: 'BCIN-LEGACY',
      run_key: 'legacy-run-1',
      overall_status: 'in_progress',
      current_phase: 'phase_3_coverage_mapping',
      created_at: '2025-01-01T00:00:00.000Z',
      updated_at: '2025-01-02T00:00:00.000Z',
      seed_confluence_url: 'https://mycompany.atlassian.net/wiki/spaces/X/pages/123/Design',
      supporting_issue_keys: ['BCIN-999'],
    }
    const legacyRun = {
      run_key: 'legacy-run-1',
      started_at: '2025-01-01T00:00:00.000Z',
    }

    const { taskBytes, runBytes } = await roundTrip('BCIN-LEGACY', 'legacy-run-1', legacyTask, legacyRun)

    expect(taskBytes).toBe(EXPECTED_LEGACY_TASK_BYTES)
    expect(runBytes).toBe(EXPECTED_LEGACY_RUN_BYTES)
  })

  // Current shape: task.json/run.json already carrying the full current field set (as produced
  // by defaultTask()/defaultRun()) plus realistic populated values. loadState/saveState must be
  // a no-op pass-through on shape — only updated_at timestamps advance.
  it('round-trips a current-shaped task.json/run.json byte-for-byte (aside from timestamps)', async () => {
    const currentTask = {
  "feature_id": "BCIN-CURRENT",
  "primary_feature_id": "BCIN-CURRENT",
  "seed_confluence_url": "https://mycompany.atlassian.net/wiki/spaces/Y/pages/456/Design",
  "seed_figma_url": "https://www.figma.com/design/abc123",
  "provisional": [],
  "feature_summary": null,
  "confluence_page_title": null,
  "supporting_issue_keys": [
    "BCIN-321"
  ],
  "supporting_issue_policy": "context_only_no_defect_analysis",
  "deep_research_policy": "tavily_first_confluence_second",
  "deep_research_topics": [],
  "supporting_summary_required": true,
  "request_fulfillment_required": true,
  "request_requirements": [
    {
      "requirement_id": "req-read-primary-confluence",
      "kind": "read_material",
      "user_text": "read the primary Confluence page https://mycompany.atlassian.net/wiki/spaces/Y/pages/456/Design",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/confluence_design_BCIN-CURRENT.md"
      ],
      "success_predicate": "primary confluence evidence exists",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-issue-BCIN-321",
      "kind": "read_material",
      "user_text": "read Jira issue BCIN-321",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-321_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue summary exists",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-description-BCIN-321",
      "kind": "read_material",
      "user_text": "read the BCIN-321 description",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-321_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue summary captures description evidence",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-links-BCIN-321",
      "kind": "read_material",
      "user_text": "read linked issues for BCIN-321",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue relation map includes linked issues",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-read-support-parent-BCIN-321",
      "kind": "read_material",
      "user_text": "read parent issues for BCIN-321",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue relation map includes parent chain",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-summarize-support-BCIN-321",
      "kind": "summarize_material",
      "user_text": "summarize BCIN-321 and its relations",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_summary_BCIN-321_BCIN-CURRENT.md",
        "context/supporting_issue_summary_BCIN-CURRENT.md"
      ],
      "success_predicate": "per-issue and aggregate support summaries exist",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-save-support-summary",
      "kind": "summarize_material",
      "user_text": "save the support summary for future reference",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_relation_map_BCIN-CURRENT.md",
        "context/supporting_issue_summary_BCIN-CURRENT.md"
      ],
      "success_predicate": "support relation map and aggregate support summary exist",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-support-only-mode",
      "kind": "preserve_mode",
      "user_text": "keep supporting issues in support-only mode",
      "required_phase": "phase0",
      "required_artifacts": [
        "context/supporting_issue_request_BCIN-CURRENT.md"
      ],
      "success_predicate": "supporting issue policy is context_only_no_defect_analysis",
      "blocking_on_missing": true
    },
    {
      "requirement_id": "req-no-defect-analysis",
      "kind": "preserve_mode",
      "user_text": "do not enter defect-analysis mode",
      "required_phase": "phase1",
      "required_artifacts": [
        "context/supporting_issue_request_BCIN-CURRENT.md",
        "context/supporting_issue_summary_BCIN-CURRENT.md"
      ],
      "success_predicate": "no defect-analysis artifacts or routing appear in the workflow",
      "blocking_on_missing": true
    }
  ],
  "request_materials": [
    {
      "material_id": "material-feature-BCIN-CURRENT",
      "material_type": "feature_id",
      "source_value": "BCIN-CURRENT",
      "role": "primary_feature",
      "must_read": true,
      "must_summarize": false
    },
    {
      "material_id": "material-confluence-BCIN-CURRENT",
      "material_type": "confluence_url",
      "source_value": "https://mycompany.atlassian.net/wiki/spaces/Y/pages/456/Design",
      "role": "primary_design_doc",
      "must_read": true,
      "must_summarize": false
    },
    {
      "material_id": "material-support-BCIN-321",
      "material_type": "jira_issue",
      "source_value": "BCIN-321",
      "role": "supporting_issue",
      "must_read": true,
      "must_summarize": true
    }
  ],
  "request_commands": [
    {
      "command_id": "cmd-research-tool-order",
      "policy_type": "tool_order",
      "command_text": "use tavily-search before confluence for deep research",
      "enforced_by_phase": "phase3",
      "failure_message": "Deep research must execute tavily-search before any confluence fallback."
    },
    {
      "command_id": "cmd-support-mode-guardrail",
      "policy_type": "mode_guardrail",
      "command_text": "keep supporting issues in context_only_no_defect_analysis mode",
      "enforced_by_phase": "phase0",
      "failure_message": "Supporting issues are context evidence only and must not enter defect-analysis mode."
    },
    {
      "command_id": "cmd-support-relation-expansion",
      "policy_type": "relation_expansion",
      "command_text": "expand parent plus linked inward and linked outward support-issue relations",
      "enforced_by_phase": "phase1",
      "failure_message": "Supporting issue digestion must include parent chain and linked relations."
    }
  ],
  "run_key": "run-current-1",
  "overall_status": "in_progress",
  "current_phase": "phase_4a_subcategory_draft",
  "report_state": "FRESH",
  "selected_mode": null,
  "requested_source_families": [
    "jira",
    "confluence",
    "figma"
  ],
  "completed_source_families": [],
  "has_supporting_artifacts": false,
  "spawn_plan": [],
  "artifacts": {},
  "latest_draft_version": null,
  "latest_draft_path": null,
  "latest_draft_phase": null,
  "latest_review_version": null,
  "latest_validation_version": null,
  "phase4a_round": 2,
  "phase4b_round": 0,
  "phase5a_round": 0,
  "phase5b_round": 0,
  "phase6_round": 0,
  "phase4a_disk_round": 2,
  "phase4b_disk_round": 0,
  "phase5a_disk_round": 0,
  "phase5b_disk_round": 0,
  "phase6_disk_round": 0,
  "phase1_attempts": 0,
  "phase3_attempts": 0,
  "phase4a_attempts": 1,
  "phase4b_attempts": 0,
  "phase5a_attempts": 0,
  "phase5b_attempts": 0,
  "phase6_attempts": 0,
  "return_to_phase": null,
  "rerun_active_for_phase": "",
  "created_at": "2026-07-21T00:00:00.000Z",
  "updated_at": "2026-07-21T00:00:00.000Z",
  "phase4c_disk_round": 0
}
    const currentRun = {
  "run_key": "run-current-1",
  "started_at": "2026-07-21T00:00:00.000Z",
  "updated_at": "2026-07-21T00:00:00.000Z",
  "runtime_setup_generated_at": null,
  "wiki_knowledge_loaded_at": null,
  "wiki_knowledge_article_count": 0,
  "wiki_knowledge_slugs": [],
  "data_fetched_at": "2026-07-20T12:00:00.000Z",
  "artifact_index_generated_at": null,
  "coverage_ledger_generated_at": null,
  "draft_generated_at": null,
  "review_completed_at": null,
  "refactor_completed_at": null,
  "finalized_at": null,
  "wiki_generation": {
    "status": "not_started",
    "reason": null,
    "error": null,
    "manifest_path": null,
    "llm_output_path": null,
    "article_snapshot_path": null,
    "article_sha256": null,
    "article_title": null,
    "canonical_article_path": null,
    "started_at": null,
    "pending_at": null,
    "completed_at": null,
    "recovered_from_legacy_pending": false
  },
  "notification_pending": false,
  "supporting_context_generated_at": null,
  "deep_research_generated_at": null,
  "deep_research_fallback_used": false,
  "request_fulfillment_generated_at": null,
  "has_supporting_artifacts": false,
  "spawn_history": [],
  "request_execution_log": [],
  "unsatisfied_request_requirements": [],
  "validation_history": [
    {
      "phase": "phase3",
      "verdict": "pass"
    }
  ],
  "blocking_issues": [],
  "advisories": [],
  "bypass_audit_log": [],
  "eval_fixture_provenance": {
    "eval_fixture_mode": false,
    "excluded_issue_types": [],
    "supporting_issue_policy": "context_only_no_defect_analysis"
  }
}

    const { taskBytes, runBytes } = await roundTrip('BCIN-CURRENT', 'run-current-1', currentTask, currentRun)

    expect(taskBytes).toBe(EXPECTED_CURRENT_TASK_BYTES)
    expect(runBytes).toBe(EXPECTED_CURRENT_RUN_BYTES)
  })
})
