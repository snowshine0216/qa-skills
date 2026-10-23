#!/usr/bin/env node
/**
 * Resolve planner artifacts: plan path, summary path, and seed markdown.
 */

import { readFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveQaPlansArtifact } from './qaPlansArtifact.mjs';
import { resolveQaSummaryRepoRoot } from '../repo-paths/resolveQaSummaryRepoRoot.mjs';
import { resolveLatestRunDirIn } from '../../../../../lib/run-trace/resolveRunDir.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function fileExists(path) {
  if (!path) return false;
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function buildSeedMarkdown({ featureKey, planPath, summaryPath }) {
  const parts = [];
  if (planPath) {
    parts.push(`<!-- Planner plan: ${planPath} -->`);
  }
  if (summaryPath) {
    parts.push(`<!-- Planner summary: ${summaryPath} -->`);
  }
  parts.push(`# Feature: ${featureKey}`);
  parts.push('');
  parts.push('Planner context seed for QA Summary generation.');
  return parts.join('\n');
}

function mergeSeedMarkdown(baseSeed, summaryContent, planContent) {
  return [baseSeed, summaryContent, planContent].filter(Boolean).join('\n\n');
}

function resolvePlanPath(plannerPlanPath, repoRoot, runDirPlanner) {
  if (!plannerPlanPath) return resolve(runDirPlanner, 'qa_plan_final.md');
  if (plannerPlanPath.startsWith('/')) return resolve(plannerPlanPath);
  const repoRootForResolve = repoRoot || process.cwd();
  return resolve(repoRootForResolve, plannerPlanPath);
}

export async function resolvePlannerArtifact({ featureKey, plannerRunRoot, plannerPlanPath, runDir, qaPlansRunDir }) {
  if (qaPlansRunDir) return resolveQaPlansArtifact({ featureKey, qaPlansRunDir });
  if (!plannerRunRoot) throw new Error('plannerRunRoot is required');
  const repoRoot = runDir ? resolveQaSummaryRepoRoot(runDir) : process.cwd();
  const resolvedPlannerRoot = resolve(repoRoot, plannerRunRoot);
  // The planner's runs are run-scoped since S0 — <feature>/runs/<run-id>/ —
  // so the plan is under whichever run the `latest` pointer names, not under
  // the feature directory itself. resolveLatestRunDirIn falls back to a
  // pre-migration flat <feature>/ directory on its own, so a tree that has not
  // been migrated yet still resolves.
  const runDirPlanner = resolveLatestRunDirIn({ outputRoot: resolvedPlannerRoot, feature: featureKey })
    || resolve(resolvedPlannerRoot, featureKey);
  const planPath = resolvePlanPath(plannerPlanPath, repoRoot, runDirPlanner);
  const summaryPath = resolve(runDirPlanner, 'context', `final_plan_summary_${featureKey}.md`);

  const planExists = await fileExists(planPath);
  const summaryExists = await fileExists(summaryPath);

  let seedMarkdown = buildSeedMarkdown({
    featureKey,
    planPath: planExists ? planPath : null,
    summaryPath: summaryExists ? summaryPath : null,
  });

  if (planExists) {
    try {
      const planContent = await readFile(planPath, 'utf8');
      let summaryContent = '';
      if (summaryExists) {
        try {
          summaryContent = await readFile(summaryPath, 'utf8');
        } catch {
          summaryContent = '';
        }
      }
      seedMarkdown = mergeSeedMarkdown(seedMarkdown, summaryContent, planContent);
    } catch {
      // keep fallback seed
    }
  } else if (summaryExists) {
    try {
      const summaryContent = await readFile(summaryPath, 'utf8');
      seedMarkdown = mergeSeedMarkdown(seedMarkdown, summaryContent, '');
    } catch {
      // keep fallback seed
    }
  }

  return {
    featureKey,
    plannerRunRoot: resolvedPlannerRoot,
    // The specific planner RUN this feature resolved to, so callers needing a
    // sibling artifact (e.g. the cached Confluence design copy) do not have to
    // re-derive the run-scoped path themselves.
    plannerRunDir: runDirPlanner,
    planPath: planExists ? planPath : null,
    summaryPath: summaryExists ? summaryPath : null,
    seedMarkdown,
  };
}
