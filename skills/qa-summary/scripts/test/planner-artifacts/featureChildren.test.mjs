import { describe, expect, it } from 'vitest';

import {
  fetchFeatureChildKeys,
  mergeFeatureChildKeys,
  parseFeatureChildRows,
} from '../../lib/planner-artifacts/featureChildren.mjs';

describe('parseFeatureChildRows', () => {
  it('keeps only Story and Task rows, ignoring malformed and other issue types', () => {
    expect(parseFeatureChildRows([
      'BCVE-1\tStory',
      'BCVE-2\tDefect',
      'not-a-row',
      '\tTask',
      'BCVE-3\tTask',
    ].join('\n'))).toEqual(['BCVE-1', 'BCVE-3']);
  });

  it('de-duplicates rows before applying the 50-child cap', () => {
    const duplicateRows = Array.from({ length: 50 }, () => 'BCVE-1\tStory');

    expect(parseFeatureChildRows([
      ...duplicateRows,
      'BCVE-2\tTask',
    ].join('\n'))).toEqual(['BCVE-1', 'BCVE-2']);
  });
});

describe('mergeFeatureChildKeys', () => {
  it('preserves first-seen order while de-duplicating and capping the combined result', () => {
    expect(mergeFeatureChildKeys(
      ['BCVE-1', 'BCVE-2'],
      ['BCVE-2', 'BCVE-3', 'BCVE-4'],
      3,
    )).toEqual(['BCVE-1', 'BCVE-2', 'BCVE-3']);
  });

  it('caps the default combined result at 50 children', () => {
    const nativeKeys = Array.from({ length: 50 }, (_, index) => `BCVE-${index + 1}`);

    expect(mergeFeatureChildKeys(nativeKeys, ['BCVE-50', 'BCVE-51'])).toHaveLength(50);
    expect(mergeFeatureChildKeys(nativeKeys, ['BCVE-50', 'BCVE-51']).at(-1)).toBe('BCVE-50');
  });
});

describe('fetchFeatureChildKeys', () => {
  it('queries StrategyAgile hierarchy children as key,type rows', () => {
    const calls = [];
    const result = fetchFeatureChildKeys('BCVE-9000', {
      runJiraCli(args) {
        calls.push(args);
        return { ok: true, stdout: 'BCVE-1\tStory\nBCVE-2\tTask\n' };
      },
    });

    expect(result).toEqual(['BCVE-1', 'BCVE-2']);
    expect(calls).toEqual([[
      'issue', 'list', '-q', 'project IS NOT EMPTY AND parent = BCVE-9000 AND type IN (Story, Task)',
      '--plain', '--columns', 'key,type', '--no-headers',
    ]]);
  });

  it('warns and preserves the native-child fallback when hierarchy lookup fails', () => {
    const warnings = [];
    const hierarchyKeys = fetchFeatureChildKeys('BCVE-9000', {
      runJiraCli() {
        return { ok: false, reason: 'jira CLI exited 1: permission denied' };
      },
      warn(message) {
        warnings.push(message);
      },
    });

    expect(hierarchyKeys).toEqual([]);
    expect(mergeFeatureChildKeys(['BCVE-1'], hierarchyKeys)).toEqual(['BCVE-1']);
    expect(warnings).toEqual([
      'WARNING: could not discover hierarchy children for BCVE-9000 — jira CLI exited 1: permission denied',
    ]);
  });
});
