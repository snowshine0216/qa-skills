// isImproverTask / exploreStepsOf: which subagents are the improver's, and the steps of an empty session.
import { describe, expect, it } from 'vitest';
import { buildImproveManifest } from '../../lib/improveManifest.mjs';
import { exploreStepsOf, isImproverTask } from '../../lib/metrics/steps.mjs';

describe('isImproverTask', () => {
  it('matches the improve manifest task text the parent forwards verbatim', () => {
    const manifest = buildImproveManifest({ runId: 'R1', exploreDir: 'output/qa-test-explore/BCIN-1/R1' });
    expect(isImproverTask(manifest.requests[0].dispatch.args.task)).toBe(true);
  });

  it('matches the agent name or the improve:<runId> label, and nothing else', () => {
    expect(isImproverTask('You are qa-test-explore-improver.')).toBe(true);
    expect(isImproverTask('label improve:20261127-101500')).toBe(true);
    expect(isImproverTask('Summarise the classes')).toBe(false);
    expect(isImproverTask('improvements/input.json')).toBe(false);
    expect(isImproverTask(null)).toBe(false);
  });
});

describe('exploreStepsOf', () => {
  it('has only coordinator and bombadil when no subagent ran', () => {
    const sessions = [{ startedAt: 'a', endedAt: 'b', usage: { main: [], active: [], subagents: [] } }];
    const steps = exploreStepsOf({ sessions, elapsed: 10, liveMinutes: 0.5, unavailable: false });
    expect(steps.map(s => [s.name, s.llm_cost_usd, s.tokens, s.wall_seconds])).toEqual([['coordinator', 0, 0, 10], ['bombadil', 0, 0, 30]]);
  });
});
