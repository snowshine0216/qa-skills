#!/usr/bin/env node
/**
 * Phase 1: Resolve planner artifacts, extract feature overview table.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { resolvePlannerArtifact } from './resolvePlannerArtifact.mjs';
import { buildFeatureOverviewTable } from './buildFeatureOverviewTable.mjs';
import { persistPlannerResolution } from './persistPlannerResolution.mjs';
import { extractBackgroundSolutionSeed } from './extractBackgroundSolution.mjs';
import { extractKnownLimitationsSeed } from './extractKnownLimitations.mjs';

/**
 * Extract prose from the Jira plain-text view between "**1. Description**" and the next
 * bold-numbered section (e.g. "**2. Use Cases**").  Returns empty string on any failure.
 */
async function fetchJiraDescriptionText(featureKey) {
  try {
    const { spawnSync } = await import('node:child_process');
    const result = spawnSync('jira', ['issue', 'view', featureKey], {
      encoding: 'utf8',
      env: { ...process.env },
    });
    if (result.status !== 0 || !result.stdout) return '';
    const text = result.stdout;
    // Match the block starting at "**1. Description**" up to the next "**<digits>." section
    const m = text.match(/\*\*1\.\s+Description\*\*[^\n]*\n([\s\S]*?)(?=\*\*\d+\.\s|$)/i);
    if (!m) return '';
    return m[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('(')).// drop parenthetical instruction lines
      join(' ')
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

async function fetchJiraFeatureMeta(featureKey, deps = {}) {
  try {
    if (deps.spawnJira) return deps.spawnJira(featureKey);
    const { spawnSync } = await import('node:child_process');
    const result = spawnSync('jira', ['issue', 'view', featureKey, '--output', 'json'], {
      encoding: 'utf8',
      env: { ...process.env },
    });
    if (result.status !== 0 || !result.stdout) return null;
    const issue = JSON.parse(result.stdout);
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
    return { release, qa_owner: qaOwner, summary, se_design: seDesign, ux_design: uxDesign };
  } catch {
    return null;
  }
}

export async function runPhase1(featureKey, runDir) {
  const taskPath = join(runDir, 'task.json');
  let task = {};
  try {
    const raw = await readFile(taskPath, 'utf8');
    task = JSON.parse(raw);
  } catch {
    console.error('BLOCKED: Missing task.json. Run Phase 0 first.');
    return 2;
  }

  const resolved = await resolvePlannerArtifact({
    featureKey,
    plannerRunRoot: task.planner_run_root,
    plannerPlanPath: task.planner_plan_path,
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

  const jiraMeta = await fetchJiraFeatureMeta(featureKey);

  const featureOverview = await buildFeatureOverviewTable({
    featureKey,
    planPath: resolved.planPath,
    summaryPath: resolved.summaryPath,
    jiraMetadata: jiraMeta,
    jiraBaseUrl: process.env.JIRA_BASE_URL,
  });

  resolved.featureOverviewSource = featureOverview.metadata.source;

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

  if (jiraMeta) {
    await writeFile(
      join(runDir, 'context', 'jira_feature_meta.json'),
      `${JSON.stringify(jiraMeta, null, 2)}\n`,
      'utf8'
    );
  }

  // Extract background/solution seed from planner design artifacts (confluence design doc
  // and deep research synthesis) which have richer Background/Introduction content than
  // the QA plan itself.
  const plannerContextDir = resolved.planPath ? join(resolved.planPath, '..', 'context') : null;
  let confluenceDesignText = '';
  let deepResearchSynthesisText = '';
  if (plannerContextDir) {
    try {
      confluenceDesignText = await readFile(
        join(plannerContextDir, `confluence_design_${featureKey}.md`), 'utf8'
      );
    } catch { /* not present */ }
    // Find any deep_research_synthesis file for this feature
    try {
      const { readdir } = await import('node:fs/promises');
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
  let bgSeed = extractBackgroundSolutionSeed(combinedForSeed || resolved.seedMarkdown || '');

  // Fallback: if the planner sources yielded no background/solution content, fetch the
  // Jira issue description directly. This happens when PLANNER_PLAN_PATH points to a
  // standalone QA plan file that contains only test cases (no Background/Solution headings).
  if (!bgSeed.backgroundText && !bgSeed.solutionText) {
    const jiraDescText = await fetchJiraDescriptionText(featureKey);
    if (jiraDescText) {
      bgSeed = buildSeedFromJiraDescription(jiraDescText);
    }
  }

  await writeFile(
    join(runDir, 'context', 'background_solution_seed.md'),
    bgSeed.raw || '',
    'utf8'
  );
  // Also persist structured JSON so buildBackgroundSolution can read fields directly
  await writeFile(
    join(runDir, 'context', 'background_solution_seed.json'),
    `${JSON.stringify({
      backgroundText: bgSeed.backgroundText,
      problemText: bgSeed.problemText,
      solutionText: bgSeed.solutionText,
      outOfScopeText: bgSeed.outOfScopeText,
      outOfScopeLines: bgSeed.outOfScopeText ? bgSeed.outOfScopeText.split('\n').filter(Boolean) : [],
    }, null, 2)}\n`,
    'utf8'
  );

  // Extract Known Limitations from raw plan markdown (not filtered bgSeed.outOfScopeText).
  // Using raw plan markdown preserves affirmative limitation text that EXCLUSION_PATTERN would drop.
  let planMarkdownRaw = '';
  if (resolved.planPath) {
    try {
      planMarkdownRaw = await readFile(resolved.planPath, 'utf8');
    } catch { /* ignore — plan may have been deleted */ }
  }
  const klSeed = extractKnownLimitationsSeed(
    planMarkdownRaw || combinedForSeed || resolved.seedMarkdown || '',
    [] // outOfScopeLines not used — raw plan markdown is the authoritative source
  );
  await writeFile(
    join(runDir, 'context', 'known_limitations_seed.json'),
    `${JSON.stringify({ lines: klSeed.lines, raw: klSeed.raw }, null, 2)}\n`,
    'utf8'
  );

  await persistPlannerResolution(runDir, resolved);
  const persistedTask = JSON.parse(await readFile(taskPath, 'utf8'));

  const ts = new Date().toISOString();
  persistedTask.current_phase = 'phase1';
  persistedTask.updated_at = ts;
  await writeFile(taskPath, `${JSON.stringify(persistedTask, null, 2)}\n`, 'utf8');

  const runPath = join(runDir, 'run.json');
  let run = {};
  try {
    const raw = await readFile(runPath, 'utf8');
    run = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  run.planner_context_resolved_at = ts;
  run.updated_at = ts;
  await writeFile(runPath, `${JSON.stringify(run, null, 2)}\n`, 'utf8');

  console.log('PHASE1_DONE');
  return 0;
}

async function main() {
  const featureKey = process.argv[2];
  const runDir = process.argv[3];
  if (!featureKey || !runDir) {
    console.error('Usage: phase1.mjs <feature-key> <run-dir>');
    process.exit(1);
  }
  const code = await runPhase1(featureKey, runDir);
  process.exit(code);
}

if (process.argv[1]?.includes('phase1.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
