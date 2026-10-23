#!/usr/bin/env node
/**
 * Phase 2: Defect-analysis coordination - inspect, reuse, or spawn.
 *
 * Two-step spawn flow tracked via task.phase2_step:
 *   1. Invoke defects-analysis (when needed) — step: 'defects_analysis_spawned'
 *   2. Spawn defect-summary LLM subagent — step: 'defect_summary_spawned'
 *   3. --post after step 2: validate output, finalize task state
 */

import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { emitQaPlansDefectSummary } from './qaPlansDefectSummary.mjs';
import { resolveQaSummaryRepoRoot } from '../repo-paths/resolveQaSummaryRepoRoot.mjs';
import {
  buildSubagentPrompt,
  buildManifest,
} from './build_defect_summary_spawn_manifest.mjs';

async function safeReadJson(path) {
  try {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function resolveRunRoot(path, runDir) {
  if (!path || path.startsWith('/')) return path;
  const repoRoot = resolveQaSummaryRepoRoot(runDir);
  return join(repoRoot, path);
}

function resolveDefaultDefectsRunRoot(runDir) {
  return join(resolveQaSummaryRepoRoot(runDir), 'output', 'defects-analysis');
}

async function classifyDefectContext(defectsRunDir, defectFinalPath) {
  const { existsSync } = await import('node:fs');
  if (existsSync(defectFinalPath)) {
    return {
      kind: 'defect_final_exists',
      defects_run_dir: defectsRunDir,
      defect_report_path: defectFinalPath,
      userChoice: null,
      updated_at: new Date().toISOString(),
    };
  }
  const draftPath = join(defectsRunDir, `${defectsRunDir.split('/').at(-1)}_REPORT_DRAFT.md`);
  if (existsSync(draftPath)) {
    return {
      kind: 'defect_draft_exists',
      defects_run_dir: defectsRunDir,
      defect_report_path: draftPath,
      userChoice: null,
      updated_at: new Date().toISOString(),
    };
  }
  const jiraRawPath = join(defectsRunDir, 'context', 'jira_raw.json');
  if (existsSync(jiraRawPath)) {
    const jiraRaw = await safeReadJson(jiraRawPath);
    if (Array.isArray(jiraRaw?.issues) && jiraRaw.issues.length === 0) {
      return {
        kind: 'no_defects_found',
        defects_run_dir: defectsRunDir,
        defect_report_path: null,
        userChoice: null,
        updated_at: new Date().toISOString(),
      };
    }
  }
  return {
    kind: 'no_defect_artifacts',
    defects_run_dir: defectsRunDir,
    defect_report_path: null,
    userChoice: null,
    updated_at: new Date().toISOString(),
  };
}

async function hasDefectArtifacts(defectsRunDir, featureKey) {
  const { existsSync } = await import('node:fs');
  return [
    join(defectsRunDir, `${featureKey}_REPORT_FINAL.md`),
    join(defectsRunDir, `${featureKey}_REPORT_DRAFT.md`),
    // Artifacts the downstream defect-summary subagent reads (priority order):
    // context/defect_index.json (primary), context/jira_raw.json (fallback).
    join(defectsRunDir, 'context', 'defect_index.json'),
    join(defectsRunDir, 'context', 'jira_raw.json'),
  ].some((path) => existsSync(path));
}

async function resolveDefectSummaryRunDir({
  configuredRunDir,
  defaultRunDir,
  featureKey,
  defectContextState = {},
}) {
  if (defectContextState.userChoice === 'reuse_existing_defects') return configuredRunDir;
  if (defectContextState.userChoice === 'regenerate_defects') {
    return (await hasDefectArtifacts(defaultRunDir, featureKey)) ? defaultRunDir : configuredRunDir;
  }
  if (configuredRunDir === defaultRunDir) return configuredRunDir;
  if (await hasDefectArtifacts(configuredRunDir, featureKey)) return configuredRunDir;
  if (await hasDefectArtifacts(defaultRunDir, featureKey)) return defaultRunDir;
  return configuredRunDir;
}

async function emitDefectSummarySpawn({ featureKey, runDir, task, taskPath, defectSummaryRunDir }) {
  const ts = new Date().toISOString();
  const updatedTask = {
    ...task,
    phase2_step: 'defect_summary_spawned',
    updated_at: ts,
  };
  await writeFile(taskPath, `${JSON.stringify(updatedTask, null, 2)}\n`, 'utf8');

  const { join: pathJoin, dirname } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const SKILL_ROOT = pathJoin(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const schemaRefPath = pathJoin(SKILL_ROOT, 'references', 'planner-and-defects.md');

  const { existsSync } = await import('node:fs');
  const candidateFeaturePrsPath = pathJoin(runDir, 'context', 'feature_prs.json');
  const featurePrsPath = existsSync(candidateFeaturePrsPath) ? candidateFeaturePrsPath : null;

  const prompt = buildSubagentPrompt({
    featureKey,
    runDir,
    defectsRunDir: defectSummaryRunDir,
    schemaRefPath,
    featurePrsPath,
  });
  const manifest = buildManifest(prompt);

  const manifestPath = pathJoin(runDir, 'phase2_defect_summary_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`SPAWN_MANIFEST: ${manifestPath}`);
  return 0;
}

const OPEN_STATUSES = new Set(['Open', 'In Progress', 'To Do', 'In Review']);
const RESOLVED_STATUSES = new Set(['Resolved', 'Closed', 'Done']);

export function filterFeatureKeyFromSummary(summary, featureKey) {
  const defects = (summary?.defects ?? []).filter((d) => d.key !== featureKey);
  const openDefects = defects.filter((d) => OPEN_STATUSES.has(d.status)).length;
  const resolvedDefects = defects.filter((d) => RESOLVED_STATUSES.has(d.status)).length;
  return {
    ...summary,
    totalDefects: defects.length,
    openDefects,
    resolvedDefects,
    noDefectsFound: defects.length === 0,
    defects,
  };
}

export async function runPhase2(featureKey, runDir, mode = 'main', deps = {}) {
  const taskPath = join(runDir, 'task.json');
  let task = {};
  try {
    const raw = await readFile(taskPath, 'utf8');
    task = JSON.parse(raw);
  } catch {
    console.error('BLOCKED: Missing task.json.');
    return 2;
  }

  if (task.qa_plans_run_dir && mode !== '--post') return emitQaPlansDefectSummary({ featureKey, runDir, task });
  const defectsRunRoot = task.qa_plans_run_dir ? runDir : resolveRunRoot(task.defects_run_root, runDir);
  if (!defectsRunRoot) {
    console.error('BLOCKED: Missing config-resolved defects_run_root in task.json');
    return 2;
  }

  const defectsRunDir = join(defectsRunRoot, featureKey);
  const defaultDefectsRunDir = join(resolveDefaultDefectsRunRoot(runDir), featureKey);

  // --post after defect-summary LLM spawn: validate output and finalize
  if (mode === '--post' && task.phase2_step === 'defect_summary_spawned') {
    const { existsSync } = await import('node:fs');
    const defectSummaryPath = join(runDir, 'context', 'defect_summary.json');
    const noDefectsPath = join(runDir, 'context', 'no_defects.json');

    // Filter the feature key from defect_summary.json BEFORE signalling done
    if (existsSync(defectSummaryPath)) {
      let parsedSummary = null;
      try {
        const raw = await readFile(defectSummaryPath, 'utf8');
        parsedSummary = JSON.parse(raw);
      } catch {
        console.error('BLOCKED: defect_summary.json exists but is not valid JSON. Remove or repair it before retrying.');
        return 2;
      }
      if (Array.isArray(parsedSummary.defects)) {
        const filtered = filterFeatureKeyFromSummary(parsedSummary, featureKey);
        if (filtered.defects.length === 0) {
          await writeFile(
            noDefectsPath,
            `${JSON.stringify({ noDefectsFound: true, totalDefects: 0, openDefects: 0, resolvedDefects: 0, defects: [], prs: filtered.prs ?? [] }, null, 2)}\n`,
            'utf8'
          );
          await unlink(defectSummaryPath);
        } else if (
          filtered.totalDefects !== parsedSummary.totalDefects ||
          filtered.openDefects !== parsedSummary.openDefects ||
          filtered.resolvedDefects !== parsedSummary.resolvedDefects ||
          filtered.defects.length !== parsedSummary.defects.length
        ) {
          await writeFile(defectSummaryPath, `${JSON.stringify(filtered, null, 2)}\n`, 'utf8');
        }
      }
    }

    if (!existsSync(defectSummaryPath) && !existsSync(noDefectsPath)) {
      console.error(
        'BLOCKED: Defect summary subagent did not produce defect_summary.json or no_defects.json.'
      );
      return 2;
    }

    const ts = new Date().toISOString();
    task.current_phase = 'phase2';
    task.phase2_step = 'done';
    task.updated_at = ts;
    await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');

    const runPath = join(runDir, 'run.json');
    let run = {};
    try {
      const raw = await readFile(runPath, 'utf8');
      run = JSON.parse(raw);
    } catch {
      /* ignore */
    }
    run.defect_context_resolved_at = ts;
    run.subtask_timestamps = run.subtask_timestamps || {};
    run.subtask_timestamps.defects_analysis = ts;
    run.updated_at = ts;
    await writeFile(runPath, `${JSON.stringify(run, null, 2)}\n`, 'utf8');

    console.log('PHASE2_DONE');
    return 0;
  }

  // Pre-spawn: classify defect context and decide next step
  if (mode !== '--post') {
    const defectFinal = join(defectsRunDir, `${featureKey}_REPORT_FINAL.md`);
    const state = await classifyDefectContext(defectsRunDir, defectFinal);
    await writeFile(
      join(runDir, 'context', 'defect_context_state.json'),
      `${JSON.stringify(state, null, 2)}\n`,
      'utf8'
    );

    const needsReuseChoice =
      (state.kind === 'defect_final_exists' || state.kind === 'defect_draft_exists') &&
      !state.userChoice;
    if (needsReuseChoice) {
      const userChoice = process.env.DEFECT_REUSE_CHOICE;
      if (userChoice === 'reuse_existing_defects' || userChoice === 'regenerate_defects') {
        state.userChoice = userChoice;
        await writeFile(
          join(runDir, 'context', 'defect_context_state.json'),
          `${JSON.stringify(state, null, 2)}\n`,
          'utf8'
        );
      } else {
        const hint =
          state.kind === 'defect_draft_exists'
            ? 'Draft exists. Set DEFECT_REUSE_CHOICE=reuse_existing_defects (draft-based) or DEFECT_REUSE_CHOICE=regenerate_defects and re-run.'
            : 'Set DEFECT_REUSE_CHOICE=reuse_existing_defects or DEFECT_REUSE_CHOICE=regenerate_defects and re-run.';
        console.error(`BLOCKED: ${hint}`);
        return 2;
      }
    }

    if (state.kind === 'no_defect_artifacts' || state.userChoice === 'regenerate_defects') {
      // Step 1: invoke defects-analysis synchronously
      const repoRoot = resolveQaSummaryRepoRoot(runDir);
      const defectsOrchestratorPath = join(
        repoRoot,
        'skills',
        'defects-analysis',
        'scripts',
        'orchestrate.sh'
      );
      const { existsSync } = await import('node:fs');
      if (!existsSync(defectsOrchestratorPath)) {
        console.error(
          `BLOCKED: defects-analysis orchestrator not found at ${defectsOrchestratorPath}. Ensure skills/defects-analysis is present.`
        );
        return 2;
      }
      console.log(`[phase2] Invoking defects-analysis for ${featureKey}...`);
      const runDefectsAnalysis =
        deps.runDefectsAnalysis ||
        (() =>
          spawnSync('bash', [defectsOrchestratorPath, featureKey], {
            stdio: 'inherit',
            cwd: repoRoot,
            timeout: 300_000, // 5-minute watchdog
          }));
      const result = runDefectsAnalysis({ featureKey, defectsOrchestratorPath, repoRoot });
      if (result.error) {
        console.error(
          `BLOCKED: defects-analysis failed to spawn: ${result.error.message}`
        );
        return 2;
      }
      if (result.status !== 0) {
        console.error(
          `BLOCKED: defects-analysis failed (exit ${result.status}). Fix defects-analysis run then retry.`
        );
        return 2;
      }

      // Artifact-existence gate.
      //
      // defects-analysis exits 0 at its FIRST SPAWN_MANIFEST (see skills/defects-analysis/scripts/orchestrate.sh)
      // WITHOUT producing any artifacts — nobody dispatches the child's manifest in
      // this synchronous invoke. A status-0 return therefore does NOT imply the
      // defect run actually completed. Without this gate, phase 2 would proceed to
      // the defect-summary subagent, which reads an empty dir and emits a
      // plausible-but-wrong "no defects found" summary.
      //
      // Require the artifacts the downstream defect-summary subagent actually reads
      // (context/defect_index.json or context/jira_raw.json) or a produced report
      // (<KEY>_REPORT_FINAL.md / <KEY>_REPORT_DRAFT.md), matching hasDefectArtifacts.
      if (!(await hasDefectArtifacts(defectsRunDir, featureKey))) {
        console.error(
          `BLOCKED: defects-analysis produced no consumable artifacts for ${featureKey} under ${defectsRunDir}.\n` +
          '  defects-analysis cannot be auto-run to completion here\n' +
          '  (it exits at its first SPAWN_MANIFEST with no artifacts). Run the defects-analysis skill\n' +
          `  separately to completion for ${featureKey}, or point DEFECTS_RUN_ROOT at an existing\n` +
          '  defects-analysis run, then re-run phase 2.'
        );
        return 2;
      }

      const ts = new Date().toISOString();
      task.phase2_step = 'defects_analysis_spawned';
      task.updated_at = ts;
      await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');

      // Re-classify defect state so downstream reads see accurate kind (not stale 'no_defect_artifacts')
      const freshState = await classifyDefectContext(
        defectsRunDir,
        join(defectsRunDir, `${featureKey}_REPORT_FINAL.md`)
      );
      await writeFile(
        join(runDir, 'context', 'defect_context_state.json'),
        `${JSON.stringify(freshState, null, 2)}\n`,
        'utf8'
      );
    }
  }

  // --post after defects-analysis invoke, or pre-spawn with existing defect artifacts:
  // both paths emit the defect-summary LLM spawn manifest
  const state = (await safeReadJson(join(runDir, 'context', 'defect_context_state.json'))) ?? {};
  const defectSummaryRunDir = await resolveDefectSummaryRunDir({
    configuredRunDir: defectsRunDir,
    defaultRunDir: defaultDefectsRunDir,
    featureKey,
    defectContextState: state,
  });

  return emitDefectSummarySpawn({ featureKey, runDir, task, taskPath, defectSummaryRunDir });
}

async function main() {
  const featureKey = process.argv[2];
  const runDir = process.argv[3];
  const mode = process.argv[4] || 'main';
  if (!featureKey || !runDir) {
    console.error('Usage: phase2.mjs <feature-key> <run-dir> [--post]');
    process.exit(1);
  }
  const code = await runPhase2(featureKey, runDir, mode);
  process.exit(code);
}

if (process.argv[1]?.includes('phase2.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
