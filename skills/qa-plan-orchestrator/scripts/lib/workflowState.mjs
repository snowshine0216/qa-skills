import { randomUUID } from 'node:crypto';
import { cp, mkdir, readdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, writeJson, writeJsonAtomic, fileExists, nowIso } from '../../../../lib/json-io.mjs';

export const PHASE_ORDER = [
  'phase_0_runtime_setup',
  'phase_0_5_ux_preflight',
  'phase_1_evidence_gathering',
  'phase_2_artifact_index',
  'phase_2_5_coverage_spine',
  'phase_3_coverage_mapping',
  'phase_4a_subcategory_draft',
  'phase_4c_compress',
  'phase_4b_top_category_draft',
  'phase_4_5_xf_audit',
  'phase_5a_review_refactor',
  'phase_5b_checkpoint_refactor',
  'phase_6_quality_refactor',
  'phase_7_finalization',
];

const PHASE_INDEX = new Map(PHASE_ORDER.map((phase, index) => [phase, index]));
const ACTIVE_STATUSES = new Set(['in_progress', 'awaiting_approval', 'blocked']);
// Item 003 fix round 3 (finding 1): phase4c is round-tracked like its siblings — it was wired
// into PHASE_ORDER but missing here, so syncTaskDraftState never maintained phase4c_disk_round.
const ROUND_TRACKED_PHASES = ['phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6'];
const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = resolve(MODULE_DIR, '..', '..');
const REPO_ROOT = resolve(SKILL_ROOT, '..', '..');
export const DEFAULT_SUPPORTING_ISSUE_POLICY = 'context_only_no_defect_analysis';
export const DEFAULT_DEEP_RESEARCH_POLICY = 'tavily_first_confluence_second';
export const DEFAULT_DEEP_RESEARCH_TOPICS = [];
const REQUEST_PHASES = new Set(['phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']);
const GENERATED_REQUEST_COMMAND_IDS = new Set([
  'cmd-research-tool-order',
  'cmd-support-mode-guardrail',
  'cmd-support-relation-expansion',
]);
const GENERATED_REQUEST_MATERIAL_PREFIXES = [
  'material-feature-',
  'material-confluence-',
  'material-support-',
  'material-research-',
];
const GENERATED_REQUEST_REQUIREMENT_PREFIXES = [
  'req-read-primary-confluence',
  'req-read-support-',
  'req-summarize-support-',
  'req-save-support-summary',
  'req-support-only-mode',
  'req-no-defect-analysis',
  'req-research-',
];

export function getSkillRoot() {
  return resolveCanonicalSkillRoot();
}

function resolveCanonicalSkillRoot() {
  const overridden = String(process.env.FQPO_CANONICAL_SKILL_ROOT || '').trim();
  if (!overridden) {
    return SKILL_ROOT;
  }
  const snapshotRootName = basename(SKILL_ROOT);
  if (snapshotRootName === 'candidate_snapshot' || snapshotRootName === 'champion_snapshot') {
    return overridden;
  }
  return SKILL_ROOT;
}

// Re-export from shared lib for backward compatibility
export { readJson, writeJson, fileExists, nowIso };

export function nowCompactTimestamp() {
  return nowIso().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z').replace('T', '_');
}

export async function ensureRunDirs(runDir) {
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
}

export function normalizeRequestedSourceFamilies(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean);
  }
  return String(value || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function parseExcludedIssueTypes(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeSupportingIssuePolicy(task = {}) {
  const policy = String(task.supporting_issue_policy || '').trim();
  return policy || DEFAULT_SUPPORTING_ISSUE_POLICY;
}

function normalizeExcludedIssueTypes(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean);
  }
  return parseExcludedIssueTypes(value);
}

