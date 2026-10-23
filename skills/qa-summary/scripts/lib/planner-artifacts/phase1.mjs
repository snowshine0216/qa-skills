#!/usr/bin/env node
/**
 * Phase 1: Resolve planner artifacts, extract feature overview table.
 *
 * Two-step flow tracked via task.phase1_step:
 *   main/pre-spawn: resolve planner artifacts → emit SPAWN_MANIFEST for Feature Context subagent
 *   --post: validate feature_design.json + feature_prs.json → merge into seeds
 */

import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJiraCli } from './jiraCli.mjs';
import { fetchFeatureChildKeys, mergeFeatureChildKeys } from './featureChildren.mjs';
import { resolvePlannerArtifact } from './resolvePlannerArtifact.mjs';
import { buildFeatureOverviewTable } from './buildFeatureOverviewTable.mjs';
import { persistPlannerResolution } from './persistPlannerResolution.mjs';
import { extractBackgroundSolutionSeed } from '../context-seeds/extractBackgroundSolution.mjs';
import { extractKnownLimitationsSeed } from '../context-seeds/extractKnownLimitations.mjs';
import { mergeFeatureDesignSeed } from '../context-seeds/mergeFeatureDesignSeed.mjs';
import {
  buildFeatureContextPrompt,
  buildFeatureContextManifest,
} from '../context-seeds/build_feature_context_spawn_manifest.mjs';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/**
 * Extract prose from the Jira plain-text view between "**1. Description**" and the next
 * bold-numbered section (e.g. "**2. Use Cases**").  Returns empty string on any failure.
 */
async function fetchJiraDescriptionText(featureKey) {
  try {
    const outcome = runJiraCli(['issue', 'view', featureKey]);
    if (!outcome.ok) {
      console.error(`WARNING: could not read Jira description for ${featureKey} — ${outcome.reason}`);
      return '';
    }
    const text = outcome.stdout;
    const m = text.match(/\*\*1\.\s+Description\*\*[^\n]*\n([\s\S]*?)(?=\*\*\d+\.\s|$)/i);
    if (!m) return '';
    return m[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('('))
      .join(' ')
      .trim();
  } catch {
    return '';
  }
}

/**
 * Build a minimal background/solution seed object from raw Jira description prose.
 */
function buildSeedFromJiraDescription(descriptionText) {
  if (!descriptionText) return { backgroundText: '', problemText: '', solutionText: '', outOfScopeText: '', outOfScopeLines: [], raw: '' };
  const raw = `## Background\n\n${descriptionText}`;
  return {
    backgroundText: descriptionText,
    problemText: descriptionText,
    solutionText: '',
    outOfScopeText: '',
    outOfScopeLines: [],
    raw,
  };
}

