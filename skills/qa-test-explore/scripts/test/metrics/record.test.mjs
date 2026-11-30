// buildExploreRunRecord: one qa-task-metrics/v1 explore_run record per qa-test-explore run (X7a).
import { describe, expect, it } from 'vitest';
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs';
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs';
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs';
import { SUM_TOLERANCE } from '../../../../../lib/task-metrics/schema.mjs';
import { buildExploreRunRecord } from '../../lib/metrics/record.mjs';
import { OPUS, T, entry, interval, summary, triage } from './fixtures.mjs';

const usd = entries => costRow(entries, LLM_RATE_AUTHORITY).usd;

// Session 1 runs the explore; session 2 triages and dispatches the improver plus one other subagent.
const s1Main = [entry('10:14:00', 4000, 200), entry('11:41:00', 1000)];
const s2Main = [entry('12:01:00', 3000, 100)];
const improver = [entry('12:05:00', 2000, 300)];
const other = [entry('12:06:00', 500, 50)];
const improverTask = 'Read output/qa-test-explore/BCIN-1234/20261127-101500/improve/input.json: one qa-test-explore run ... Write .../improve/proposals.md';

const sessions = [
  { sessionId: 's1', runtime: 'claude', startedAt: T('10:14:00'), endedAt: T('11:45:00'), usage: { main: s1Main, active: [interval('10:14:00', 30_000)], subagents: [] } },
  {
    sessionId: 's2', runtime: 'claude', startedAt: T('12:00:00'), endedAt: T('12:10:00'),
    usage: {
      main: s2Main, active: [interval('12:01:00', 20_000)],
      subagents: [{ task: improverTask, usage: improver, active: [interval('12:05:00', 40_000)] }, { task: 'Summarise the classes', usage: other, active: null }],
    },
  },
];

const base = {
  summary, triage, sessions, effort: { minutes: 6, byActivity: { triage: 6 } }, activity: [summary.startedAt, summary.endedAt, T('12:08:00')],
  harnessVersion: '0.2.0', recordedAt: T('12:10:05'), evidence: ['summary.json', 'triage.json'],
};

const stepCost = record => record.steps.reduce((s, step) => s + step.llm_cost_usd, 0);
const byName = (record, name) => record.steps.find(s => s.name === name);

describe('buildExploreRunRecord: a run, then a triage session with the improver', () => {
  const record = buildExploreRunRecord(base);

  it('is a valid explore_run record with the run identity', () => {
    expect(validateTaskMetrics(record)).toEqual([]);
    expect(record).toMatchObject({
      schema: 'qa-task-metrics/v1', skill: 'qa-test-explore', task_type: 'explore_run', task_id: 'explore_run:20261127-101500',
      run_id: '20261127-101500', round_id: 'BCIN-1234@explore-20261127-101500', product_area: 'unknown', build_id: '11.5.0100',
      platform_version: null, agent_verdict: 'ok', reference_verdict: null, model: OPUS, harness_version: '0.2.0',
      llm_cost_source: 'transcript', evidence: ['summary.json', 'triage.json'], human_intervention_minutes: 6, recorded_at: T('12:10:05'),
      evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    });
  });

  it('has one session attempt per session: earlier ones continued, the last carries the explore status', () => {
    expect(record.attempts.map(a => [a.n, a.kind, a.outcome, a.elapsed_seconds, a.cost_source])).toEqual([
      [1, 'session', 'continued', 5460, 'transcript'], [2, 'session', 'ok', 600, 'transcript'],
    ]);
    expect(record.attempts[1].llm_cost_usd).toBeCloseTo(usd([...s2Main, ...improver, ...other]), 12);
    expect(record.llm_cost_usd).toBeCloseTo(usd([...s1Main, ...s2Main, ...improver, ...other]), 12);
    expect(record.elapsed_seconds).toBe(6060);
  });

  it('splits the cost into coordinator, improver, subagents and a zero-cost bombadil machine step', () => {
    expect(record.steps.map(s => [s.name, s.group])).toEqual([['coordinator', 'agent'], ['improver', 'subagent'], ['subagents', 'subagent'], ['bombadil', 'machine']]);
    expect(byName(record, 'coordinator')).toMatchObject({ tokens: 8300, ai_seconds: 50, wall_seconds: 6060 });
    expect(byName(record, 'coordinator').llm_cost_usd).toBeCloseTo(usd([...s1Main, ...s2Main]), 12);
    expect(byName(record, 'improver')).toMatchObject({ tokens: 2300, ai_seconds: 40, llm_cost_usd: usd(improver) });
    expect(byName(record, 'subagents')).toMatchObject({ tokens: 550, ai_seconds: null, llm_cost_usd: usd(other) });
    expect(byName(record, 'bombadil')).toEqual({ name: 'bombadil', group: 'machine', llm_cost_usd: 0, tokens: 0, ai_seconds: null, wall_seconds: 3324, machine_seconds: 3324 });
    expect(Math.abs(stepCost(record) - record.llm_cost_usd)).toBeLessThanOrEqual(SUM_TOLERANCE);
  });

  it('carries the run facts in a flat context with no key naming a password', () => {
    expect(record.context).toEqual({
      jira_key: 'BCIN-1234', env_id: 'tec-l-1183620', explore_status: 'ok', profile_version: '3', classes: 3, unknown_classes: 2,
      replays: 2, candidates: 1, deferred: 1, bombadil_only: 1, triaged: 3, live_minutes: 55.4, runs: 2, session_count: 2,
      unstamped_activity: 0, human_minutes_triage: 6,
    });
    expect(Object.keys(record.context).filter(k => k.includes('pass'))).toEqual([]);
  });

  it('does not mutate its input', () => {
    const frozen = JSON.parse(JSON.stringify(base));
    const deepFreeze = o => { Object.values(o).forEach(v => v && typeof v === 'object' && deepFreeze(v)); return Object.freeze(o); };
    expect(() => buildExploreRunRecord(deepFreeze(frozen))).not.toThrow();
  });
});