export function buildEvalFixtureProvenance(task = {}, env = process.env, previous = null) {
  const previousMode = Boolean(previous?.eval_fixture_mode);
  const evalFixtureMode = previousMode || String(env.EVAL_FIXTURE_MODE || '').trim() === '1';
  const configuredExcludedIssueTypes = parseExcludedIssueTypes(env.EVAL_EXCLUDE_ISSUE_TYPES);
  const previousExcludedIssueTypes = normalizeExcludedIssueTypes(previous?.excluded_issue_types);
  const effectiveExcludedIssueTypes = configuredExcludedIssueTypes.length > 0
    ? configuredExcludedIssueTypes
    : (evalFixtureMode
        ? (previousExcludedIssueTypes.length > 0 ? previousExcludedIssueTypes : ['Defect'])
        : previousExcludedIssueTypes);
  return {
    eval_fixture_mode: evalFixtureMode,
    excluded_issue_types: effectiveExcludedIssueTypes,
    supporting_issue_policy: normalizeSupportingIssuePolicy(task),
  };
}

function ensureRequestedSourceFamilies(task) {
  const requested = normalizeRequestedSourceFamilies(task.requested_source_families);
  const normalized = requested.length > 0 ? requested : ['jira'];
  if (String(task.seed_confluence_url || '').trim() && !normalized.includes('confluence')) {
    normalized.push('confluence');
  }
  if (String(task.seed_figma_url || '').trim() && !normalized.includes('figma')) {
    normalized.push('figma');
  }
  task.requested_source_families = normalized;
}

export function defaultTask(featureId, runKey) {
  const timestamp = nowIso();
  return {
    feature_id: featureId,
    primary_feature_id: featureId,
    seed_confluence_url: null,
    seed_figma_url: null,
    provisional: [],
    feature_summary: null,
    confluence_page_title: null,
    supporting_issue_keys: [],
    supporting_issue_policy: DEFAULT_SUPPORTING_ISSUE_POLICY,
    deep_research_policy: DEFAULT_DEEP_RESEARCH_POLICY,
    deep_research_topics: [],
    supporting_summary_required: false,
    request_fulfillment_required: true,
    request_requirements: [],
    request_materials: [],
    request_commands: [],
    run_key: runKey,
    overall_status: 'not_started',
    current_phase: null,
    report_state: 'FRESH',
    selected_mode: null,
    requested_source_families: ['jira'],
    completed_source_families: [],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    phase4a_disk_round: 0,
    phase4b_disk_round: 0,
    phase5a_disk_round: 0,
    phase5b_disk_round: 0,
    phase6_disk_round: 0,
    phase1_attempts: 0,
    phase3_attempts: 0,
    phase4a_attempts: 0,
    phase4b_attempts: 0,
    phase5a_attempts: 0,
    phase5b_attempts: 0,
    phase6_attempts: 0,
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: timestamp,
    updated_at: timestamp,
  };
}

/**
 * Append an advisory to run.advisories (capped at 100 entries per run).
 * Each advisory is { phaseId, validator, message, ts }.
 */
export function appendAdvisory(run, phaseId, validator, message) {
  if (!Array.isArray(run.advisories)) run.advisories = [];
  if (run.advisories.length >= 100) return;
  run.advisories.push({ phaseId, validator, message, ts: nowIso() });
}

/**
 * Append a bypass audit entry to run.bypass_audit_log (capped at 50 entries per run).
 * Each entry is { phase_id, finding_id, reviewer_id, reason, timestamp }.
 */
export function appendBypassAuditLog(run, phaseId, findingId, reviewerId, reason) {
  if (!Array.isArray(run.bypass_audit_log)) run.bypass_audit_log = [];
  if (run.bypass_audit_log.length >= 50) return;
  run.bypass_audit_log.push({
    phase_id: phaseId,
    finding_id: findingId,
    reviewer_id: reviewerId,
    reason: reason,
    timestamp: nowIso()
  });
}

export function defaultRun(runKey) {
  const timestamp = nowIso();
  return {
    run_key: runKey,
    started_at: timestamp,
    updated_at: timestamp,
    runtime_setup_generated_at: null,
    wiki_knowledge_loaded_at: null,
    wiki_knowledge_article_count: 0,
    wiki_knowledge_slugs: [],
    data_fetched_at: null,
    artifact_index_generated_at: null,
    coverage_ledger_generated_at: null,
    draft_generated_at: null,
    review_completed_at: null,
    refactor_completed_at: null,
    finalized_at: null,
    notification_pending: false,
    supporting_context_generated_at: null,
    deep_research_generated_at: null,
    deep_research_fallback_used: false,
    request_fulfillment_generated_at: null,
    has_supporting_artifacts: false,
    spawn_history: [],
    request_execution_log: [],
    unsatisfied_request_requirements: [],
    validation_history: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    eval_fixture_provenance: {
      eval_fixture_mode: false,
      excluded_issue_types: [],
      supporting_issue_policy: DEFAULT_SUPPORTING_ISSUE_POLICY,
    },
  };
}