function parseFeatureNameFromPlanH1(planMarkdown, featureKey) {
  if (!planMarkdown) return null;
  const lines = String(planMarkdown).split('\n');

  // Strategy 1: H1 with colon-separated summary, e.g. "# KEY: Summary" or "# Feature QA Plan — KEY: Summary"
  for (const line of lines) {
    const match = line.match(/^#\s+(?:Feature QA Plan\s*(?:—|-)\s*)?([A-Z]+-\d+)\s*:\s*(.+?)\s*$/);
    if (match && match[1] === featureKey) {
      return match[2];
    }
  }

  // Strategy 2: qa-plan-orchestrator header format — "# Feature QA Plan — KEY" with Feature Summary in table
  const h1Match = lines.find((l) => {
    const trimmed = l.trim();
    return /^#\s+(?:Feature QA Plan\s*(?:—|-)\s*)?[A-Z]+-\d+\s*$/.test(trimmed) &&
      trimmed.includes(featureKey);
  });
  if (h1Match) {
    for (const line of lines) {
      const tableMatch = line.match(/^\|\s*Feature Summary\s*\|\s*(.+?)\s*\|\s*$/i);
      if (tableMatch && tableMatch[1] && tableMatch[1].trim() !== '---') {
        return tableMatch[1].trim();
      }
    }
  }

  return null;
}

async function fetchJiraFeatureMeta(featureKey, deps = {}) {
  try {
    if (deps.spawnJira) return deps.spawnJira(featureKey);
    // `--raw` prints the raw Jira API response. There is no `--output` flag on
    // this CLI; passing one exits non-zero and used to null out every field.
    const outcome = runJiraCli(['issue', 'view', featureKey, '--raw']);
    if (!outcome.ok) {
      console.error(`WARNING: could not read Jira metadata for ${featureKey} — ${outcome.reason}`);
      return null;
    }
    // Parsed in its own try: an unparseable payload (an SSO/HTML error page
    // returned with exit 0, a banner line prepended to the JSON, a truncated
    // response) would otherwise fall to the outer catch and return null, which
    // is indistinguishable from "issue has no fields" -- the exact silent
    // degradation this function was fixed to eliminate.
    let issue;
    try {
      issue = JSON.parse(outcome.stdout);
    } catch (err) {
      console.error(
        `WARNING: could not parse Jira metadata for ${featureKey} — ${err.message}. ` +
          `First 200 chars of response: ${outcome.stdout.slice(0, 200)}`
      );
      return null;
    }
    const fields = issue.fields || issue;
    const fixVersions = fields.fixVersions || [];
    const release = fixVersions[0]?.name || null;
    const qaOwner =
      fields.customfield_qa_owner?.displayName ||
      fields.customfield_qa_owner?.name ||
      fields['QA Owner']?.displayName ||
      fields['QA Owner']?.name ||
      fields.qa_owner ||
      null;
    const summary = fields.summary || null;
    const seDesign =
      fields.customfield_se_design?.displayName ||
      fields['SE Design']?.displayName ||
      fields.customfield_se_design?.name ||
      fields['SE Design']?.name ||
      null;
    const uxDesign =
      fields.customfield_ux_design?.displayName ||
      fields['UX Design']?.displayName ||
      fields.customfield_ux_design?.name ||
      fields['UX Design']?.name ||
      null;
    const subtasks = (fields.subtasks || []).map((s) => s.key).filter(Boolean);
    return { release, qa_owner: qaOwner, summary, se_design: seDesign, ux_design: uxDesign, subtasks };
  } catch {
    return null;
  }
}

async function runPhase1Post(featureKey, runDir) {
  const taskPath = join(runDir, 'task.json');
  let task = {};
  try {
    const raw = await readFile(taskPath, 'utf8');
    task = JSON.parse(raw);
  } catch {
    console.error('BLOCKED: Missing task.json.');
    return 2;
  }

  if (task.phase1_step === 'feature_context_done') {
    console.log('PHASE1_ALREADY_DONE');
    return 0;
  }

  if (task.phase1_step !== 'feature_context_spawned') {
    console.error(`BLOCKED: Expected phase1_step 'feature_context_spawned', got '${task.phase1_step}'.`);
    return 2;
  }

  const featureDesignPath = join(runDir, 'context', 'feature_design.json');
  const featurePrsPath = join(runDir, 'context', 'feature_prs.json');

  if (!existsSync(featureDesignPath) && !existsSync(featurePrsPath)) {
    console.error(
      'BLOCKED: Feature context subagent did not produce feature_design.json or feature_prs.json.'
    );
    return 2;
  }

  // Merge feature_design.json into background_solution_seed.json
  const seedPath = join(runDir, 'context', 'background_solution_seed.json');
  let seed = { backgroundText: '', problemText: '', solutionText: '', outOfScopeText: '', outOfScopeLines: [] };
  try {
    seed = JSON.parse(await readFile(seedPath, 'utf8'));
  } catch { /* seed may not exist yet */ }

  let featureDesignSource = null;
  let featureDesignPageId = null;
  if (existsSync(featureDesignPath)) {
    try {
      const design = JSON.parse(await readFile(featureDesignPath, 'utf8'));
      featureDesignSource = design.source || null;
      featureDesignPageId = design.pageId || null;
      const merged = mergeFeatureDesignSeed(seed, design);
      await writeFile(seedPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
      // Only rewrite the markdown seed when merged content is non-empty to avoid wiping existing seed
      const rawMd = merged.backgroundText
        ? `## Background\n\n${merged.backgroundText}\n\n## Problem\n\n${merged.problemText}\n\n## Solution\n\n${merged.solutionText}`
        : null;
      if (rawMd) {
        await writeFile(join(runDir, 'context', 'background_solution_seed.md'), rawMd, 'utf8');
      }
    } catch { /* ignore bad JSON from subagent */ }
  }

  let featurePrsCount = 0;
  let featurePrsSource = null;
  if (existsSync(featurePrsPath)) {
    try {
      const prs = JSON.parse(await readFile(featurePrsPath, 'utf8'));
      featurePrsCount = Array.isArray(prs) ? prs.length : 0;
      const sources = new Set((Array.isArray(prs) ? prs : []).map((p) => p.extractionSource).filter(Boolean));
      featurePrsSource = sources.size > 0 ? [...sources].join(',') : 'empty';
    } catch { /* ignore */ }
  }

  const ts = new Date().toISOString();
  const updatedTask = {
    ...task,
    phase1_step: 'feature_context_done',
    feature_design_source: featureDesignSource,
    feature_design_page_id: featureDesignPageId,
    feature_prs_count: featurePrsCount,
    feature_prs_source: featurePrsSource,
    current_phase: 'phase1',
    updated_at: ts,
  };
  await writeFile(taskPath, `${JSON.stringify(updatedTask, null, 2)}\n`, 'utf8');

  const runPath = join(runDir, 'run.json');
  let run = {};
  try {
    run = JSON.parse(await readFile(runPath, 'utf8'));
  } catch { /* ignore */ }
  const updatedRun = {
    ...run,
    planner_context_resolved_at: run.planner_context_resolved_at || ts,
    feature_context_collected_at: ts,
    subtask_timestamps: { ...(run.subtask_timestamps || {}), feature_context: ts },
    updated_at: ts,
  };
  await writeFile(runPath, `${JSON.stringify(updatedRun, null, 2)}\n`, 'utf8');

  console.log('PHASE1_DONE');
  return 0;
}

export async function runPhase1(featureKey, runDir, mode = 'main') {
  if (mode === '--post') {
    return runPhase1Post(featureKey, runDir);
  }

  const taskPath = join(runDir, 'task.json');
  let task = {};
  try {
    const raw = await readFile(taskPath, 'utf8');
    task = JSON.parse(raw);
  } catch {
    console.error('BLOCKED: Missing task.json. Run Phase 0 first.');
    return 2;
  }

  // Phase 1 already completed once (--post merged feature_design.json into
  // background_solution_seed.json). Re-entering main mode here — e.g. orchestrate.sh
  // re-invoked instead of driving phase1.sh --post directly — must be a no-op:
  // re-deriving the seed from scratch would blindly overwrite the merged content.
  if (task.phase1_step === 'feature_context_done') {
    console.log('PHASE1_ALREADY_DONE');
    return 0;
  }

  const resolved = await resolvePlannerArtifact({
    featureKey,
    plannerRunRoot: task.planner_run_root,
    plannerPlanPath: task.planner_plan_path,
    qaPlansRunDir: task.qa_plans_run_dir,
    runDir,
  });

  if (!resolved.planPath) {
    const expectedPath = resolve(resolved.plannerRunRoot, featureKey, 'qa_plan_final.md');
    console.error(
      `BLOCKED: QA plan not found for ${featureKey}.\n` +
      `Expected path: ${expectedPath}\n` +
      `To fix: run qa-plan-orchestrator for ${featureKey}, or set planner_plan_path to an existing qa_plan_final.md.`
    );
    return 2;
  }

  await writeFile(
    join(runDir, 'context', 'planner_artifact_lookup.json'),
    `${JSON.stringify({ ...resolved, featureOverviewSource: null }, null, 2)}\n`,
    'utf8'
  );
  await writeFile(
    join(runDir, 'context', 'planner_summary_seed.md'),
    resolved.seedMarkdown,
    'utf8'
  );

  const jiraMetaRaw = await fetchJiraFeatureMeta(featureKey);
  const jiraMeta = resolved.source === 'qa-plans'
    ? { ...resolved.featureMetadata, ...Object.fromEntries(Object.entries(jiraMetaRaw || {}).filter(([, value]) => value != null)) }
    : jiraMetaRaw;
  const subtaskKeys = mergeFeatureChildKeys(
    jiraMeta?.subtasks,
    fetchFeatureChildKeys(featureKey),
  );

  const planMarkdownForFallback = resolved.source !== 'qa-plans' && resolved.planPath
    ? await readFile(resolved.planPath, 'utf8').catch(() => '')
    : '';
  let resolvedSummary = jiraMeta?.summary ?? null;
  if (!resolvedSummary) {
    resolvedSummary = parseFeatureNameFromPlanH1(planMarkdownForFallback, featureKey);
  }
  const metaToWrite = {
    summary: resolvedSummary,
    release: jiraMeta?.release ?? null,
    qa_owner: jiraMeta?.qa_owner ?? null,
    se_design: jiraMeta?.se_design ?? null,
    ux_design: jiraMeta?.ux_design ?? null,
    subtasks: subtaskKeys,
  };

  const featureOverview = await buildFeatureOverviewTable({
    featureKey,
    planPath: resolved.source === 'qa-plans' ? null : resolved.planPath,
    summaryPath: resolved.summaryPath,
    jiraMetadata: jiraMeta,
    jiraBaseUrl: process.env.JIRA_BASE_URL,
  });

  resolved.featureOverviewSource = featureOverview.metadata.source;

  if (!metaToWrite.summary && featureOverview.featureName) {
    metaToWrite.summary = featureOverview.featureName;
  }
  // Always write jira_feature_meta.json — even partial data keeps phase 5 on the happy path
  await writeFile(
    join(runDir, 'context', 'jira_feature_meta.json'),
    `${JSON.stringify(metaToWrite, null, 2)}\n`,
    'utf8'
  );

  await writeFile(
    join(runDir, 'context', 'feature_overview_table.md'),
    featureOverview.markdown,
    'utf8'
  );
  await writeFile(
    join(runDir, 'context', 'feature_overview_source.json'),
    `${JSON.stringify(featureOverview.metadata, null, 2)}\n`,
    'utf8'
  );

  // Extract background/solution seed from planner design artifacts
  const plannerContextDir = resolved.source !== 'qa-plans' && resolved.planPath ? join(resolved.planPath, '..', 'context') : null;
  let confluenceDesignText = '';
  let deepResearchSynthesisText = '';
  if (plannerContextDir) {
    try {
      confluenceDesignText = await readFile(
        join(plannerContextDir, `confluence_design_${featureKey}.md`), 'utf8'
      );
    } catch { /* not present */ }
    try {
      const files = await readdir(plannerContextDir);
      const synthFile = files.find(
        (f) => f.startsWith('deep_research_synthesis') && f.includes(featureKey) && f.endsWith('.md')
      );
      if (synthFile) {
        deepResearchSynthesisText = await readFile(join(plannerContextDir, synthFile), 'utf8');
      }
    } catch { /* not present */ }
  }
  const combinedForSeed = [confluenceDesignText, deepResearchSynthesisText]
    .filter(Boolean)
    .join('\n\n');
  let bgSeed = extractBackgroundSolutionSeed(resolved.source === 'qa-plans' ? '' : combinedForSeed || resolved.seedMarkdown || '');

  if (!bgSeed.backgroundText && !bgSeed.solutionText) {
    const jiraDescText = await fetchJiraDescriptionText(featureKey);
    if (jiraDescText) {
      bgSeed = buildSeedFromJiraDescription(jiraDescText);
    }
  }

  // Preserve already-persisted seed content (e.g. a prior --post merge that
  // landed on disk, or a write that survived a crash before phase1_step could
  // advance) instead of blindly overwriting it with this fresh re-derivation.
  let existingSeed = null;
  try {
    existingSeed = JSON.parse(
      await readFile(join(runDir, 'context', 'background_solution_seed.json'), 'utf8')
    );
  } catch { /* no existing seed on disk, or invalid JSON — fresh derivation wins */ }
  const mergedSeed = mergeFeatureDesignSeed(bgSeed, existingSeed || {});

  if (!existingSeed?.backgroundText) {
    await writeFile(
      join(runDir, 'context', 'background_solution_seed.md'),
      bgSeed.raw || '',
      'utf8'
    );
  }
  await writeFile(
    join(runDir, 'context', 'background_solution_seed.json'),
    `${JSON.stringify({
      backgroundText: mergedSeed.backgroundText,
      problemText: mergedSeed.problemText,
      solutionText: mergedSeed.solutionText,
      outOfScopeText: mergedSeed.outOfScopeText,
      outOfScopeLines: mergedSeed.outOfScopeLines,
    }, null, 2)}\n`,
    'utf8'
  );

  const planMarkdownRaw = planMarkdownForFallback;
  const klSeed = resolved.source === 'qa-plans'
    ? { lines: resolved.knownLimitations, raw: '' }
    : extractKnownLimitationsSeed(
    planMarkdownRaw || combinedForSeed || resolved.seedMarkdown || '',
    []
  );
  await writeFile(
    join(runDir, 'context', 'known_limitations_seed.json'),
    `${JSON.stringify({ lines: klSeed.lines, raw: klSeed.raw }, null, 2)}\n`,
    'utf8'
  );

  await persistPlannerResolution(runDir, resolved);

  // Emit SPAWN_MANIFEST for Feature Context subagent
  const featureContextRef = join(SKILL_ROOT, 'references', 'feature-context.md');
  const seDesignUrl = process.env.SE_DESIGN_URL || null;

  const prompt = buildFeatureContextPrompt({
    featureKey,
    runDir,
    subTaskKeys: subtaskKeys,
    seDesignUrl,
    featureContextRef,
    // Planner runs are run-scoped since S0, so the cached design copy lives
    // under the resolved RUN, not under the feature directory.
    plannerCachedDesignPath: resolved.plannerRunDir
      ? join(resolved.plannerRunDir, 'context', `confluence_design_${featureKey}.md`)
      : '',
  });
  const manifest = buildFeatureContextManifest(prompt);
  const manifestPath = join(runDir, 'phase1_feature_context_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  // Update task.json
  const persistedTask = JSON.parse(await readFile(taskPath, 'utf8'));
  const ts = new Date().toISOString();
  const spawnedTask = {
    ...persistedTask,
    current_phase: 'phase1',
    phase1_step: 'feature_context_spawned',
    updated_at: ts,
  };
  await writeFile(taskPath, `${JSON.stringify(spawnedTask, null, 2)}\n`, 'utf8');

  const runPath = join(runDir, 'run.json');
  let run = {};
  try {
    run = JSON.parse(await readFile(runPath, 'utf8'));
  } catch { /* ignore */ }
  const spawnedRun = { ...run, planner_context_resolved_at: ts, updated_at: ts };
  await writeFile(runPath, `${JSON.stringify(spawnedRun, null, 2)}\n`, 'utf8');

  console.log(`SPAWN_MANIFEST: ${manifestPath}`);
  return 0;
}

async function main() {
  const featureKey = process.argv[2];
  const runDir = process.argv[3];
  const mode = process.argv[4] || 'main';
  if (!featureKey || !runDir) {
    console.error('Usage: phase1.mjs <feature-key> <run-dir> [--post]');
    process.exit(1);
  }
  const code = await runPhase1(featureKey, runDir, mode);
  process.exit(code);
}

// Matches the guard used by phase0/2/3/4/5/6. Do NOT compare
// fileURLToPath(import.meta.url) to process.argv[1]: node resolves
// import.meta.url to the real path while argv[1] keeps the path as typed, so
// reaching this file through the .claude/skills/qa-summary symlink made the
// guard never fire -- phase1.sh exited 0 having printed nothing at all.
if (process.argv[1]?.includes('phase1.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
