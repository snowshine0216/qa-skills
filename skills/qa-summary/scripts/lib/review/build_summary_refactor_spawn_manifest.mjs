#!/usr/bin/env node
/**
 * Phase 4: Build spawn manifest for the LLM-driven QA Summary refactor step.
 *
 * Dispatched only after a `return phase4` verdict. The subagent is
 * editor-only: it applies the reviewer's blocking findings to the draft
 * but does not re-judge them or touch the review artifacts.
 *
 * CLI: build_summary_refactor_spawn_manifest.mjs <run-dir> <feature-key>
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isMainModule } from '../../../../../lib/isMainModule.mjs';
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs';

export function buildSubagentPrompt({ draftPath, reviewNotesPath, refactorSummaryPath, round }) {
  return `# QA Summary Refactor Task (Round ${round})

## Role
You are the editor for a QA Summary draft that failed review. Your role is **editor-only**: apply every required fix listed in the reviewer's findings. Do NOT re-judge findings, do NOT add new findings, and do NOT change the verdict.

## Files

- Draft to edit: \`${draftPath}\`
- Reviewer findings: \`${reviewNotesPath}\`
- Completion marker to write when done: \`${refactorSummaryPath}\`

## What to do

1. Read \`${reviewNotesPath}\` in full — focus on \`## Blocking Findings\`. Every failing criterion (C1–C11) listed there names a specific location and required fix.
2. Read the current draft at \`${draftPath}\`.
3. Edit the draft to address every blocking finding — structural (missing or malformed sections) and analytical (arithmetic mismatches, filler phrases, inconsistent counts) alike.
4. Do not remove or rewrite content the reviewer did not flag as wrong.
5. Write the revised draft back to \`${draftPath}\`.
6. Write a short \`## Refactor Summary\` (one bullet per applied fix) to \`${refactorSummaryPath}\`. The orchestrator uses this file's existence to confirm the round actually completed before re-entering review — skipping it leaves the round stuck.

## Completion is verified

The orchestrator hashed \`${draftPath}\` before dispatching you and compares it again when you finish. If the file comes back **byte-identical**, the round **BLOCKs** — the marker alone does not count as done, and the run stops until the refactor is re-dispatched. So: if a finding is genuinely already satisfied in the draft, say so in the \`## Refactor Summary\` and still fix the ones that are not; never write the marker over a draft you did not edit.

## What NOT to do

- Do not edit \`${reviewNotesPath}\` or any \`phase4_review_delta.md\` — those are owned by the reviewer.
- Do not add new findings or change the disposition — that is the reviewer's job on the next round.
`;
}

export function buildManifest(prompt) {
  return {
    version: 1,
    source_kind: 'qa-summary-refactor',
    count: 1,
    requests: [
      buildDispatchRequest({
        agentName: 'qa-summary-refactor',
        args: {
          task: prompt,
          mode: 'run',
          runtime: 'subagent',
        },
      }),
    ],
  };
}

async function main() {
  const [runDir, featureKey] = process.argv.slice(2);
  if (!runDir || !featureKey) {
    process.stderr.write(
      'Usage: build_summary_refactor_spawn_manifest.mjs <run-dir> <feature-key>\n'
    );
    process.exit(1);
  }

  const taskRaw = await readFile(join(runDir, 'task.json'), 'utf8');
  const task = JSON.parse(taskRaw);
  const round = task.phase4_round ?? 1;

  const draftPath = join(runDir, 'drafts', `${featureKey}_QA_SUMMARY_DRAFT.md`);
  const reviewNotesPath = join(runDir, 'context', 'phase4_review_notes.md');
  const refactorSummaryPath = join(runDir, 'context', 'phase4_refactor_summary.md');

  const prompt = buildSubagentPrompt({ draftPath, reviewNotesPath, refactorSummaryPath, round });
  const manifest = buildManifest(prompt);

  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  });
}
