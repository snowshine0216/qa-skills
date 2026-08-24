import { describe, it, expect } from 'vitest';
import { buildFeatureContextPrompt, buildFeatureContextManifest } from '../../lib/context-seeds/build_feature_context_spawn_manifest.mjs';
import { join } from 'node:path';

describe('buildFeatureContextPrompt', () => {
  it('includes SE_DESIGN_URL override when provided', () => {
    const prompt = buildFeatureContextPrompt({
      featureKey: 'FEAT-100',
      runDir: '/tmp/run',
      subTaskKeys: ['FEAT-101', 'FEAT-102'],
      seDesignUrl: 'https://wiki.example.com/pages/111',
      featureContextRef: '/path/to/feature-context.md',
    });
    expect(prompt).toContain('https://wiki.example.com/pages/111');
    expect(prompt).toContain('FEAT-100');
  });

  it('lists every sub-task key in the prompt', () => {
    const prompt = buildFeatureContextPrompt({
      featureKey: 'FEAT-200',
      runDir: '/tmp/run',
      subTaskKeys: ['FEAT-201', 'FEAT-202', 'FEAT-203'],
      seDesignUrl: null,
      featureContextRef: '/path/to/feature-context.md',
    });
    expect(prompt).toContain('FEAT-201');
    expect(prompt).toContain('FEAT-202');
    expect(prompt).toContain('FEAT-203');
  });

  it('references feature_design.json output path inside runDir', () => {
    const prompt = buildFeatureContextPrompt({
      featureKey: 'FEAT-300',
      runDir: '/tmp/myrun',
      subTaskKeys: [],
      seDesignUrl: null,
      featureContextRef: '/path/to/feature-context.md',
    });
    expect(prompt).toContain('/tmp/myrun/context/feature_design.json');
  });

  it('references feature_prs.json output path inside runDir', () => {
    const prompt = buildFeatureContextPrompt({
      featureKey: 'FEAT-300',
      runDir: '/tmp/myrun',
      subTaskKeys: [],
      seDesignUrl: null,
      featureContextRef: '/path/to/feature-context.md',
    });
    expect(prompt).toContain('/tmp/myrun/context/feature_prs.json');
  });

  it('instructs the collector to use strict Jira and GitHub PR discovery', () => {
    const prompt = buildFeatureContextPrompt({
      featureKey: 'FEAT-300',
      runDir: '/tmp/myrun',
      subTaskKeys: ['FEAT-301'],
      seDesignUrl: null,
      featureContextRef: '/path/to/feature-context.md',
    });

    expect(prompt).toContain('jira issue view <CHILD> --raw');
    expect(prompt).toContain('gh search prs "<ISSUE-KEY>"');
    expect(prompt).toContain('^ISSUE-KEY[;:]');
    expect(prompt).toContain('Exclude PRs whose state is closed');
    expect(prompt).toContain('Deduplicate canonical PRs by `owner/repository#number`');
  });
});

describe('buildFeatureContextManifest', () => {
  it('has manifest shape matching existing defect-summary manifest', () => {
    const manifest = buildFeatureContextManifest('some prompt text');
    expect(manifest).toMatchObject({
      version: 1,
      source_kind: expect.stringContaining('feature-context'),
      count: 1,
    });
    expect(manifest.requests).toHaveLength(1);
    expect(manifest.requests[0].dispatch.args.task).toBe('some prompt text');
  });
});
