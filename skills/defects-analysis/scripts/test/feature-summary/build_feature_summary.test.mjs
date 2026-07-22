import { it, expect } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { buildFeatureSummaryData } from '../../lib/feature-summary/build_feature_summary.mjs';

it('buildFeatureSummaryData derives top risk areas from defect text when area is generic', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-build-summary-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'context', 'feature_metadata.json'),
      JSON.stringify({
        feature_key: 'AHSC-1972',
        feature_title: 'Auto Dash Reliability',
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'defect_index.json'),
      JSON.stringify({
        defects: [
          {
            key: 'ACSC-4918',
            summary: 'Information window layout breaks after adding visualization',
            status: 'To Do',
            priority: 'High',
            area: 'General',
          },
          {
            key: 'AHSC-2132',
            summary: 'Rich text box appears in raw Markdown format',
            status: 'Open',
            priority: 'High',
            area: 'General',
          },
          {
            key: 'AHSC-2137',
            summary: 'Asking Auto to change selector to multiple selection is not supported',
            status: 'Open',
            priority: 'High',
            area: 'General',
          },
        ],
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'pr_impact_summary.json'),
      JSON.stringify({
        pr_count: 1,
        repos_changed: ['container-ai-engine-chat-service'],
        top_risky_prs: [
          {
            repository: 'container-ai-engine-chat-service',
            number: 4094,
            risk_level: 'HIGH',
            summary: 'Touches action execution path',
          },
        ],
      }),
      'utf8',
    );

    const { summary } = buildFeatureSummaryData(runDir, 'AHSC-1972');
    expect(summary.top_risk_areas).not.toEqual(['General']);
    expect(summary.top_risk_areas.includes('Information Window')).toBeTruthy();
    expect(summary.top_risk_areas.includes('Rich Text & Narrative Content')).toBeTruthy();
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

it('buildFeatureSummaryData excludes the feature parent key from defects and counts', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-exclude-parent-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'context', 'feature_metadata.json'),
      JSON.stringify({ feature_key: 'BCIN-8099', feature_title: 'Tree view' }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'defect_index.json'),
      JSON.stringify({
        defects: [
          // The feature/parent ticket itself — must NOT be counted as a defect.
          { key: 'BCIN-8099', summary: 'Support tree view', priority: 'Highest', status: 'Validation In Progress', area: 'General' },
          { key: 'BCIN-8836', summary: 'cannot D&D objects', priority: 'High', status: 'Done', area: 'General' },
          { key: 'BCIN-8863', summary: 'shortcut folder ACL', priority: 'Low', status: 'To Do', area: 'General' },
        ],
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'pr_impact_summary.json'),
      JSON.stringify({ pr_count: 0, repos_changed: [], top_risky_prs: [] }),
      'utf8',
    );

    const { summary, defects } = buildFeatureSummaryData(runDir, 'BCIN-8099');
    expect(defects.map((d) => d.key)).not.toContain('BCIN-8099');
    expect(summary.total_defects).toBe(2);
    expect(summary.open_defects).toBe(1);
    expect(summary.open_high_defects).toBe(0);
    expect(summary.blocking_defects).not.toContain('BCIN-8099');
    // Without the fix the lone Highest open "defect" would force risk HIGH.
    expect(summary.risk_level).not.toBe('HIGH');
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

