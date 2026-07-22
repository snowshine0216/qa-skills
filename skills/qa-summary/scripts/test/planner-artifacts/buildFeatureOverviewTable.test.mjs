import { describe, it, expect } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildFeatureOverviewTable, extractPlanHeader } from '../../lib/planner-artifacts/buildFeatureOverviewTable.mjs';

describe('buildFeatureOverviewTable — feature key hyperlink', () => {
  it('renders Feature row as hyperlink when jiraBaseUrl is provided', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'BCIN-7001',
      planPath: null,
      summaryPath: null,
      jiraMetadata: { release: 'v2.0', qa_owner: 'Alice', summary: 'Test feature' },
      jiraBaseUrl: 'https://strategyagile.atlassian.net',
    });
    expect(result.markdown).toContain('[BCIN-7001](https://strategyagile.atlassian.net/browse/BCIN-7001)');
  });

  it('renders Feature row as plain text when jiraBaseUrl is absent', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'BCIN-7001',
      planPath: null,
      summaryPath: null,
      jiraMetadata: null,
    });
    expect(result.markdown).toContain('| Feature | BCIN-7001 |');
    expect(result.markdown).not.toContain('[BCIN-7001](');
  });

  it('uses featureKey from param regardless of plan content when jiraBaseUrl is set', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'FEAT-42',
      planPath: null,
      summaryPath: null,
      jiraMetadata: null,
      jiraBaseUrl: 'https://example.atlassian.net',
    });
    expect(result.markdown).toContain('[FEAT-42](https://example.atlassian.net/browse/FEAT-42)');
  });

  it('populates se_design and ux_design from jiraMetadata', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'FEAT-1',
      planPath: null,
      summaryPath: null,
      jiraMetadata: { se_design: 'Bob Smith', ux_design: 'Carol Jones' },
    });
    expect(result.markdown).toContain('| SE Design | Bob Smith |');
    expect(result.markdown).toContain('| UX Design | Carol Jones |');
  });

  it('strips trailing slash from jiraBaseUrl to avoid double-slash in URL', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'BCIN-7001',
      planPath: null,
      summaryPath: null,
      jiraMetadata: null,
      jiraBaseUrl: 'https://strategyagile.atlassian.net/',
    });
    expect(result.markdown).toContain('[BCIN-7001](https://strategyagile.atlassian.net/browse/BCIN-7001)');
    expect(result.markdown).not.toContain('//browse/');
  });

  it('shows PENDING placeholder for se_design and ux_design when not in jiraMetadata', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'FEAT-2',
      planPath: null,
      summaryPath: null,
      jiraMetadata: { release: 'v1', qa_owner: 'Alice' },
    });
    expect(result.markdown).toContain('[PENDING \u2014 No SE Design or UX Design available.]');
  });
});

describe('extractPlanHeader', () => {
  it('returns text from H1 up to the first --- separator', () => {
    const plan = [
      '# Feature QA Plan — BCIN-7624: Browse Attributes',
      '',
      '**Feature:** Browse Attributes/Elements inside a User Hierarchy',
      '**Release:** 26.06 (2026-06-18)',
      '**Conflunce Link:** https://example.atlassian.net/wiki/spaces/X/pages/1',
      '',
      '---',
      '',
      '- EndToEnd',
      '    - some scenario',
    ].join('\n');
    const header = extractPlanHeader(plan);
    expect(header).toContain('# Feature QA Plan — BCIN-7624');
    expect(header).toContain('**Feature:** Browse Attributes/Elements inside a User Hierarchy');
    expect(header).toContain('**Release:** 26.06 (2026-06-18)');
    expect(header).toContain('**Conflunce Link:**');
    expect(header).not.toContain('- EndToEnd');
  });

  it('returns text from H1 up to the first ## section when no --- separator exists', () => {
    const plan = [
      '# Feature QA Plan — FEAT-1: Some feature',
      '**Feature:** Some feature',
      '**Release:** v1',
      '',
      '## Scenarios',
      '',
      '- scenario one',
    ].join('\n');
    const header = extractPlanHeader(plan);
    expect(header).toContain('**Feature:** Some feature');
    expect(header).toContain('**Release:** v1');
    expect(header).not.toContain('## Scenarios');
    expect(header).not.toContain('scenario one');
  });

  it('returns empty string for empty or null input', () => {
    expect(extractPlanHeader('')).toBe('');
    expect(extractPlanHeader(null)).toBe('');
    expect(extractPlanHeader(undefined)).toBe('');
  });

  it('returns the whole document if there is no separator and no ## heading', () => {
    const plan = [
      '# Title',
      '**Feature:** Only',
    ].join('\n');
    expect(extractPlanHeader(plan)).toBe(plan);
  });
});

