#!/usr/bin/env node
/**
 * Generates a Final Plan Summary report for Feishu notification and audit.
 * Format mirrors RCA Generation Complete: title, date, summary metrics, table, actions, output path.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFinalPlanSummaryReport, extractDeveloperSmokeRows, buildDeveloperSmokeMarkdown } from './finalPlanSummaryReport.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Generate the Final Plan Summary markdown report.
 * @param {Object} options
 * @param {string} options.featureId - Feature ID
 * @param {string} options.planContent - Content of qa_plan_final.md
 * @param {string} options.finalPath - Absolute path to qa_plan_final.md
 * @param {string} options.summaryPath - Output path for the summary (context/final_plan_summary_<feature-id>.md)
 * @param {string} [options.developerSmokePath] - Output path for the developer smoke markdown
 * @param {string} [options.generatedAt] - ISO timestamp (default: now)
 * @param {null|{slug: string, path: string}} [options.pendingReview] - Item 5.5: an
 *   unreviewed capability draft still pending operator promotion, if any
 * @returns {Promise<string>} Path to the written summary file
 */
export async function generateFinalPlanSummary({
  featureId,
  planContent,
  finalPath,
  summaryPath,
  developerSmokePath,
  generatedAt = new Date().toISOString(),
  pendingReview = null,
}) {
  const report = buildFinalPlanSummaryReport({ featureId, planContent, finalPath, generatedAt, pendingReview });
  const developerSmokeRows = developerSmokePath ? extractDeveloperSmokeRows(planContent) : null;
  await writeFile(summaryPath, report, 'utf8');

  if (developerSmokePath) {
    const developerSmoke = buildDeveloperSmokeMarkdown({
      featureId,
      rows: developerSmokeRows,
      generatedAt,
    });
    await writeFile(developerSmokePath, developerSmoke, 'utf8');
  }
  return summaryPath;
}

/**
 * Generate summary from a run directory (reads qa_plan_final.md).
 * @param {string} featureId
 * @param {string} runDir - Absolute path to runs/<feature-id>
 * @param {null|{slug: string, path: string}} [pendingReview] - Item 5.5: passed
 *   through unchanged to generateFinalPlanSummary — the caller (phase 7) reads
 *   it once from task.json and threads it explicitly, this never re-derives it.
 * @returns {Promise<string>} Path to the written summary file
 */
export async function generateFinalPlanSummaryFromRunDir(featureId, runDir, pendingReview = null) {
  const finalPath = join(runDir, 'qa_plan_final.md');
  const summaryPath = join(runDir, 'context', `final_plan_summary_${featureId}.md`);
  const developerSmokePath = join(runDir, 'context', `developer_smoke_test_${featureId}.md`);
  const planContent = await readFile(finalPath, 'utf8');
  return generateFinalPlanSummary({
    featureId,
    planContent,
    finalPath,
    summaryPath,
    developerSmokePath,
    pendingReview,
  });
}
