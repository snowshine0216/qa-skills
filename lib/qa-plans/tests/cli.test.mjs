import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { featureFixture, putFile } from './helpers.mjs';
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs';

const cliPath = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const cleanups = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map(cleanup => cleanup())); });

async function fixture() {
  const loaded = await featureFixture('detailed');
  cleanups.push(loaded.cleanup);
  return loaded;
}

function invoke(...args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
}

it.each([
  ['skeleton', false, 1], ['skeleton-approved', false, 1], ['detailed', false, 1], ['approved', true, 0],
])('the real CLI reports %s as open=%s', async (status, open, exitCode) => {
  const { dir, text, filePath } = await fixture();
  await putFile(dir, 'test-plan.md', text.replace('Status: detailed', `Status: ${status}`));
  const result = invoke('plan-approved', dir);
  expect(result.status).toBe(exitCode);
  expect(result.stderr).toBe('');
  expect(JSON.parse(result.stdout)).toEqual({ open, status, filePath });
});

it.each([
  ['Status: detailed', 'Status: ready', 'unknown status'],
  ['## Cases', '## Scenarios', 'missing Cases heading'],
])('the real CLI returns a structured file/problem error: %s', async (before, after, problem) => {
  const { dir, text, filePath } = await fixture();
  await putFile(dir, 'test-plan.md', text.replace(before, after));
  const result = invoke('plan-approved', dir);
  expect(result.status).toBe(3);
  expect(JSON.parse(result.stdout)).toMatchObject({ open: false, filePath, problem: expect.stringContaining(problem) });
});

it('invalid CLI arguments fail explicitly', () => {
  const result = invoke('unknown-command');
  expect(result.status).toBe(3);
  expect(JSON.parse(result.stdout)).toMatchObject({ open: false, problem: expect.stringContaining('Usage:') });
});
