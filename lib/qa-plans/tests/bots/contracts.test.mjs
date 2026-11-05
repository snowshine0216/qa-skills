import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { readPlan, isPlanApproved } from '../../readPlan.mjs';
import { readRun, realDefectRows, approvedAutomationRows } from '../../readRun.mjs';

const root = new URL('../../../../bots/', import.meta.url);
const expected = {
  'qa-plan-bot.md': 'qa-test-plan',
  'qa-test-bot.md': 'qa-test-run',
  'qa-automation-author-bot.md': 'qa-wdio-author',
  'qa-automation-fix-bot.md': 'qa-wdio-fix-jobs',
};
const scratch = [];
afterEach(async () => Promise.all(scratch.splice(0).map(path => rm(path, { recursive: true, force: true }))));

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 't1089-bots-'));
  scratch.push(dir);
  const source = new URL('../fixtures/run-golden/test-results.md', import.meta.url);
  const plan = await readFile(new URL('../fixtures/detailed.test-plan.md', import.meta.url), 'utf8');
  const run = await readFile(source, 'utf8');
  await writeFile(join(dir, 'test-plan.md'), plan.replace('Status: detailed', 'Status: approved'));
  await writeFile(join(dir, 'test-results.md'), run);
  return dir;
}

it('keeps each bot source short and assigns only its approved skill', async () => {
  expect((await readdir(root)).sort()).toEqual([
    'jira-bot.md', 'orchestrator-bot.md', 'qa-automation-author-bot.md',
    'qa-automation-fix-bot.md', 'qa-plan-bot.md', 'qa-test-bot.md',
  ]);
  for (const [name, skill] of Object.entries(expected)) {
    const text = await readFile(new URL(name, root), 'utf8');
    expect(text.trimEnd().split('\n').length).toBeLessThanOrEqual(40);
    expect(text.match(/`qa-[a-z-]+`/g)).toEqual([`\`${skill}\``]);
    expect(text.split('\n').filter(line => /^(?:- )?Runtime:/.test(line))).toHaveLength(1);
  }
  for (const name of ['jira-bot.md', 'orchestrator-bot.md']) {
    const text = await readFile(new URL(name, root), 'utf8');
    expect(text.trimEnd().split('\n').length).toBeLessThanOrEqual(40);
    expect(text.split('\n').filter(line => /^(?:- )?Runtime:/.test(line))).toHaveLength(1);
  }
});

it('documents shared-reader gates and exact actionable dispatches', async () => {
  const read = async name => readFile(new URL(name, root), 'utf8');
  const [planBot, testBot, authorBot, fixBot, jiraBot, orchestrator] = await Promise.all([
    read('qa-plan-bot.md'), read('qa-test-bot.md'), read('qa-automation-author-bot.md'),
    read('qa-automation-fix-bot.md'), read('jira-bot.md'), read('orchestrator-bot.md'),
  ]);
  expect(planBot).toContain('skeleton-approved');
  expect(planBot).toContain('Status: approved');
  for (const stage of ['missing file', 'skeleton', 'skeleton-approved', 'detailed', 'approved']) expect(planBot).toContain(stage);
  expect(planBot).toContain('Refuse a wrong-stage dispatch');
  expect(planBot).toContain('never replace an approved plan');
  expect(testBot).toMatch(/readPlan[\s\S]*isPlanApproved/);
  expect(authorBot).toContain('approvedAutomationRows(await readRun(runDir), { actionableOnly: true })');
  expect(authorBot).toContain('automation-approved');
  expect(fixBot).toContain('unchanged');
  for (const field of ['project', 'Defect', 'parent', 'summary', 'reader issue report', 'verbatim', 'audit/I-NN.md', 'Attachments', 'run build', 'severity', 'Component:', 'qa-bot-found', 'writeRunCells']) {
    expect(jiraBot).toContain(field);
  }
  expect(jiraBot).toMatch(/realDefectRows\(await readRun\(runDir\), \{ actionableOnly: true \}\)/);
  expect(jiraBot).toContain('nonblank Jira');
  for (const contract of ['readContext({ runDir, featureKey })', 'context.documents', 'context.plan.header.component',
    'context.run.header.build', 'missing required mapping', 'unknown Component', 'unknown affects version',
    "column: 'Jira', value: key", 'unique current candidate', 'rawLine', 'report the created key', 'never create again']) {
    expect(jiraBot).toContain(contract);
  }
  expect(orchestrator).toContain('isPlanApproved(await readPlan');
  expect(orchestrator).toContain('approvedAutomationRows(await readRun(runDir), { actionableOnly: true })');
  expect(orchestrator).toContain('realDefectRows(await readRun(runDir), { actionableOnly: true })');
  expect(orchestrator).toContain('fresh human run request');
  expect(orchestrator).toContain('in-flight');
  expect(orchestrator).toContain('Nonblank Jira');
  expect(orchestrator).toContain('Nonblank Spec');
  const table = orchestrator.split('\n').filter(line => line.startsWith('|'));
  expect(table).toHaveLength(5);
  expect(orchestrator.split('\n').filter(line => line.trim() && !line.startsWith('|') && !line.startsWith('Runtime:'))).toEqual([]);
});

