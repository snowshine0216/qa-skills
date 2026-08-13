import { describe, it, expect } from 'vitest';
import { buildManifest, buildSubagentPrompt } from '../../lib/review/build_summary_review_spawn_manifest.mjs';

describe('buildManifest — agentName contract', () => {
  it('returns agentName qa-reviewer', () => {
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-reviewer');
  });

  it('has no model field', () => {
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].dispatch).not.toHaveProperty('model');
  });

  it('includes task in args', () => {
    const manifest = buildManifest('my task');
    expect(manifest.requests[0].dispatch.args.task).toBe('my task');
  });
});

describe('buildSubagentPrompt', () => {
  it('prompt is report-only — does not mention structural fix instructions', () => {
    const prompt = buildSubagentPrompt({
      runDir: '/tmp/run',
      featureKey: 'TEST-1',
      rubricPaths: { formattingRef: '/refs/fmt.md', reviewRubric: '/refs/rubric.md' },
      reviewNotesPath: null,
      approvalFeedbackPath: null,
      round: 1,
    });
    expect(prompt).toContain('report-only');
    expect(prompt).not.toContain('apply the minimal fix');
    expect(prompt).not.toContain('Structural Fix Rules');
  });

  it('round > 1 includes prior review notes block', () => {
    const prompt = buildSubagentPrompt({
      runDir: '/tmp/run',
      featureKey: 'TEST-1',
      rubricPaths: { formattingRef: '/refs/fmt.md', reviewRubric: '/refs/rubric.md' },
      reviewNotesPath: '/tmp/run/context/phase4_review_notes.md',
      approvalFeedbackPath: null,
      round: 2,
    });
    expect(prompt).toContain('Prior Review Notes (Round 1)');
  });

  it('round 1 does not include prior review notes block', () => {
    const prompt = buildSubagentPrompt({
      runDir: '/tmp/run',
      featureKey: 'TEST-1',
      rubricPaths: { formattingRef: '/refs/fmt.md', reviewRubric: '/refs/rubric.md' },
      reviewNotesPath: null,
      approvalFeedbackPath: null,
      round: 1,
    });
    expect(prompt).not.toContain('Prior Review Notes');
  });
});