export async function loadState(featureId, runDir, options = {}) {
  const migration = await maybeMigrateLegacyRun(featureId, runDir);
  await ensureRunDirs(runDir);
  const taskPath = join(runDir, 'task.json');
  const runPath = join(runDir, 'run.json');
  const envRunKey = String(options.runKey || process.env.FQPO_RUN_KEY || '').trim();
  const existingTask = await readJson(taskPath, null);
  const persistedTask = existingTask ? { ...existingTask } : null;
  const runKey = envRunKey || existingTask?.run_key || randomUUID();
  const task = existingTask ? { ...defaultTask(featureId, runKey), ...existingTask } : defaultTask(featureId, runKey);
  const run = (await readJson(runPath, null))
    ? { ...defaultRun(runKey), ...(await readJson(runPath, {})) }
    : defaultRun(runKey);

  task.feature_id = featureId;
  task.run_key = task.run_key || runKey;
  run.run_key = run.run_key || task.run_key;
  task.updated_at = task.updated_at || nowIso();
  run.updated_at = run.updated_at || nowIso();
  applyRequestModel(task, featureId);
  if (migration.migrated) {
    task.legacy_project_dir = migration.legacyRunDir;
    task.migrated_from_legacy_at = task.migrated_from_legacy_at || migration.migratedAt;
    run.legacy_migration = run.legacy_migration || {
      source: migration.legacyRunDir,
      migrated_at: migration.migratedAt,
    };
  }

  await syncTaskDraftState(task, runDir);

  return { taskPath, runPath, task, run, persistedTask };
}

// P0-2 (adversarial review): task.json/run.json MUST be written via the atomic
// (temp-file + fsync + rename) path, not the bare writeJson. A crash mid-write of a
// plain writeFile truncates task.json in place; every subsequent loadState throws on
// the truncated JSON (readJson only swallows ENOENT, not a parse error), permanently
// bricking the run. writeJsonAtomic (lib/json-io.mjs, the same helper runPhase2_5.mjs
// already uses for coverage_spine.json) never exposes a partially-written target — the
// old content stays at taskPath/runPath until the new content is fully durable and
// rename(2) swaps it in atomically. Mutation semantics (task.updated_at set in place)
// are intentionally UNCHANGED by this fix — only the write mechanism moved.
export async function saveState({ taskPath, runPath, task, run }) {
  const timestamp = nowIso();
  task.updated_at = timestamp;
  run.updated_at = timestamp;
  if (!Array.isArray(run.blocking_issues)) run.blocking_issues = [];
  if (!Array.isArray(run.advisories)) run.advisories = [];
  if (!Array.isArray(run.bypass_audit_log)) run.bypass_audit_log = [];
  run.eval_fixture_provenance = buildEvalFixtureProvenance(task, process.env, run.eval_fixture_provenance);
  await writeJsonAtomic(taskPath, task);
  await writeJsonAtomic(runPath, run);
}

export async function classifyReportState(runDir) {
  const contextDir = join(runDir, 'context');
  const draftsDir = join(runDir, 'drafts');
  const finalExists = await fileExists(join(runDir, 'qa_plan_final.md'));
  if (finalExists) return 'FINAL_EXISTS';

  const draftFiles = await safeReadDir(draftsDir);
  if (draftFiles.some((name) => /^qa_plan_v\d+\.md$/.test(name) || /^qa_plan_(subcategory|phase\d+(?:_\d+)?[ab]?_r\d+)\.md$/.test(name) || /^qa_plan_phase[456](?:_\d+)?[ab]?_r\d+\.md$/.test(name) || /^qa_plan_subcategory_/.test(name))) {
    return 'DRAFT_EXISTS';
  }

  const contextFiles = await safeReadDir(contextDir);
  if (contextFiles.some((name) => name.endsWith('.md') || name.endsWith('.json'))) {
    return 'CONTEXT_ONLY';
  }

  return 'FRESH';
}

