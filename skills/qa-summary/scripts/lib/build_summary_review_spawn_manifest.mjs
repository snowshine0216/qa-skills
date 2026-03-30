#!/usr/bin/env node
/**
 * Phase 4: Build spawn manifest for LLM-driven QA Summary review (report-only).
 *
 * The subagent reviews the draft against the review rubric and writes findings.
 * It does NOT apply any fixes — the main orchestrator applies fixes after reading
 * the review notes.
 *
 * CLI: build_summary_review_spawn_manifest.mjs <run-dir> <feature-key>
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const MODEL_MAP = {
  haiku: 'claude-haiku-4-5',
  sonnet: 'claude-sonnet-4-6',
  opus: 'claude-opus-4-6',
};

function resolveReviewModel() {
  const key = (process.env.QA_SUMMARY_REVIEW_MODEL ?? 'haiku').trim().toLowerCase();
  if (process.env.QA_SUMMARY_REVIEW_MODEL && !MODEL_MAP[key]) {
    process.stderr.write(
      `[qa-summary] Unknown QA_SUMMARY_REVIEW_MODEL "${process.env.QA_SUMMARY_REVIEW_MODEL}" — falling back to haiku\n`
    );
  }
  return MODEL_MAP[key] ?? MODEL_MAP.haiku;
}

export function buildSubagentPrompt({
  runDir,
  featureKey,
  rubricPaths,
  reviewNotesPath,
  approvalFeedbackPath,
  round,
}) {
  const priorReviewBlock =
    round > 1 && reviewNotesPath
      ? `\n## Prior Review Notes (Round ${round - 1})\n\nRead the prior review notes at: \`${reviewNotesPath}\`\nFocus on the failing criteria from the prior round.\n`
      : '';

  const approvalFeedbackBlock = approvalFeedbackPath
    ? `\n## Approval Feedback\n\nThe user requested revisions. Read the feedback at: \`${runDir}/${approvalFeedbackPath}\`\nAddress every required fix listed before reviewing.\n`
    : '';

  return `# QA Summary Review Task (Round ${round})

## Role
You are a QA lead reviewing a draft QA Summary for completeness, structure, and accuracy. Your role is **report-only**: identify all issues (structural and analytical) and write your findings. Do NOT apply any fixes to the draft file.
${priorReviewBlock}${approvalFeedbackBlock}
## Required References (read before reviewing)

1. Formatting rules: \`${rubricPaths.formattingRef}\`
2. Review criteria: \`${rubricPaths.reviewRubric}\`

## Files to Review

- Draft: \`${runDir}/drafts/${featureKey}_QA_SUMMARY_DRAFT.md\`

## Required Output Files

Write exactly these four files:

1. \`${runDir}/${featureKey}_QA_SUMMARY_REVIEW.md\` — review findings (full criterion assessment)
2. \`${runDir}/context/phase4_review_notes.md\` — per-criterion verdict table (C1–C11)
3. \`${runDir}/context/phase4_review_delta.md\` — blocking findings and terminal verdict
4. \`${runDir}/context/review_result.json\` — machine-readable result (schema below)

## Review Workflow

1. Read the draft and both reference files.
2. Evaluate all 11 criteria from the review rubric.
3. For every failing criterion — structural or analytical — record it as fail in your notes. Do NOT edit the draft file.
4. Write all four output files with your findings.

## review_result.json Schema

\`\`\`json
{
  "verdict": "pass" | "fail",
  "requiresRefactor": false,
  "reviewOutputPath": "${featureKey}_QA_SUMMARY_REVIEW.md",
  "updatedDraftPath": "drafts/${featureKey}_QA_SUMMARY_DRAFT.md"
}
\`\`\`

- \`verdict\` is \`"pass"\` when all criteria pass.
- \`requiresRefactor\` is always \`false\` — fixes are applied by the orchestrator.

## Verdict in phase4_review_delta.md

Write:
- \`- accept\` if all criteria pass
- \`- return phase4\` if any criterion fails

The verdict must be the **only** bullet in the \`## Verdict\` section.
`;
}

export function buildManifest(prompt) {
  const model = resolveReviewModel();
  return {
    version: 1,
    source_kind: 'qa-summary-review',
    count: 1,
    requests: [
      {
        openclaw: {
          args: {
            task: prompt,
            mode: 'run',
            runtime: 'subagent',
          },
          model,
        },
      },
    ],
  };
}

async function main() {
  const [runDir, featureKey] = process.argv.slice(2);
  if (!runDir || !featureKey) {
    process.stderr.write(
      'Usage: build_summary_review_spawn_manifest.mjs <run-dir> <feature-key>\n'
    );
    process.exit(1);
  }

  const taskRaw = await readFile(join(runDir, 'task.json'), 'utf8');
  const task = JSON.parse(taskRaw);
  const round = (task.phase4_round ?? 0) + 1;

  const rubricPaths = {
    formattingRef: join(SKILL_ROOT, 'references', 'summary-formatting.md'),
    reviewRubric: join(SKILL_ROOT, 'references', 'summary-review-rubric.md'),
  };

  const reviewNotesPath =
    round > 1 ? join(runDir, 'context', 'phase4_review_notes.md') : null;

  let approvalFeedbackPath = null;
  try {
    await readFile(join(runDir, 'context', 'approval_feedback.json'), 'utf8');
    approvalFeedbackPath = 'context/approval_feedback.json';
  } catch {
    /* no approval feedback */
  }

  const prompt = buildSubagentPrompt({
    runDir,
    featureKey,
    rubricPaths,
    reviewNotesPath,
    approvalFeedbackPath,
    round,
  });
  const manifest = buildManifest(prompt);

  const manifestPath = join(runDir, 'phase4_spawn_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  });
}