it('leaves a concrete Grok checklist pending and points at the integration sources', async () => {
  const checklist = await readFile(new URL('../../../../docs/handoffs/lean-qa-grok-checklist.md', import.meta.url), 'utf8');
  expect(checklist).toContain('pending human verification');
  expect(checklist).toContain('No Grok check or pilot has passed');
  expect(checklist).toContain('/Users/xuyin/.codex/worktrees/e05d/qa-skills/bots/');
  expect(checklist).toContain('output/qa-test-plan/<FEATURE>/');
  expect(checklist).toContain('output/qa-test-run/<FEATURE>/runs/<RUN_ID>/');
  expect(checklist.match(/\| Pending \|/g)).toHaveLength(8);
  for (const mode of ['status', 'on', 'use cursor', 'off']) expect(checklist).toContain(`code-engine ${mode}`);
  for (const ticket of ['#1092', '#1093', '#1094']) expect(checklist).toContain(ticket);
});

it('rechecks human gates and excludes already-written rows using the shared readers', async () => {
  const dir = await fixture();
  const plan = await readPlan(dir);
  expect(isPlanApproved(plan)).toBe(true);
  await writeFile(join(dir, 'test-plan.md'), (await readFile(join(dir, 'test-plan.md'), 'utf8')).replace('Status: approved', 'Status: skeleton-approved'));
  expect(isPlanApproved(await readPlan(dir))).toBe(false);

  const runText = await readFile(join(dir, 'test-results.md'), 'utf8');
  await writeFile(join(dir, 'test-results.md'), runText
    .replace('| Major | | | |', '| Major | real | | |')
    .replace('| TC-01 | P0 | Browse metadata, add an object, apply and run the report | | |', '| TC-01 | P0 | Browse metadata, add an object, apply and run the report | approved | |'));
  const run = await readRun(dir);
  expect(realDefectRows(run, { actionableOnly: true })).toHaveLength(1);
  expect(approvedAutomationRows(run, { actionableOnly: true })).toHaveLength(1);
  const completed = await readRun(dir);
  const updated = (await readFile(join(dir, 'test-results.md'), 'utf8'))
    .replace('| Major | real | | |', '| Major | real | | PROJ-123 |')
    .replace('| TC-01 | P0 | Browse metadata, add an object, apply and run the report | approved | |', '| TC-01 | P0 | Browse metadata, add an object, apply and run the report | approved | specs/report.spec.js |');
  await writeFile(join(dir, 'test-results.md'), updated);
  expect(realDefectRows(await readRun(dir), { actionableOnly: true })).toHaveLength(0);
  expect(approvedAutomationRows(await readRun(dir), { actionableOnly: true })).toHaveLength(0);
  expect(completed.filePath).toBe(join(dir, 'test-results.md'));
});
