import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildDefectSummary } from '../../lib/defects/buildDefectSummary.mjs';

async function makeDefectsRunDir(root, featureKey, jiraRaw) {
  const dir = join(root, 'output', 'defects-analysis', featureKey);
  await mkdir(join(dir, 'context'), { recursive: true });
  await writeFile(join(dir, 'context', 'jira_raw.json'), JSON.stringify(jiraRaw), 'utf8');
  await writeFile(join(dir, `${featureKey}_REPORT_FINAL.md`), '# Report\n', 'utf8');
  return dir;
}

describe('buildDefectSummary — feature key exclusion', () => {
  it('excludes the feature key itself from defects and counts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'defect-summary-'));
    try {
      const featureKey = 'BCIN-7624';
      const defectsRunDir = await makeDefectsRunDir(root, featureKey, {
        issues: [
          { key: featureKey, fields: { summary: 'Feature', status: { name: 'In Progress' }, priority: { name: 'Critical' } } },
          { key: 'BCIN-8235', fields: { summary: 'Real defect 1', status: { name: 'To Do' }, priority: { name: 'High' } } },
          { key: 'BCIN-8241', fields: { summary: 'Real defect 2', status: { name: 'To Do' }, priority: { name: 'Low' } } },
        ],
      });
      const result = await buildDefectSummary({ featureKey, defectsRunDir });
      expect(result.totalDefects).toBe(2);
      expect(result.openDefects).toBe(2);
      expect(result.defects.map((d) => d.key)).toEqual(['BCIN-8235', 'BCIN-8241']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns noDefectsFound=true when only the feature key is present', async () => {
    const root = await mkdtemp(join(tmpdir(), 'defect-summary-'));
    try {
      const featureKey = 'FEAT-1';
      const defectsRunDir = await makeDefectsRunDir(root, featureKey, {
        issues: [
          { key: featureKey, fields: { summary: 'Feature', status: { name: 'To Do' }, priority: { name: 'Medium' } } },
        ],
      });
      const result = await buildDefectSummary({ featureKey, defectsRunDir });
      expect(result.totalDefects).toBe(0);
      expect(result.noDefectsFound).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