describe('buildFeatureOverviewTable — design-link aliases', () => {
  it('maps **Conflunce Link:** to SE Design row when plan header has it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — BCIN-7624: Browse',
        '**Feature:** Browse Attributes/Elements inside a User Hierarchy',
        '**Release:** 26.06',
        '**Conflunce Link:** https://example.atlassian.net/wiki/spaces/X/pages/1',
        '',
        '---',
        '',
        '## Scenarios',
        '- something',
      ].join('\n'), 'utf8');

      const result = await buildFeatureOverviewTable({
        featureKey: 'BCIN-7624',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
        jiraBaseUrl: null,
      });
      expect(result.markdown).toContain('| SE Design | https://example.atlassian.net/wiki/spaces/X/pages/1 |');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('maps correctly-spelled **Confluence Link:** to SE Design row', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — FEAT-1: Foo',
        '**Confluence Link:** https://example.atlassian.net/wiki/x',
        '',
        '---',
      ].join('\n'), 'utf8');

      const result = await buildFeatureOverviewTable({
        featureKey: 'FEAT-1',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
      });
      expect(result.markdown).toContain('| SE Design | https://example.atlassian.net/wiki/x |');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('buildFeatureOverviewTable — feature_name extraction', () => {
  it('renders Feature row with em-dash suffix from the first **Feature:** line', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — BCIN-7624: Browse Attributes',
        '**Feature:** Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)',
        '**Release:** 26.06',
        '**Feature:** BCIN-7624',
        '',
        '---',
      ].join('\n'), 'utf8');

      const result = await buildFeatureOverviewTable({
        featureKey: 'BCIN-7624',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
        jiraBaseUrl: 'https://example.atlassian.net',
      });
      expect(result.markdown).toContain(
        '| Feature | [BCIN-7624](https://example.atlassian.net/browse/BCIN-7624) — Browse Attributes/Elements inside a User Hierarchy (Library Report Editor) |'
      );
      expect(result.featureName).toBe(
        'Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)'
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('renders Feature row as bare hyperlink when no descriptive **Feature:** line exists', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'FEAT-1',
      planPath: null,
      summaryPath: null,
      jiraMetadata: null,
      jiraBaseUrl: 'https://example.atlassian.net',
    });
    expect(result.markdown).toContain('| Feature | [FEAT-1](https://example.atlassian.net/browse/FEAT-1) |');
    expect(result.markdown).not.toContain('[FEAT-1](https://example.atlassian.net/browse/FEAT-1) —');
    expect(result.featureName).toBe(null);
  });

  it('ignores **Feature:** value when it equals the feature key', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — FEAT-2: Foo',
        '**Feature:** FEAT-2',
        '',
        '---',
      ].join('\n'), 'utf8');
      const result = await buildFeatureOverviewTable({
        featureKey: 'FEAT-2',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
        jiraBaseUrl: 'https://example.atlassian.net',
      });
      expect(result.markdown).toContain('| Feature | [FEAT-2](https://example.atlassian.net/browse/FEAT-2) |');
      expect(result.markdown).not.toContain('[FEAT-2](https://example.atlassian.net/browse/FEAT-2) —');
      expect(result.featureName).toBe(null);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('buildFeatureOverviewTable — qa-plan-orchestrator header table aliases', () => {
  it('maps Target Release → Release and Design Document → SE Design from header table', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — FEAT-99',
        '',
        '| Field | Value |',
        '| --- | --- |',
        '| Feature ID | FEAT-99 |',
        '| Target Release | 26.06 |',
        '| Feature Summary | Some Feature Description |',
        '| Design Document | [Design Doc](https://example.com/doc) |',
        '| UX / Figma | https://figma.com/abc |',
        '',
        '## Scenarios',
        '- scenario one',
      ].join('\n'), 'utf8');

      const result = await buildFeatureOverviewTable({
        featureKey: 'FEAT-99',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
      });
      expect(result.markdown).toContain('| Release | 26.06 |');
      expect(result.markdown).toContain('| SE Design | [Design Doc](https://example.com/doc) |');
      expect(result.markdown).toContain('| UX Design | https://figma.com/abc |');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