export function isActiveStatus(status) {
  return ACTIVE_STATUSES.has(String(status || '').trim());
}

export function isPhasePast(currentPhase, targetPhase) {
  const currentIndex = PHASE_INDEX.get(currentPhase);
  const targetIndex = PHASE_INDEX.get(targetPhase);
  if (currentIndex == null || targetIndex == null) return false;
  return currentIndex > targetIndex;
}

export function getNextPhaseRound(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0);
  const diskRound = Number(task?.[`${phaseId}_disk_round`] || 0);
  // If an unvalidated draft is sitting on disk (disk_round ahead of validated
  // round), target it for post-validation. Otherwise spawn the next round.
  if (diskRound > round) return diskRound;
  return round + 1;
}

export function updateLatestDraftMetadata(task, filename, phaseId = null) {
  const basenameValue = basename(filename);
  const versionMatch = basenameValue.match(/^qa_plan_v(\d+)\.md$/);
  if (versionMatch) {
    task.latest_draft_version = Number(versionMatch[1]);
  }

  const phaseMatch = basenameValue.match(/^qa_plan_(phase\d+(?:_\d+)?[abc]?|subcategory)_r(\d+)\.md$/);
  if (phaseMatch) {
    const normalizedPhase = phaseId || phaseMatch[1];
    task.latest_draft_phase = normalizedPhase;
    task.latest_draft_path = filename;
    task[`${normalizedPhase}_round`] = Number(phaseMatch[2]);
    return;
  }

  if (phaseId) {
    task.latest_draft_phase = phaseId;
  }
  task.latest_draft_path = filename;
}

export async function syncTaskDraftState(task, runDir) {
  const draftsByPhase = await listLatestDraftsByPhase(runDir);

  const rerunPhase = String(task?.rerun_active_for_phase || '').trim().toLowerCase();

  for (const phaseId of ROUND_TRACKED_PHASES) {
    if (rerunPhase && rerunPhase === phaseId) continue; // preserve orchestrator-set state during active rerun
    const key = `${phaseId}_disk_round`;
    const existingDiskRound = Number(task?.[key] || 0);
    const discoveredRound = draftsByPhase.get(phaseId)?.round || 0;
    task[key] = Math.max(existingDiskRound, discoveredRound);
  }

  const latestPhase = String(task?.latest_draft_phase || '').trim();
  if (latestPhase && draftsByPhase.has(latestPhase)) {
    const currentRound = parseRoundFromDraftName(basename(String(task?.latest_draft_path || '')));
    const discovered = draftsByPhase.get(latestPhase);
    if (currentRound < discovered.round && !(rerunPhase && rerunPhase === latestPhase)) {
      task.latest_draft_path = discovered.relativePath;
    }
    return task;
  }

  if (!String(task?.latest_draft_path || '').trim()) {
    const latestDiscovered = findLatestDiscoveredDraft(draftsByPhase);
    if (latestDiscovered) {
      task.latest_draft_phase = latestDiscovered.phaseId;
      task.latest_draft_path = latestDiscovered.relativePath;
    }
  }

  return task;
}

export function resolveRunPaths(runDir, featureId) {
  return {
    runDir,
    contextDir: join(runDir, 'context'),
    draftsDir: join(runDir, 'drafts'),
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    artifactLookupPath: join(runDir, 'context', `artifact_lookup_${featureId}.md`),
  };
}

export function resolveDefaultRunDir(featureId, cwd = process.cwd()) {
  void cwd;
  const override = String(process.env.FQPO_RUN_DIR || '').trim();
  if (override) {
    return resolve(override);
  }
  return resolve(REPO_ROOT, 'output', 'qa-plan-orchestrator', featureId);
}

