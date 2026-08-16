#!/usr/bin/env node
/**
 * Phase 2: Build spawn manifest for LLM-driven defect summary generation.
 *
 * Reads raw defect artifacts from the defects-analysis run directory and
 * instructs the subagent to write context/defect_summary.json (or
 * context/no_defects.json when no defects exist).
 *
 * CLI: build_defect_summary_spawn_manifest.mjs <run-dir> <defects-run-dir>
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../../../../../lib/isMainModule.mjs';
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export function buildSubagentPrompt({ featureKey, runDir, defectsRunDir, schemaRefPath, featurePrsPath }) {
  const featurePrsSection = featurePrsPath
    ? `\n## Feature Implementation PRs (phase 1 context)\n\nA list of feature implementation PRs was collected during phase 1. Read: \`${featurePrsPath}\`\n\nMerge every entry as \`"sourceKind": "feature_change"\` into the \`prs\` array. Skip if file is missing or empty.\n`
    : '';

  return `# Defect Summary Generation Task

## Feature Under Analysis

The feature key is \`${featureKey}\`. The feature ticket itself is NOT a defect — it is the parent ticket that the defects relate to. You MUST exclude any issue whose key equals \`${featureKey}\` from the \`defects[]\` array and from all counts.

## Role
You are a QA data analyst. Your task is to read raw defect-analysis artifacts and produce a normalized \`defect_summary.json\` (or \`no_defects.json\` when no defects exist) for use in QA Summary generation.

## Schema Reference (read before writing)

Read the schema and rules at: \`${schemaRefPath}\`

Focus on the \`defect_summary.json\` and \`no_defects.json\` schema sections, the \`prs\` array rules, and the \`sourceKind\`/\`extractionSource\` field rules.

## Raw Source Artifacts

Read from the defects-analysis run directory: \`${defectsRunDir}\`

Priority order for defect data:
1. \`${defectsRunDir}/context/defect_index.json\` (if present)
2. \`${defectsRunDir}/context/jira_raw.json\` (fallback)

For PR data, read:
- \`${defectsRunDir}/context/pr_impact_summary.json\` (feature-level PRs, optional)
- Any \`${defectsRunDir}/context/prs/\` subdirectory files (optional)
- Defect issue comment fields for defect-fix PR URLs
${featurePrsSection}
## Required Output

Write exactly one of:

- \`${runDir}/context/defect_summary.json\` — when any defects exist (totalDefects > 0)
- \`${runDir}/context/no_defects.json\` — when zero defects exist

The output must match the schema defined in the reference file exactly. Key rules:

- \`prs\` must include both \`defect_fix\` PRs (extracted from defect comments) and \`feature_change\` PRs (from pr_impact_summary.json or planner context).
- \`riskLevel\` values must be differentiated — do not uniformly assign \`MEDIUM\`.
- \`linkedDefectKeys\` on each PR must name the actual defect keys that PR fixes.
- Defect \`priority\` must be normalized: map Jira \`Critical\` → \`P0\`, \`High\` → \`P1\`, \`Medium\` → \`P2\`, \`Low\` → \`P3\`. If already in Px format, keep as-is.
- \`status\` must be the Jira status name as-is (e.g. "Open", "In Progress", "Resolved").
- \`resolution\` is the Jira resolution field or \`null\` when unresolved.

## Hard Constraints

- Do not fabricate defect keys, PR numbers, or counts not present in the source artifacts.
- Do not write both files — write only the appropriate one based on defect count.
- The output file must be valid JSON parseable by \`JSON.parse\`.
- Do not include the feature key \`${featureKey}\` itself in the \`defects[]\` array or in any defect count.
`;
}

export function buildManifest(prompt) {
  return {
    version: 1,
    source_kind: 'qa-summary-defect-summary',
    count: 1,
    requests: [
      buildDispatchRequest({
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
  const [runDir, defectsRunDir, featureKey] = process.argv.slice(2);
  if (!runDir || !defectsRunDir || !featureKey) {
    process.stderr.write(
      'Usage: build_defect_summary_spawn_manifest.mjs <run-dir> <defects-run-dir> <feature-key>\n'
    );
    process.exit(1);
  }

  const schemaRefPath = join(SKILL_ROOT, 'references', 'planner-and-defects.md');

  const prompt = buildSubagentPrompt({ featureKey, runDir, defectsRunDir, schemaRefPath });
  const manifest = buildManifest(prompt);

  const manifestPath = join(runDir, 'phase2_defect_summary_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`);
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  });
}
