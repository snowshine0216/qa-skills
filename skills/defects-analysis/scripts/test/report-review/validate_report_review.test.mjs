import { it, expect } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

import { parseVerdict, updateTaskForRerun } from '../../lib/report-review/validate_report_review.mjs';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const SCRIPT = new URL('../../lib/report-review/validate_report_review.mjs', import.meta.url).pathname;

// --- Pure function tests ---

it('parseVerdict returns accept when delta ends with "- accept"', () => {
  const content = `## Blocking Findings\n\n| Criterion | Finding | Status |\nnone\n\n## Verdict\n\n- accept\n`;
  const result = parseVerdict(content);
  expect(result.verdict).toBe('accept');
});

it('parseVerdict returns "return phase5" when delta ends with "- return phase5"', () => {
  const content = `## Blocking Findings\n\n| Criterion | Finding | Status |\n| C3 | no keys | fail |\n\n## Verdict\n\n- return phase5\n`;
  const result = parseVerdict(content);
  expect(result.verdict).toBe('return phase5');
});

it('parseVerdict returns null when no verdict bullet present', () => {
  const content = `## Blocking Findings\n\nsome content\n\n## Verdict\n\nsome prose without a bullet\n`;
  const result = parseVerdict(content);
  expect(result.verdict).toBe(null);
});

it('parseVerdict returns null for empty content', () => {
  const result = parseVerdict('');
  expect(result.verdict).toBe(null);
});

it('parseVerdict is case-insensitive for accept', () => {
  const content = `## Verdict\n\n- Accept\n`;
  const result = parseVerdict(content);
  expect(result.verdict).toBe('accept');
});

it('updateTaskForRerun sets return_to_phase to "phase5" and increments phase5_round', () => {
  const task = { run_key: 'X-1', phase5_round: 1 };
  const updated = updateTaskForRerun(task, 2);
  expect(updated.return_to_phase).toBe('phase5');
  expect(updated.phase5_round).toBe(2);
  // original not mutated
  expect(task.phase5_round).toBe(1);
  expect(task.return_to_phase).toBe(undefined);
});

it('updateTaskForRerun initializes phase5_round to 1 when not set', () => {
  const task = { run_key: 'X-1' };
  const updated = updateTaskForRerun(task, 1);
  expect(updated.phase5_round).toBe(1);
  expect(updated.return_to_phase).toBe('phase5');
});

// --- CLI tests ---

async function makeRunDir(opts = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-validate-review-'));
  await mkdir(join(runDir, 'context'), { recursive: true });
  const task = { run_key: 'BCIN-7289', route_kind: 'reporter_scope_single_key', phase5_round: opts.round ?? 0, ...opts.extraTask };
  await writeFile(join(runDir, 'task.json'), JSON.stringify(task));
  return runDir;
}

it('CLI exits 0 and prints REPORT_REVIEW_ACCEPTED when delta has accept verdict', async () => {
  const runDir = await makeRunDir();
  await writeFile(
    join(runDir, 'context', 'report_review_delta.md'),
    '## Blocking Findings\n\nnone\n\n## Verdict\n\n- accept\n',
  );

  const result = spawnSync(process.execPath, [SCRIPT, runDir, 'BCIN-7289'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/REPORT_REVIEW_ACCEPTED/);

  await rm(runDir, { recursive: true, force: true });
});

it('CLI exits 0 and prints REPORT_REVIEW_RETURN when delta has return phase5 verdict', async () => {
  const runDir = await makeRunDir({ round: 0 });
  await writeFile(
    join(runDir, 'context', 'report_review_delta.md'),
    '## Blocking Findings\n\n| C3 | no keys | fail |\n\n## Verdict\n\n- return phase5\n',
  );

  const result = spawnSync(process.execPath, [SCRIPT, runDir, 'BCIN-7289'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/REPORT_REVIEW_RETURN:1/);

  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(task.return_to_phase).toBe('phase5');
  expect(task.phase5_round).toBe(1);

  await rm(runDir, { recursive: true, force: true });
});

it('CLI increments round correctly on second return', async () => {
  const runDir = await makeRunDir({ round: 1 });
  await writeFile(
    join(runDir, 'context', 'report_review_delta.md'),
    '## Verdict\n\n- return phase5\n',
  );

  const result = spawnSync(process.execPath, [SCRIPT, runDir, 'BCIN-7289'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/REPORT_REVIEW_RETURN:2/);

  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(task.phase5_round).toBe(2);

  await rm(runDir, { recursive: true, force: true });
});

it('CLI exits 1 when report_review_delta.md is missing', async () => {
  const runDir = await makeRunDir();
  const result = spawnSync(process.execPath, [SCRIPT, runDir, 'BCIN-7289'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/report_review_delta/i);

  await rm(runDir, { recursive: true, force: true });
});

it('CLI exits 1 when delta has no valid verdict', async () => {
  const runDir = await makeRunDir();
  await writeFile(
    join(runDir, 'context', 'report_review_delta.md'),
    '## Verdict\n\nSome prose but no bullet verdict\n',
  );

  const result = spawnSync(process.execPath, [SCRIPT, runDir, 'BCIN-7289'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/invalid.*verdict|no.*verdict/i);

  await rm(runDir, { recursive: true, force: true });
});

it('CLI clears return_to_phase on accept', async () => {
  const runDir = await makeRunDir({ extraTask: { return_to_phase: 'phase5', phase5_round: 1 } });
  await writeFile(
    join(runDir, 'context', 'report_review_delta.md'),
    '## Verdict\n\n- accept\n',
  );

  const result = spawnSync(process.execPath, [SCRIPT, runDir, 'BCIN-7289'], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
  expect(result.status).toBe(0);

  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
  expect(task.return_to_phase).toBe(null);

  await rm(runDir, { recursive: true, force: true });
});
