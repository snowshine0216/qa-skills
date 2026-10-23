import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManifest } from './build_defect_summary_spawn_manifest.mjs';

export async function emitQaPlansDefectSummary({ featureKey, runDir, task }) {
  const seed = join(runDir, 'context', 'planner_summary_seed.md');
  await readFile(seed, 'utf8'); // Phase 1 is the captured source boundary.
  const reference = join(dirname(fileURLToPath(import.meta.url)), '../../../references/planner-and-defects.md');
  const prompt = `# QA-plans defect context for ${featureKey}
Read the schema reference: ${reference}
Read the complete captured qa-plans plan, run and finding context: ${seed}
Optional feature implementation PR context: ${join(runDir, 'context', 'feature_prs.json')} (skip if absent).
Use only this captured input. No separate legacy defect report is required.
Write exactly one of ${join(runDir, 'context', 'defect_summary.json')} or ${join(runDir, 'context', 'no_defects.json')} using the reference schema.
Count only actual Jira-keyed defects recorded in the captured run. Exclude the feature key.
Preserve each recorded Jira key and known status/priority; use Unknown for unavailable status/priority and null for unavailable resolution. Never invent issue details or infer Jira approval from a finding or blank verdict.
Zero recorded Jira-keyed defects means no_defects.json describes that captured Jira subset only; it does not mean no product findings or a completed run.
Keep suspected issues, blocked/not-run cases, pending verdicts, next actions and exit criteria in the planner seed for the draft. Running/paused data remains incomplete.
Include only source-recorded PRs; do not invent Jira, PR, automation or publish gates.`;
  const manifestPath = join(runDir, 'phase2_defect_summary_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(buildManifest(prompt), null, 2)}\n`);
  await writeFile(join(runDir, 'task.json'), `${JSON.stringify({
    ...task, phase2_step: 'defect_summary_spawned', updated_at: new Date().toISOString(),
  }, null, 2)}\n`);
  console.log(`SPAWN_MANIFEST: ${manifestPath}`);
  return 0;
}
