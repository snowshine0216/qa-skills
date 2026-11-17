import { describe, expect, it } from 'vitest';
import { canonicalFeatureDir } from '../../lib/featureDir/canonicalFeatureDir.mjs';

describe('canonicalFeatureDir', () => {
  it('places the plan under the main root output folder', () => {
    expect(canonicalFeatureDir({ mainRoot: '/repo/qa-skills', key: 'BCIN-6386' }))
      .toBe('/repo/qa-skills/output/qa-test-plan/BCIN-6386');
  });

  it('accepts suffixed keys used by staged plans', () => {
    expect(canonicalFeatureDir({ mainRoot: '/repo', key: 'BCIN-1140-android' }))
      .toBe('/repo/output/qa-test-plan/BCIN-1140-android');
  });

  it.each(['', '..', '../BCIN-1', 'BCIN-1/x', '.hidden', 'a b'])('rejects unsafe key %j', key => {
    expect(() => canonicalFeatureDir({ mainRoot: '/repo', key })).toThrow(/feature key/);
  });

  it('rejects a relative main root', () => {
    expect(() => canonicalFeatureDir({ mainRoot: 'repo', key: 'BCIN-1' })).toThrow(/absolute/);
  });
});
