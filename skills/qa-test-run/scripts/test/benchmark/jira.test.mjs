import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { generateBenchmark } from '../../lib/benchmark/generate.mjs';
import { jiraAdapter } from '../../lib/benchmark/jira.mjs';
import { tree, run } from './fixtures.mjs';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); });
const now = () => new Date('2026-10-23T10:00:00Z');
function issue(key, created, labels = [], resolution = null, status = 'Open', parent = 'BCIN-1') {
  return { key, fields: { parent: { key: parent }, created, labels, resolution: resolution && { name: resolution }, status: { name: status }, summary: `Issue ${key}` } };
}

it('joins all Jira child pages per feature and lists escapes and disagreements without changing human rows', async () => {
  const f = await tree(); fixtures.push(f);
  const source = await run(f.root, { candidates: [['real', 'owner confirmed', 'BCIN-12']] });
  await run(f.root, { name: 'second', timestamp: '2026-10-23T08:00:00Z', candidates: [] });
  const calls = [];
  const pages = [
    { issues: [issue('BCIN-11', '2026-10-23T07:00:00Z'), issue('BCIN-12', '2026-10-23T07:01:00Z', ['qa-bot-found'], 'Not a Defect', 'Closed')], total: 7 },
    { issues: [issue('BCIN-13', '2026-10-23T06:00:00Z'), issue('BCIN-14', '2026-10-23T07:00:00Z', ['qa-bot-found'], 'Works as Designed', 'Closed')], total: 7 },
    { issues: [issue('BCIN-15', '2026-10-23T07:00:00Z', ['qa-bot-found'], 'Cannot Reproduce', 'Closed'), issue('BCIN-16', '2026-10-23T07:00:00Z', ['qa-bot-found'], 'Not a Defect', 'Open')], total: 7 },
    { issues: [issue('BCIN-17', '2026-10-24T07:00:00Z')], total: 7 },
  ];
  const execute = async (command, args, options) => {
    calls.push({ command, args, options });
    return { stdout: JSON.stringify(pages[calls.length - 1]) };
  };
  await generateBenchmark({ root: f.root, now, jira: jiraAdapter({ execute, config: { JIRA_API_TOKEN: 'fixture-token', JIRA_BASE_URL: 'https://jira.invalid' } }) });
  const report = await readFile(join(f.root, 'BENCHMARK.md'), 'utf8');
  expect(report).toContain('| BCIN-1 | 1 | BCIN-11 |');
  expect(report).toContain('| BCIN-1 | BCIN-12 | Not a Defect |');
  expect(report).toContain('| BCIN-1 | BCIN-14 | Works as Designed |');
  expect(report).toContain('| BCIN-1 | BCIN-15 | Cannot Reproduce |');
  expect(report).not.toContain('BCIN-16');
  expect(report).not.toContain('BCIN-17');
  expect(calls).toHaveLength(4);
  expect(calls[0]).toMatchObject({ command: 'bash', args: [expect.stringMatching(/skills\/jira-cli\/scripts\/jira-run.sh$/), 'issue', 'list', '--jql', 'project IS NOT EMPTY AND parent = BCIN-1 AND type = Defect', '--raw', '--paginate', '0:100'], options: { timeout: 10000, env: { JIRA_API_TOKEN: 'fixture-token' } } });
  expect(calls[1].args.at(-1)).toBe('2:100');
  expect(await readFile(source.file, 'utf8')).toBe(source.text);
});

it('a boundary timeout produces explicit skipped sections and preserves local metrics', async () => {
  const f = await tree(); fixtures.push(f);
  await run(f.root, { candidates: [['real']] });
  const execute = async () => { const error = new Error('timeout'); error.code = 'ETIMEDOUT'; throw error; };
  await generateBenchmark({ root: f.root, now, jira: jiraAdapter({ execute, config: {} }) });
  const report = await readFile(join(f.root, 'BENCHMARK.md'), 'utf8');
  expect(report).toContain('| Overall | 1 / 1 (100.0%)');
  expect(report.match(/Skipped: Jira unavailable/g)).toHaveLength(2);
});