export function normalizeIssueKeys(value) {
  const raw = Array.isArray(value)
    ? value
    : String(value || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  return [...new Set(raw.map((item) => String(item || '').trim().toUpperCase()).filter(Boolean))];
}

function normalizeTopics(value) {
  const topics = Array.isArray(value) ? value : [];
  return [...new Set(topics.map((item) => String(item || '').trim()).filter(Boolean))];
}

function mergeRecordsById(existing, generated, idKey) {
  const merged = Array.isArray(existing) ? [...existing] : [];
  const seen = new Set(merged.map((entry) => String(entry?.[idKey] || '').trim()).filter(Boolean));
  for (const entry of Array.isArray(generated) ? generated : []) {
    const id = String(entry?.[idKey] || '').trim();
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    merged.push(entry);
  }
  return merged;
}

function replaceGeneratedRecords(existing, generated, idKey, isGeneratedId) {
  const preserved = Array.isArray(existing)
    ? existing.filter((entry) => !isGeneratedId(String(entry?.[idKey] || '').trim()))
    : [];
  return mergeRecordsById(preserved, generated, idKey);
}

function hasGeneratedPrefix(id, prefixes) {
  return prefixes.some((prefix) => id.startsWith(prefix));
}

function parseRawRequestText(task = {}) {
  const text = String(task.raw_user_request_text || task.user_request_text || '').trim();
  if (!text) return;

  if (!task.seed_confluence_url) {
    const confluenceUrl = text.match(/https?:\/\/[^\s)]+atlassian\.net\/wiki\/[^\s)]+/i)?.[0] || '';
    if (confluenceUrl) {
      task.seed_confluence_url = confluenceUrl;
    }
  }

  if (!Array.isArray(task.supporting_issue_keys) || task.supporting_issue_keys.length === 0) {
    const supportKeys = (text.match(/[A-Z][A-Z0-9]+-\d+/g) || [])
      .filter((issueKey) => String(issueKey).toUpperCase() !== String(task.feature_id || '').toUpperCase());
    task.supporting_issue_keys = normalizeIssueKeys(supportKeys);
  }

  const topics = [];
  if (/report editor.*workstation|workstation.*report editor/i.test(text)) {
    topics.push('report_editor_workstation_functionality');
  }
  if (/library\s+vs\s+workstation|library-vs-workstation/i.test(text)) {
    topics.push('report_editor_library_vs_workstation_gap');
  }
  task.deep_research_topics = normalizeTopics([
    ...normalizeTopics(task.deep_research_topics),
    ...topics,
  ]);

  if (/do not enter defect-analysis mode|support-only|context only/i.test(text)) {
    task.supporting_issue_policy = DEFAULT_SUPPORTING_ISSUE_POLICY;
  }
  if (/tavily-search\s+first.*confluence\s+second|confluence\s+second.*tavily-search\s+first/i.test(text)) {
    task.deep_research_policy = DEFAULT_DEEP_RESEARCH_POLICY;
  }
}

function phaseToken(phaseId) {
  const normalized = String(phaseId || '').trim().toLowerCase();
  return REQUEST_PHASES.has(normalized) ? normalized : 'phase7';
}

function createRequirement({
  requirementId,
  kind,
  userText,
  requiredPhase,
  requiredArtifacts = [],
  successPredicate,
  blockingOnMissing = true,
}) {
  return {
    requirement_id: requirementId,
    kind,
    user_text: userText,
    required_phase: phaseToken(requiredPhase),
    required_artifacts: requiredArtifacts,
    success_predicate: successPredicate,
    blocking_on_missing: Boolean(blockingOnMissing),
  };
}

function buildRequestMaterials(task, featureId) {
  const materials = [
    {
      material_id: `material-feature-${featureId}`,
      material_type: 'feature_id',
      source_value: featureId,
      role: 'primary_feature',
      must_read: true,
      must_summarize: false,
    },
  ];
  const confluenceUrl = String(task.seed_confluence_url || '').trim();
  if (confluenceUrl) {
    materials.push({
      material_id: `material-confluence-${featureId}`,
      material_type: 'confluence_url',
      source_value: confluenceUrl,
      role: 'primary_design_doc',
      must_read: true,
      must_summarize: false,
    });
  }
  for (const issueKey of normalizeIssueKeys(task.supporting_issue_keys)) {
    materials.push({
      material_id: `material-support-${issueKey}`,
      material_type: 'jira_issue',
      source_value: issueKey,
      role: 'supporting_issue',
      must_read: true,
      must_summarize: true,
    });
  }
  for (const topic of normalizeTopics(task.deep_research_topics)) {
    materials.push({
      material_id: `material-research-${topic}`,
      material_type: 'research_topic',
      source_value: topic,
      role: 'deep_research_topic',
      must_read: true,
      must_summarize: true,
    });
  }
  return materials;
}

