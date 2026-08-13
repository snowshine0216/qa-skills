import { describe, it, expect } from 'vitest';
import {
  buildManifest,
  buildSubagentPrompt,
} from '../../lib/review/build_summary_refactor_spawn_manifest.mjs';

describe('buildManifest — agentName contract', () => {
  it('returns agentName qa-summary-refactor', () => {
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-summary-refactor');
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
  it('is editor-only — instructs fixing findings, not re-judging them', () => {
    const prompt = buildSubagentPrompt({
      draftPath: '/tmp/run/drafts/TEST-1_QA_SUMMARY_DRAFT.md',
      reviewNotesPath: '/tmp/run/context/phase4_review_notes.md',
      refactorSummaryPath: '/tmp/run/context/phase4_refactor_summary.md',
      round: 1,
    });
    expect(prompt).toContain('editor-only');
    expect(prompt).not.toContain('Do NOT apply any fixes');
  });

  it('names the draft path, review notes path, and refactor summary path', () => {
    const prompt = buildSubagentPrompt({
      draftPath: '/tmp/run/drafts/TEST-1_QA_SUMMARY_DRAFT.md',
      reviewNotesPath: '/tmp/run/context/phase4_review_notes.md',
      refactorSummaryPath: '/tmp/run/context/phase4_refactor_summary.md',
      round: 2,
    });
    expect(prompt).toContain('/tmp/run/drafts/TEST-1_QA_SUMMARY_DRAFT.md');
    expect(prompt).toContain('/tmp/run/context/phase4_review_notes.md');
    expect(prompt).toContain('/tmp/run/context/phase4_refactor_summary.md');
  });

  it('instructs writing a completion marker so the orchestrator can confirm the round finished', () => {
    const prompt = buildSubagentPrompt({
      draftPath: '/tmp/run/drafts/TEST-1_QA_SUMMARY_DRAFT.md',
      reviewNotesPath: '/tmp/run/context/phase4_review_notes.md',
      refactorSummaryPath: '/tmp/run/context/phase4_refactor_summary.md',
      round: 1,
    });
    expect(prompt).toContain('Refactor Summary');
  });

  it('directs the agent to Blocking Findings and forbids editing review artifacts', () => {
    const prompt = buildSubagentPrompt({
      draftPath: '/tmp/run/drafts/TEST-1_QA_SUMMARY_DRAFT.md',
      reviewNotesPath: '/tmp/run/context/phase4_review_notes.md',
      round: 1,
    });
    expect(prompt).toContain('Blocking Findings');
    expect(prompt).toContain('Do not edit');
  });

  it('warns that a marker written over an unedited draft BLOCKs the round', () => {
    // The orchestrator hashes the draft at dispatch and refuses to re-enter
    // review on a byte-identical file, so the editor has to be told that
    // writing the marker alone is not "done".
    const prompt = buildSubagentPrompt({
      draftPath: '/tmp/run/drafts/TEST-1_QA_SUMMARY_DRAFT.md',
      reviewNotesPath: '/tmp/run/context/phase4_review_notes.md',
      refactorSummaryPath: '/tmp/run/context/phase4_refactor_summary.md',
      round: 1,
    });
    expect(prompt).toContain('byte-identical');
    expect(prompt).toContain('BLOCK');
  });

  it('includes the round number', () => {
    const prompt = buildSubagentPrompt({
      draftPath: '/tmp/run/drafts/TEST-1_QA_SUMMARY_DRAFT.md',
      reviewNotesPath: '/tmp/run/context/phase4_review_notes.md',
      round: 3,
    });
    expect(prompt).toContain('Round 3');
  });
});