describe('buildExploreRunRecord: untriaged, keyless and unmeasured runs', () => {
  it('has null triage counts before triage, and names the round after the environment without a key', () => {
    const record = buildExploreRunRecord({ ...base, triage: null, summary: { ...summary, key: null } });
    expect(record.context).toMatchObject({ jira_key: null, bombadil_only: null, triaged: null });
    expect(record.round_id).toBe('tec-l-1183620@explore-20261127-101500');
    expect(validateTaskMetrics(record)).toEqual([]);
  });

  it('carries a stopped or invalid status as the verdict and the last outcome', () => {
    const record = buildExploreRunRecord({ ...base, summary: { ...summary, status: 'stopped', stopReason: 'Chrome left running' } });
    expect(record.agent_verdict).toBe('stopped');
    expect(record.attempts.map(a => a.outcome)).toEqual(['continued', 'stopped']);
    expect(record.context.explore_status).toBe('stopped');
  });

  it('is unavailable, never $0, when a session has no transcript (another runtime)', () => {
    const codex = { sessionId: 'c', runtime: 'codex', startedAt: T('12:20:00'), endedAt: T('12:30:00'), usage: null };
    const record = buildExploreRunRecord({ ...base, sessions: [...sessions, codex], activity: [] });
    expect(validateTaskMetrics(record)).toEqual([]);
    expect(record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null });
    expect(record.attempts.map(a => a.llm_cost_usd)).toEqual([null, null, null]);
    expect(record.steps.every(s => s.llm_cost_usd === null)).toBe(true);
    expect(byName(record, 'coordinator')).toMatchObject({ tokens: null, ai_seconds: null });
    expect(byName(record, 'bombadil')).toMatchObject({ tokens: 0, machine_seconds: 3324 });
  });

  it('is unavailable when agent activity falls outside every stamp window', () => {
    const record = buildExploreRunRecord({ ...base, activity: [T('09:00:00'), summary.endedAt] });
    expect(record.llm_cost_source).toBe('unavailable');
    expect(record.context.unstamped_activity).toBe(1);
    expect(validateTaskMetrics(record)).toEqual([]);
  });

  it('with no stamped session, the activity is one unavailable unstamped attempt carrying the status', () => {
    const record = buildExploreRunRecord({ ...base, sessions: [] });
    expect(record.attempts).toEqual([{
      n: 1, kind: 'unstamped', started_at: T('10:15:00'), ended_at: T('12:08:00'), outcome: 'ok', model: 'unknown',
      elapsed_seconds: 6780, llm_cost_usd: null, cost_source: 'unavailable',
    }]);
    expect(record).toMatchObject({ model: 'unknown', llm_cost_source: 'unavailable', llm_cost_usd: null });
    expect(record.steps.map(s => s.name)).toEqual(['coordinator', 'bombadil']);
    expect(byName(record, 'coordinator')).toMatchObject({ llm_cost_usd: null, tokens: null, ai_seconds: null });
    expect(record.context).toMatchObject({ session_count: 0, unstamped_activity: 3 });
    expect(validateTaskMetrics(record)).toEqual([]);
  });

  it('has no human minutes when no effort was recorded', () => {
    const record = buildExploreRunRecord({ ...base, effort: null });
    expect(record.human_intervention_minutes).toBe(0);
    expect(Object.keys(record.context).filter(k => k.startsWith('human_minutes_'))).toEqual([]);
  });
});

describe('buildExploreRunRecord: model and effort on every spending step (owner, 2026-11-30)', () => {
  it('names the session model and effort on each step that spent tokens', () => {
    const withEffort = sessions.map(s => ({ ...s, usage: { ...s.usage, thinkingEffort: 'high' } }));
    const record = buildExploreRunRecord({ ...base, sessions: withEffort });
    expect(validateTaskMetrics(record)).toEqual([]);
    const spending = record.steps.filter(s => s.tokens > 0);
    expect(spending.length).toBeGreaterThan(0);
    expect(spending.every(s => s.model === OPUS && s.effort === 'high')).toBe(true);
    expect(record.attempts.every(a => a.thinking_effort === 'high')).toBe(true);
  });
});

describe('buildExploreRunRecord: an idle window names the session model', () => {
  it('uses the session model when the window used no tokens', () => {
    const idle = { ...sessions[0], usage: { main: [], active: [], subagents: [], thinkingEffort: 'high', sessionModel: OPUS } };
    const record = buildExploreRunRecord({ ...base, sessions: [idle] });
    expect(record.attempts[0]).toMatchObject({ model: OPUS, thinking_effort: 'high' });
    expect(record.model).toBe(OPUS);
  });
});
