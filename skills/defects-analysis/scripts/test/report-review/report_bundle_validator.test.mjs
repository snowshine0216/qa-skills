import { it, expect } from 'vitest'
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { validateReportBundle } from '../../lib/report-review/report_bundle_validator.mjs';

async function makeValidBundle(runDir) {
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(join(runDir, 'BCIN-5809_REPORT_DRAFT.md'), '# Draft\n');
  await writeFile(join(runDir, 'BCIN-5809_REPORT_FINAL.md'), '# Final\n');
  await writeFile(join(runDir, 'task.json'), '{}');
  await writeFile(join(runDir, 'run.json'), '{}');
  await writeFile(join(runDir, 'context', 'route_decision.json'), '{}');
  await writeFile(join(runDir, 'context', 'runtime_setup_BCIN-5809.json'), '{}');
  await writeFile(join(runDir, 'context', 'report_review_delta.md'), '## Verdict\n\n- accept\n');
  await writeFile(join(runDir, 'context', 'report_review_notes.md'), '## Report Review Notes\n\n### C1\n**Verdict**: pass\n');
}

it('accepts complete report bundles with accept verdict', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-bundle-'));
  await makeValidBundle(runDir);

  const result = await validateReportBundle('BCIN-5809', runDir);
  expect(result.valid).toBe(true);
  expect(result.review_status).toBe('accept');

  await rm(runDir, { recursive: true, force: true });
});

it('rejects incomplete report bundles', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-bundle-'));
  await writeFile(join(runDir, 'BCIN-5809_REPORT_DRAFT.md'), '# Draft\n');

  await expect(() => validateReportBundle('BCIN-5809', runDir)).rejects.toThrow(/Missing required artifacts/);

  await rm(runDir, { recursive: true, force: true });
});

it('rejects bundle when review delta does not have accept verdict', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-bundle-fail-'));
  await makeValidBundle(runDir);
  // Overwrite delta with non-accept verdict
  await writeFile(
    join(runDir, 'context', 'report_review_delta.md'),
    '## Verdict\n\n- return phase5\n',
  );

  await expect(() => validateReportBundle('BCIN-5809', runDir)).rejects.toThrow(/Review delta does not contain an accept verdict/);

  await rm(runDir, { recursive: true, force: true });
});
