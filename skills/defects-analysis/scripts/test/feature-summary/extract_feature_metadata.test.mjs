import { it, expect } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { extractFeatureMetadata } from '../../lib/feature-summary/extract_feature_metadata.mjs';

it('extractFeatureMetadata preserves Jira issue type from route_decision schema', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-feature-metadata-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({
        run_key: 'BCIN-7289',
        route_kind: 'reporter_scope_single_key',
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'route_decision.json'),
      JSON.stringify({
        run_key: 'BCIN-7289',
        route_kind: 'reporter_scope_single_key',
        jira_issue_type: 'Feature',
      }),
      'utf8',
    );

    const metadata = extractFeatureMetadata(runDir, 'BCIN-7289');

    expect(metadata.issue_type).toBe('Feature');
    const persisted = JSON.parse(
      await readFile(join(runDir, 'context', 'feature_metadata.json'), 'utf8'),
    );
    expect(persisted.issue_type).toBe('Feature');
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

it('extractFeatureMetadata preserves release version passed from a release coordinator run', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-feature-metadata-release-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({
        run_key: 'BCIN-7289',
        route_kind: 'reporter_scope_single_key',
        release_version_context: '26.04',
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'route_decision.json'),
      JSON.stringify({
        run_key: 'BCIN-7289',
        route_kind: 'reporter_scope_single_key',
        jira_issue_type: 'Feature',
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'jira_raw.json'),
      JSON.stringify({
        issues: [
          {
            key: 'BCIN-7289',
            fields: {
              summary: 'Embed Library Report Editor into the Workstation Report Authoring',
            },
          },
        ],
      }),
      'utf8',
    );

    const metadata = extractFeatureMetadata(runDir, 'BCIN-7289');

    expect(metadata.release_version).toBe('26.04');
    const persisted = JSON.parse(
      await readFile(join(runDir, 'context', 'feature_metadata.json'), 'utf8'),
    );
    expect(persisted.release_version).toBe('26.04');
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

it('extractFeatureMetadata uses FEATURE_TITLE_HINT when Jira payload lacks a feature summary', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-feature-metadata-hint-'));
  const previousHint = process.env.FEATURE_TITLE_HINT;
  process.env.FEATURE_TITLE_HINT = 'Auto Dashboard Reliability Improvements';
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'context', 'route_decision.json'),
      JSON.stringify({
        run_key: 'AHSC-1972',
        route_kind: 'reporter_scope_single_key',
        jira_issue_type: 'Feature',
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'jira_raw.json'),
      JSON.stringify({
        issues: [
          {
            key: 'ACSC-4918',
            fields: {
              summary: 'Information window layout breaks after adding visualization',
              parent: { key: 'AHSC-1972' },
            },
          },
        ],
      }),
      'utf8',
    );

    const metadata = extractFeatureMetadata(runDir, 'AHSC-1972');

    expect(metadata.feature_title).toBe('Auto Dashboard Reliability Improvements');
    const persisted = JSON.parse(
      await readFile(join(runDir, 'context', 'feature_metadata.json'), 'utf8'),
    );
    expect(persisted.feature_title).toBe('Auto Dashboard Reliability Improvements');
  } finally {
    if (previousHint === undefined) {
      delete process.env.FEATURE_TITLE_HINT;
    } else {
      process.env.FEATURE_TITLE_HINT = previousHint;
    }
    await rm(runDir, { recursive: true, force: true });
  }
});

it('resolves feature_title from jira_raw parent when existing title equals runKey', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-feature-metadata-parent-title-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'context', 'feature_metadata.json'),
      JSON.stringify({
        feature_key: 'BCIN-976',
        feature_title: 'BCIN-976',
        issue_type: 'Feature',
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'jira_raw.json'),
      JSON.stringify({
        issues: [
          {
            key: 'BCIN-1001',
            fields: {
              summary: 'Child defect',
              parent: {
                key: 'BCIN-976',
                fields: {
                  summary: 'Real Feature Title',
                },
              },
            },
          },
        ],
      }),
      'utf8',
    );

    const metadata = extractFeatureMetadata(runDir, 'BCIN-976');

    expect(metadata.feature_title).toBe('Real Feature Title');
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

it('does not override feature_title when existing title differs from runKey', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-feature-metadata-existing-title-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'context', 'feature_metadata.json'),
      JSON.stringify({
        feature_key: 'BCIN-976',
        feature_title: 'Some Real Title',
        issue_type: 'Feature',
      }),
      'utf8',
    );
    await writeFile(
      join(runDir, 'context', 'jira_raw.json'),
      JSON.stringify({
        issues: [
          {
            key: 'BCIN-1001',
            fields: {
              summary: 'Child defect',
              parent: {
                key: 'BCIN-976',
                fields: {
                  summary: 'Overridden Title',
                },
              },
            },
          },
        ],
      }),
      'utf8',
    );

    const metadata = extractFeatureMetadata(runDir, 'BCIN-976');

    expect(metadata.feature_title).toBe('Some Real Title');
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});
