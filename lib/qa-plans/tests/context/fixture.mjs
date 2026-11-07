import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Sanitized golden documents, combined into the public feature/runs layout.
export async function contextFixture(root, { split = false, state = 'finished', runId = '2026-10-23-1405', separateRoots = false, canonicalRoots = false, feature = 'BCIN-8171' } = {}) {
  const featureDir = join(root, canonicalRoots ? 'output/qa-test-plan' : separateRoots ? 'plan' : '', feature);
  const runFeatureDir = join(root, canonicalRoots ? 'output/qa-test-run' : separateRoots ? 'run' : '', feature);
  const runDir = join(runFeatureDir, 'runs', runId);
  await mkdir(featureDir, { recursive: true });
  await mkdir(runDir, { recursive: true });
  const fixtures = new URL('../fixtures/', import.meta.url);
  const plan = await readFile(new URL(`${split ? 'split' : 'detailed'}.test-plan.md`, fixtures), 'utf8');
  await writeFile(join(featureDir, 'test-plan.md'), plan.replace('Status: detailed', 'Status: approved'));
  if (split) await cp(new URL('split/cases/', fixtures), join(featureDir, 'cases'), { recursive: true });
  await cp(new URL('run-golden/', fixtures), runDir, { recursive: true });
  const resultPath = join(runDir, 'test-results.md');
  const results = await readFile(resultPath, 'utf8');
  const planTarget = canonicalRoots ? `../../../../qa-test-plan/${feature}/test-plan.md`
    : separateRoots ? `../../../../plan/${feature}/test-plan.md` : '../../test-plan.md';
  await writeFile(resultPath, results.replace('../../test-plan.md', planTarget).replace('**finished** 15:12', state)
    .replace('| Major | | | |', '| Major | needs-info | verify source | |'));
  await writeFile(join(runDir, 'findings/issues/I-03-blank-owner-sort-unstable.md'),
    '# Partial finding\nSeen 1 of 3. Next action: retest with throttled network.\n');
  return { feature, featureDir, runFeatureDir, runDir, resultPath };
}