function buildRequestCommands() {
  return [
    {
      command_id: 'cmd-research-tool-order',
      policy_type: 'tool_order',
      command_text: 'use tavily-search before confluence for deep research',
      enforced_by_phase: 'phase3',
      failure_message: 'Deep research must execute tavily-search before any confluence fallback.',
    },
    {
      command_id: 'cmd-support-mode-guardrail',
      policy_type: 'mode_guardrail',
      command_text: 'keep supporting issues in context_only_no_defect_analysis mode',
      enforced_by_phase: 'phase0',
      failure_message: 'Supporting issues are context evidence only and must not enter defect-analysis mode.',
    },
    {
      command_id: 'cmd-support-relation-expansion',
      policy_type: 'relation_expansion',
      command_text: 'expand parent plus linked inward and linked outward support-issue relations',
      enforced_by_phase: 'phase1',
      failure_message: 'Supporting issue digestion must include parent chain and linked relations.',
    },
  ];
}

function buildRequestRequirements(task, featureId) {
  const requirements = [];
  const confluenceUrl = String(task.seed_confluence_url || '').trim();
  if (confluenceUrl) {
    requirements.push(createRequirement({
      requirementId: 'req-read-primary-confluence',
      kind: 'read_material',
      userText: `read the primary Confluence page ${confluenceUrl}`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/confluence_design_${featureId}.md`],
      successPredicate: 'primary confluence evidence exists',
    }));
  }

  const supportKeys = normalizeIssueKeys(task.supporting_issue_keys);
  for (const issueKey of supportKeys) {
    requirements.push(createRequirement({
      requirementId: `req-read-support-issue-${issueKey}`,
      kind: 'read_material',
      userText: `read Jira issue ${issueKey}`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_summary_${issueKey}_${featureId}.md`],
      successPredicate: 'supporting issue summary exists',
    }));
    requirements.push(createRequirement({
      requirementId: `req-read-support-description-${issueKey}`,
      kind: 'read_material',
      userText: `read the ${issueKey} description`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_summary_${issueKey}_${featureId}.md`],
      successPredicate: 'supporting issue summary captures description evidence',
    }));
    requirements.push(createRequirement({
      requirementId: `req-read-support-links-${issueKey}`,
      kind: 'read_material',
      userText: `read linked issues for ${issueKey}`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_relation_map_${featureId}.md`],
      successPredicate: 'supporting issue relation map includes linked issues',
    }));
    requirements.push(createRequirement({
      requirementId: `req-read-support-parent-${issueKey}`,
      kind: 'read_material',
      userText: `read parent issues for ${issueKey}`,
      requiredPhase: 'phase1',
      requiredArtifacts: [`context/supporting_issue_relation_map_${featureId}.md`],
      successPredicate: 'supporting issue relation map includes parent chain',
    }));
    requirements.push(createRequirement({
      requirementId: `req-summarize-support-${issueKey}`,
      kind: 'summarize_material',
      userText: `summarize ${issueKey} and its relations`,
      requiredPhase: 'phase1',
      requiredArtifacts: [
        `context/supporting_issue_summary_${issueKey}_${featureId}.md`,
        `context/supporting_issue_summary_${featureId}.md`,
      ],
      successPredicate: 'per-issue and aggregate support summaries exist',
    }));
  }

  if (supportKeys.length > 0) {
    requirements.push(createRequirement({
      requirementId: 'req-save-support-summary',
      kind: 'summarize_material',
      userText: 'save the support summary for future reference',
      requiredPhase: 'phase1',
      requiredArtifacts: [
        `context/supporting_issue_relation_map_${featureId}.md`,
        `context/supporting_issue_summary_${featureId}.md`,
      ],
      successPredicate: 'support relation map and aggregate support summary exist',
    }));
    requirements.push(createRequirement({
      requirementId: 'req-support-only-mode',
      kind: 'preserve_mode',
      userText: 'keep supporting issues in support-only mode',
      requiredPhase: 'phase0',
      requiredArtifacts: [`context/supporting_issue_request_${featureId}.md`],
      successPredicate: 'supporting issue policy is context_only_no_defect_analysis',
    }));
    requirements.push(createRequirement({
      requirementId: 'req-no-defect-analysis',
      kind: 'preserve_mode',
      userText: 'do not enter defect-analysis mode',
      requiredPhase: 'phase1',
      requiredArtifacts: [
        `context/supporting_issue_request_${featureId}.md`,
        `context/supporting_issue_summary_${featureId}.md`,
      ],
      successPredicate: 'no defect-analysis artifacts or routing appear in the workflow',
    }));
  }

  const topicRequirements = {
    report_editor_workstation_functionality: {
      id: 'req-research-report-editor-workstation',
      text: 'research report-editor functionality in Workstation',
      artifact: `context/deep_research_tavily_report_editor_workstation_${featureId}.md`,
    },
    report_editor_library_vs_workstation_gap: {
      id: 'req-research-library-vs-workstation-gap',
      text: 'research the Library vs Workstation report-editor gap',
      artifact: `context/deep_research_tavily_library_vs_workstation_gap_${featureId}.md`,
    },
  };
  for (const topic of normalizeTopics(task.deep_research_topics)) {
    const config = topicRequirements[topic] || {
      id: `req-research-${topic}`,
      text: `research ${topic}`,
      artifact: `context/deep_research_tavily_${topic}_${featureId}.md`,
    };
    requirements.push(createRequirement({
      requirementId: config.id,
      kind: 'perform_research',
      userText: config.text,
      requiredPhase: 'phase3',
      requiredArtifacts: [config.artifact],
      successPredicate: 'tavily-first research artifact exists',
    }));
  }
  if (normalizeTopics(task.deep_research_topics).length > 0) {
    requirements.push(createRequirement({
      requirementId: 'req-research-tool-order',
      kind: 'run_command_policy',
      userText: 'use tavily-search before confluence',
      requiredPhase: 'phase3',
      requiredArtifacts: [`context/deep_research_synthesis_report_editor_${featureId}.md`],
      successPredicate: 'tavily evidence recorded before any confluence fallback',
    }));
  }
  return requirements;
}

