#!/usr/bin/env node
/**
 * Phase 0: Initialize task.json, run.json, planner lookup config.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveQaPlansArtifact } from '../planner-artifacts/qaPlansArtifact.mjs';
import { detectReportState } from './detectReportState.mjs';
import { resolveQaSummaryRepoRoot } from '../repo-paths/resolveQaSummaryRepoRoot.mjs';

const _dirname = dirname(fileURLToPath(import.meta.url));

function nowIso() {
  return new Date().toISOString();
}

function getCanonicalOptions(reportState) {
  switch (reportState) {
    case 'FINAL_EXISTS':
      return ['use_existing', 'smart_refresh', 'full_regenerate'];
    case 'DRAFT_EXISTS':
      return ['resume', 'smart_refresh', 'full_regenerate'];
    case 'CONTEXT_ONLY':
      return ['generate_from_cache', 'smart_refresh', 'full_regenerate'];
    case 'FRESH':
      return ['proceed'];
    default:
      return null;
  }
}

function chooseMode(reportState, refreshMode) {
  if (refreshMode) return refreshMode;
  switch (reportState) {
    case 'FINAL_EXISTS': return 'use_existing';
    case 'DRAFT_EXISTS': return 'resume';
    case 'CONTEXT_ONLY': return 'generate_from_cache';
    default: return 'proceed';
  }
}

function normalizeOptionalBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'y'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n'].includes(normalized)) return false;
  return null;
}

async function safeReadTask(taskPath) {
  try {
    const raw = await readFile(taskPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function archiveRun(runDir, featureKey) {
  const { execSync } = await import('node:child_process');
  const scriptDir = join(_dirname, '..', '..');
  execSync(`bash "${scriptDir}/archive_run.sh" "${runDir}" "${featureKey}"`, {
    stdio: 'inherit',
  });
}

export async function runPhase0(featureKey, runDir, input = {}) {
  const skillRoot = join(_dirname, '..', '..', '..');
  const configPath = join(skillRoot, 'config', 'runtime-sources.json');
  const taskPath = join(runDir, 'task.json');
  const existingTask = await safeReadTask(taskPath);
  const finalPath = join(runDir, `${featureKey}_QA_SUMMARY_FINAL.md`);

  let runtimeSources = { planner_run_root: '', defects_run_root: '' };
  try {
    const raw = await readFile(configPath, 'utf8');
    runtimeSources = JSON.parse(raw);
  } catch {
    // use defaults from design
    runtimeSources = {
      planner_run_root: 'output/qa-plan-orchestrator',
      defects_run_root: 'output/defects-analysis',
    };
  }

  const plannerRunRoot = input.planner_run_root || runtimeSources.planner_run_root;
  const defectsRunRoot = input.defects_run_root || runtimeSources.defects_run_root;

  // Parse parent_page_id from confluence URL if provided
  let parentPageId = input.parent_page_id || null;
  if (!parentPageId && input.confluence_parent_url) {
    const urlMatch = String(input.confluence_parent_url).match(/\/pages\/(\d+)(?:\/|$)/);
    if (urlMatch) parentPageId = urlMatch[1];
  }

  const reportState = detectReportState(runDir, featureKey);
  const canonicalOptions = getCanonicalOptions(reportState);
  const skipNotification = normalizeOptionalBoolean(input.skip_notification);

  if (
    existingTask?.overall_status === 'completed' &&
    existingTask?.selected_mode === 'use_existing' &&
    reportState === 'FINAL_EXISTS'
  ) {
    await readFile(finalPath, 'utf8');
    console.log('PHASE0_USE_EXISTING');
    return 0;
  }

  if (input.refresh_mode && canonicalOptions && !canonicalOptions.includes(input.refresh_mode)) {
    console.error(
      `BLOCKED: REPORT_STATE=${reportState}. REFRESH_MODE must be one of: ${canonicalOptions.join(', ')}`
    );
    return 2;
  }

  const selectedMode = chooseMode(reportState, input.refresh_mode);

  if (selectedMode === 'use_existing' && reportState === 'FINAL_EXISTS') {
    console.log('PHASE0_USE_EXISTING');
    return 0;
  }

  if (selectedMode === 'smart_refresh' || selectedMode === 'full_regenerate') {
    await archiveRun(runDir, featureKey);
  }

  let resolvedPlanPath = null;
  const qaPlansRunDir = input.qa_plans_run_dir || existingTask?.qa_plans_run_dir || null;
  if (qaPlansRunDir) {
    try {
      resolvedPlanPath = (await resolveQaPlansArtifact({ featureKey, qaPlansRunDir })).planPath;
    } catch (error) {
      console.error(`BLOCKED: ${error.message}`);
      return 2;
    }
  }

  if (selectedMode === 'proceed') {
    const { existsSync } = await import('node:fs');
    const repoRoot = resolveQaSummaryRepoRoot(runDir);

    // 1a. QA plan check — run-scoped since S0, so the plan sits under the run
    // the `latest` pointer names, not under the feature directory itself.
    const { resolveLatestRunDirIn } = await import('../../../../../lib/run-trace/resolveRunDir.mjs');
    const plannerFeatureRunDir =
      resolveLatestRunDirIn({ outputRoot: join(repoRoot, plannerRunRoot), feature: featureKey })
      || join(repoRoot, plannerRunRoot, featureKey);
    const planPath = resolvedPlanPath || (input.planner_plan_path
      ? resolve(input.planner_plan_path)
      : join(plannerFeatureRunDir, 'qa_plan_final.md'));
    const planFound = existsSync(planPath);

    // 1b. Confluence info check
    const hasPageUrl   = !!(process.env.CONFLUENCE_PAGE_URL   || input.confluence_page_url);
    const hasPageId    = !!(process.env.CONFLUENCE_PAGE_ID    || input.confluence_page_id);
    const hasParentUrl = !!(process.env.CONFLUENCE_PARENT_URL || input.confluence_parent_url);
    const hasParentId  = !!(process.env.PARENT_PAGE_ID        || parentPageId);
    const confluenceProvided = hasPageUrl || hasPageId || hasParentUrl || hasParentId;

    // BLOCKED if either missing
    const blockers = [];
    if (!planFound) blockers.push(
      `QA plan not found: ${planPath}\n` +
      `  → Run qa-plan-orchestrator for ${featureKey}, or set PLANNER_PLAN_PATH=<path>`
    );
    if (!confluenceProvided) blockers.push(
      `Confluence page not provided\n` +
      `  → To update existing page: CONFLUENCE_PAGE_URL=<url>\n` +
      `  → To create new child page: CONFLUENCE_PARENT_URL=<parent-url>`
    );
    if (blockers.length > 0) {
      console.error(
        `BLOCKED: Missing required inputs:\n` +
        blockers.map((b, i) => `  ${i + 1}. ${b}`).join('\n')
      );
      return 2;
    }

    resolvedPlanPath = planPath;

    // 2. Infer publish_mode from which confluence info was supplied
    if (!input.publish_mode && !process.env.PUBLISH_MODE) {
      if (hasPageUrl || hasPageId) {
        input = { ...input, publish_mode: 'update_existing' };
      } else if (hasParentUrl || hasParentId) {
        input = { ...input, publish_mode: 'create_new' };
      }
    }

    // 3. Defects-analysis preview (informational)
    const defectsDir = join(repoRoot, defectsRunRoot, featureKey);
    const defectFinal = join(defectsDir, `${featureKey}_REPORT_FINAL.md`);
    const defectDraft = join(defectsDir, `${featureKey}_REPORT_DRAFT.md`);
    if (existsSync(defectFinal) || existsSync(defectDraft)) {
      console.log(
        `[phase0] Found existing defects-analysis for ${featureKey}. ` +
        `Phase 2 will ask: reuse or regenerate? ` +
        `(set DEFECT_REUSE_CHOICE=reuse_existing_defects or regenerate_defects)`
      );
    } else {
      console.log(
        `[phase0] No defects-analysis found for ${featureKey}. Phase 2 will auto-generate one.`
      );
    }
  }

  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await mkdir(join(runDir, 'archive'), { recursive: true });

  const ts = nowIso();
  const task = {
    feature_key: featureKey,
    run_key: featureKey,
    config_path: configPath,
    report_state: reportState,
    selected_mode: selectedMode,
    qa_plans_run_dir: qaPlansRunDir ? resolve(qaPlansRunDir) : null,
    planner_run_root: plannerRunRoot,
    planner_plan_path: input.planner_plan_path || null,
    planner_plan_resolved_path: resolvedPlanPath,
    planner_summary_path: null,
    feature_overview_table_path: null,
    feature_overview_source: null,
    defects_run_root: defectsRunRoot,
    defect_context_state: null,
    defect_reuse_mode: null,
    // Publish target is operator-supplied configuration captured once, not
    // derived state — carry it across re-runs. phase 0 reruns routinely
    // (orchestrate.sh restarts from phase 0 on every invocation), and once the
    // run leaves FRESH the validation block above is skipped, so nothing would
    // prompt for these again: phase 5 would simply have no target to publish to.
    publish_mode: input.publish_mode || existingTask?.publish_mode || null,
    confluence_target: existingTask?.confluence_target ?? null,
    parent_page_id: parentPageId || existingTask?.parent_page_id || null,
    notification_target: input.notification_target || null,
    skip_notification: skipNotification,
    overall_status: 'in_progress',
    current_phase: 'phase0',
    review_status: null,
    notification_status: 'pending',
    phase1_step: 'planner_resolved',
    feature_design_source: null,
    feature_design_page_id: null,
    feature_prs_source: null,
    feature_prs_count: 0,
    updated_at: ts,
  };

  const run = {
    planner_context_resolved_at: null,
    feature_context_collected_at: null,
    defect_context_resolved_at: null,
    output_generated_at: null,
    review_completed_at: null,
    confluence_published_at: null,
    notification_pending: null,
    subtask_timestamps: {
      feature_context: null,
    },
    updated_at: ts,
  };

  const lookup = {
    featureKey,
    plannerRunRoot,
    planPath: null,
    summaryPath: null,
    configLoaded: true,
    updated_at: ts,
  };

  await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');
  await writeFile(join(runDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`, 'utf8');
  await writeFile(
    join(runDir, 'context', 'planner_artifact_lookup.json'),
    `${JSON.stringify(lookup, null, 2)}\n`,
    'utf8'
  );
  await writeFile(
    join(runDir, 'context', 'planner_artifact_lookup.md'),
    `# Planner Artifact Lookup\n\nPlanner run root: ${plannerRunRoot}\nDefects run root: ${defectsRunRoot}\n`,
    'utf8'
  );

  console.log('PHASE0_DONE');
  return 0;
}

async function main() {
  const featureKey = process.argv[2];
  const runDir = process.argv[3];
  if (!featureKey || !runDir) {
    console.error('Usage: phase0.mjs <feature-key> <run-dir>');
    process.exit(1);
  }
  const input = {
    planner_run_root: process.env.PLANNER_RUN_ROOT,
    defects_run_root: process.env.DEFECTS_RUN_ROOT,
    planner_plan_path: process.env.PLANNER_PLAN_PATH,
    qa_plans_run_dir: process.env.QA_PLANS_RUN_DIR,
    refresh_mode: process.env.REFRESH_MODE,
    publish_mode: process.env.PUBLISH_MODE,
    parent_page_id: process.env.PARENT_PAGE_ID,
    confluence_parent_url: process.env.CONFLUENCE_PARENT_URL,
    confluence_page_url: process.env.CONFLUENCE_PAGE_URL,
    confluence_page_id: process.env.CONFLUENCE_PAGE_ID,
    notification_target: process.env.NOTIFICATION_TARGET,
    skip_notification: process.env.SKIP_NOTIFICATION,
  };
  const code = await runPhase0(featureKey, runDir, input);
  process.exit(code);
}

if (process.argv[1]?.includes('phase0.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
