// writeExploreRunMetrics: the I/O edge of the explore_run record, with real temp folders and a fixture transcript.
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readTaskMetrics, validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs';
import { writeExploreRunMetrics } from '../../lib/metrics/writeIo.mjs';
import { T, summary, triage } from './fixtures.mjs';

const S1 = '11111111-2222-3333-4444-555555555555';
const NOW = new Date(T('13:00:00'));
const assistant = (n, s, input) => JSON.stringify({ type: 'assistant', timestamp: T(s), requestId: `r${n}`, message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
const user = (s, text) => JSON.stringify({ type: 'user', timestamp: T(s), message: { role: 'user', content: text } });
const json = value => `${JSON.stringify(value)}\n`;

const setup = ({ withSummary = true } = {}) => {
  const base = mkdtempSync(join(tmpdir(), 'xpl-metrics-'));
  const projects = join(base, 'projects');
  mkdirSync(join(projects, 'p', S1, 'subagents'), { recursive: true });
  writeFileSync(join(projects, 'p', `${S1}.jsonl`), [user('10:14:10', 'explore'), assistant(1, '10:14:20', 1000)].join('\n'));
  writeFileSync(join(projects, 'p', S1, 'subagents', 'agent-i.jsonl'), [user('11:42:00', 'Write x/improve/proposals.md'), assistant(2, '11:43:00', 400)].join('\n'));
  const exploreDir = join(base, 'output', 'qa-test-explore', 'BCIN-1234', summary.runId);
  mkdirSync(join(exploreDir, 'receipts'), { recursive: true });
  writeFileSync(join(exploreDir, 'receipts', `session-claude-${S1}.json`), json({ schema: 1, skill: 'qa-test-explore', runtime: 'claude', sessionId: S1, startedAt: T('10:14:00'), endedAt: T('11:50:00') }));
  if (withSummary) writeFileSync(join(exploreDir, 'summary.json'), json(summary));
  const skillMdPath = join(base, 'SKILL.md');
  writeFileSync(skillMdPath, '---\nname: qa-test-explore\nversion: 9.8.7\n---\n');
  return { exploreDir, opts: { exploreDir, now: NOW, projectsDir: projects, skillMdPath } };
};

const effortLine = (skill, at, minutes) => json({ schema: 'qa-human-effort/v1', at, skill, activity: 'triage', minutes, round: null, note: null });

describe('writeExploreRunMetrics', () => {
  it('dry run: a valid record from the folder, the stamp, the transcript and the SKILL.md version', async () => {
    const { exploreDir, opts } = setup();
    const result = await writeExploreRunMetrics({ ...opts, dryRun: true });
    expect(result.warnings).toEqual([]);
    expect(validateTaskMetrics(result.record, { runDir: exploreDir })).toEqual([]);
    expect(result.record).toMatchObject({ task_id: `explore_run:${summary.runId}`, harness_version: '9.8.7', llm_cost_source: 'transcript', evidence: ['summary.json', 'receipts/'] });
    expect(result.record.steps.map(s => s.name)).toEqual(['coordinator', 'improver', 'bombadil']);
    expect(readTaskMetrics(exploreDir)).toEqual([]);
  });

  it('writes the record into metrics/, with triage counts and only the skill own effort', async () => {
    const { exploreDir, opts } = setup();
    writeFileSync(join(exploreDir, 'triage.json'), json(triage));
    mkdirSync(join(exploreDir, 'metrics'));
    writeFileSync(join(exploreDir, 'metrics', 'human-effort.jsonl'), effortLine('qa-test-explore', T('11:45:00'), 4) + effortLine('qa-test-run', T('11:46:00'), 9));
    const result = await writeExploreRunMetrics(opts);
    expect(result.written).toMatch(/metrics\/.+\.json$/);
    const [one] = readTaskMetrics(exploreDir);
    expect(one.errors).toEqual([]);
    expect(one.record).toMatchObject({ human_intervention_minutes: 4, evidence: ['summary.json', 'triage.json', 'metrics/human-effort.jsonl', 'receipts/'] });
    expect(one.record.context).toMatchObject({ bombadil_only: 1, triaged: 3, human_minutes_triage: 4, unstamped_activity: 0 });
  });

  it('warns and writes nothing without a summary.json, or with an invalid one', async () => {
    const { exploreDir, opts } = setup({ withSummary: false });
    expect(await writeExploreRunMetrics(opts)).toEqual({ warning: expect.stringMatching(/no summary\.json/) });
    writeFileSync(join(exploreDir, 'summary.json'), '{ not json');
    expect((await writeExploreRunMetrics(opts)).warning).toMatch(/summary\.json is not valid/);
    writeFileSync(join(exploreDir, 'summary.json'), json({ ...summary, status: 'maybe' }));
    expect((await writeExploreRunMetrics(opts)).warning).toMatch(/summary\.json is not valid.*status/);
    expect(readTaskMetrics(exploreDir)).toEqual([]);
  });

  it('ignores a bad or foreign triage.json with a warning', async () => {
    const { exploreDir, opts } = setup();
    writeFileSync(join(exploreDir, 'triage.json'), json({ ...triage, runId: 'other' }));
    const result = await writeExploreRunMetrics({ ...opts, dryRun: true });
    expect(result.warnings).toEqual([expect.stringMatching(/triage\.json .*ignored/)]);
    expect(result.record.context).toMatchObject({ bombadil_only: null, triaged: null });
  });

  it('warns when the record would be invalid (no session and no activity)', async () => {
    const { exploreDir, opts } = setup();
    writeFileSync(join(exploreDir, 'summary.json'), json({ ...summary, startedAt: null, endedAt: null }));
    writeFileSync(join(exploreDir, 'receipts', `session-claude-${S1}.json`), json({ schema: 1, skill: 'qa-test-run', runtime: 'claude', sessionId: S1, startedAt: T('10:14:00'), endedAt: null }));
    expect((await writeExploreRunMetrics(opts)).warning).toMatch(/explore_run record is invalid.*attempts/);
  });
});
