import { describe, it, expect } from 'vitest';
import { featurePrsToManifestContext } from '../lib/feature_prs_to_manifest_context.mjs';

describe('featurePrsToManifestContext — pure function', () => {
  it('returns a prompt fragment listing URLs and linkedIssueKeys', () => {
    const prs = [
      { url: 'https://github.com/org/repo/pull/10', linkedIssueKey: 'FEAT-201', repository: 'org/repo', number: 10 },
      { url: 'https://github.com/org/repo/pull/11', linkedIssueKey: 'FEAT-202', repository: 'org/repo', number: 11 },
    ];
    const fragment = featurePrsToManifestContext(prs);
    expect(fragment).toContain('https://github.com/org/repo/pull/10');
    expect(fragment).toContain('FEAT-201');
    expect(fragment).toContain('https://github.com/org/repo/pull/11');
    expect(fragment).toContain('FEAT-202');
  });

  it('handles empty input gracefully', () => {
    const fragment = featurePrsToManifestContext([]);
    expect(typeof fragment).toBe('string');
    expect(fragment.length).toBeGreaterThan(0);
  });

  it('includes sourceKind: feature_change instruction', () => {
    const prs = [{ url: 'https://github.com/org/repo/pull/5', linkedIssueKey: 'FEAT-100', repository: 'org/repo', number: 5 }];
    const fragment = featurePrsToManifestContext(prs);
    expect(fragment).toContain('feature_change');
  });
});