export function applyRequestModel(task, featureId = task?.feature_id || '') {
  const normalizedFeatureId = String(featureId || task?.feature_id || '').trim();
  task.primary_feature_id = String(task.primary_feature_id || normalizedFeatureId || '').trim();
  parseRawRequestText(task);
  task.seed_confluence_url = String(task.seed_confluence_url || '').trim() || null;
  ensureRequestedSourceFamilies(task);
  task.supporting_issue_keys = normalizeIssueKeys(task.supporting_issue_keys);
  task.supporting_issue_policy = String(task.supporting_issue_policy || DEFAULT_SUPPORTING_ISSUE_POLICY).trim();
  task.deep_research_policy = String(task.deep_research_policy || DEFAULT_DEEP_RESEARCH_POLICY).trim();
  task.deep_research_topics = normalizeTopics(task.deep_research_topics);
  task.supporting_summary_required = task.supporting_issue_keys.length > 0;
  task.request_fulfillment_required = task.request_fulfillment_required !== false;
  task.request_materials = replaceGeneratedRecords(
    task.request_materials,
    buildRequestMaterials(task, normalizedFeatureId),
    'material_id',
    (id) => hasGeneratedPrefix(id, GENERATED_REQUEST_MATERIAL_PREFIXES),
  );
  task.request_commands = replaceGeneratedRecords(
    task.request_commands,
    buildRequestCommands(),
    'command_id',
    (id) => GENERATED_REQUEST_COMMAND_IDS.has(id),
  );
  task.request_requirements = replaceGeneratedRecords(
    task.request_requirements,
    buildRequestRequirements(task, normalizedFeatureId),
    'requirement_id',
    (id) => hasGeneratedPrefix(id, GENERATED_REQUEST_REQUIREMENT_PREFIXES),
  );
  return task;
}

