import { describe, it, expect, afterEach } from 'vitest';
import { buildManifest, buildSubagentPrompt } from './build_summary_review_spawn_manifest.mjs';

describe('build_summary_review_spawn_manifest — model field', () => {
  const origEnv = { ...process.env };

  afterEach(() => {
    // Restore env after each test
    for (const key of Object.keys(process.env)) {
      if (!(key in origEnv)) delete process.env[key];
    }
    Object.assign(process.env, origEnv);
  });

  it('defaults to haiku model when QA_SUMMARY_REVIEW_MODEL is not set', () => {
    delete process.env.QA_SUMMARY_REVIEW_MODEL;
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].openclaw.model).toBe('claude-haiku-4-5');
  });

  it('uses sonnet model when QA_SUMMARY_REVIEW_MODEL=sonnet', () => {
    process.env.QA_SUMMARY_REVIEW_MODEL = 'sonnet';
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].openclaw.model).toBe('claude-sonnet-4-6');
  });

  it('uses opus model when QA_SUMMARY_REVIEW_MODEL=opus', () => {
    process.env.QA_SUMMARY_REVIEW_MODEL = 'opus';
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].openclaw.model).toBe('claude-opus-4-6');
  });

  it('falls back to haiku for unknown model value', () => {
    process.env.QA_SUMMARY_REVIEW_MODEL = 'gpt-5.4';
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].openclaw.model).toBe('claude-haiku-4-5');
  });

  it('model is nested at entry.openclaw.model not entry.openclaw.args.model', () => {
    delete process.env.QA_SUMMARY_REVIEW_MODEL;
    const manifest = buildManifest('test prompt');
    const entry = manifest.requests[0];
    expect(entry.openclaw.model).toBeDefined();
    expect(entry.openclaw.args.model).toBeUndefined();
  });

  it('trims whitespace from QA_SUMMARY_REVIEW_MODEL before lookup', () => {
    process.env.QA_SUMMARY_REVIEW_MODEL = '  sonnet  ';
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].openclaw.model).toBe('claude-sonnet-4-6');
  });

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
});