export function buildRequestFulfillmentModel(task, featureId = task?.feature_id || '') {
  const normalizedFeatureId = String(featureId || task?.feature_id || '').trim();
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : [];
  return {
    feature_id: normalizedFeatureId,
    generated_at: nowIso(),
    requirements: requirements.map((requirement) => ({
      requirement_id: requirement.requirement_id,
      user_text: requirement.user_text,
      required_phase: phaseToken(requirement.required_phase),
      required_artifacts: requirement.required_artifacts || [],
      blocking_on_missing: Boolean(requirement.blocking_on_missing),
      status: 'pending',
      evidence_artifacts: [],
      blocker_or_waiver_reason: '',
    })),
  };
}

export function resolveLegacyRunDir(featureId) {
  return resolve(resolveCanonicalSkillRoot(), 'runs', featureId);
}

async function maybeMigrateLegacyRun(featureId, runDir) {
  const override = String(process.env.FQPO_RUN_DIR || '').trim();
  if (override) {
    return { migrated: false, legacyRunDir: '' };
  }

  const canonicalExists = await fileExists(runDir);
  const legacyRunDir = resolveLegacyRunDir(featureId);
  const legacyExists = await fileExists(legacyRunDir);

  if (canonicalExists && legacyExists) {
    throw new Error(
      `MIGRATION_CONFLICT: Both canonical run (${runDir}) and legacy run (${legacyRunDir}) exist. ` +
      `Resolve manually by removing one or set FQPO_RUN_DIR to choose explicitly.`
    );
  }

  if (!canonicalExists && legacyExists) {
    throw new Error(
      `MIGRATION_REQUIRED: Legacy run exists at ${legacyRunDir} but canonical location ${runDir} is empty. ` +
      `Run migration script first before proceeding.`
    );
  }

  return { migrated: false, legacyRunDir: '' };
}

async function safeReadDir(path) {
  try {
    return await readdir(path);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function listLatestDraftsByPhase(runDir) {
  const draftsDir = join(runDir, 'drafts');
  const entries = await safeReadDir(draftsDir);
  const latest = new Map();

  for (const name of entries) {
    const match = name.match(/^qa_plan_(phase\d+(?:_\d+)?[abc]?|subcategory)_r(\d+)\.md$/);
    if (!match) continue;
    const phaseId = normalizeDraftPhase(match[1]);
    const round = Number(match[2]);
    const current = latest.get(phaseId);
    if (!current || round > current.round) {
      latest.set(phaseId, {
        phaseId,
        round,
        relativePath: join('drafts', name),
      });
    }
  }

  return latest;
}

function normalizeDraftPhase(rawPhase) {
  return rawPhase === 'subcategory' ? 'phase4a' : rawPhase;
}

function parseRoundFromDraftName(name) {
  const match = String(name || '').match(/_r(\d+)\.md$/);
  return match ? Number(match[1]) : 0;
}

// Pipeline order for latest-draft discovery (lost-task.json recovery). Includes
// phase4_5 (XF audit) between phase4b and phase5a so a post-XF draft is not
// silently passed over in favor of the older phase4b draft. Distinct from
// ROUND_TRACKED_PHASES, which drives *_disk_round bookkeeping (phase4_5 has no
// disk-round counter and is intentionally excluded there).
// Item 003 fix round 3 (finding 1): includes phase4c (between 4a and 4b, its pipeline slot)
// so lost-task.json recovery reconstructs the COMPRESSED draft instead of silently falling
// back to the pre-compress phase4a candidate when a run died right after 4c.
const DRAFT_DISCOVERY_ORDER = ['phase4a', 'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6'];

function findLatestDiscoveredDraft(draftsByPhase) {
  let latest = null;
  for (const phaseId of DRAFT_DISCOVERY_ORDER) {
    const draft = draftsByPhase.get(phaseId);
    if (!draft) continue;
    latest = draft;
  }
  return latest;
}

export function createInitialTaskState(featureId) {
  return defaultTask(featureId, 'run-0')
}

export function applyFigmaUrlSeed(task, figmaUrl) {
  const trimmed = String(figmaUrl ?? '').trim()
  if (!trimmed) return task
  if (task.seed_figma_url) return task
  return { ...task, seed_figma_url: trimmed }
}
