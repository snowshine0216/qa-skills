// Which feature folder and purpose a run-feature.sh run records.
import { describe, expect, it } from 'vitest';
import { featureDirOf, insideDir, purposeOf } from '../../lib/formal/runContext.mjs';

describe('featureDirOf', () => {
  it('infers the folder above model/', () => {
    expect(featureDirOf({ spec: '/main/output/qa-test-plan/DEMO-1/model/Feature.tla' })).toBe('/main/output/qa-test-plan/DEMO-1');
  });

  it('is null for a module outside a model/ folder', () => {
    expect(featureDirOf({ spec: '/scratch/Feature.tla' })).toBeNull();
  });

  it('takes --feature-dir over the inference', () => {
    expect(featureDirOf({ spec: '/main/plan/model/Feature.tla', flag: '/main/other' })).toBe('/main/other');
  });
});

describe('purposeOf', () => {
  it('is base for the base module itself and check otherwise', () => {
    expect(purposeOf({ module: 'ReportWorkingInstance', baseModule: 'ReportWorkingInstance' })).toBe('base');
    expect(purposeOf({ module: 'Feature', baseModule: 'ReportWorkingInstance' })).toBe('check');
  });

  it('takes --purpose over the default', () => {
    expect(purposeOf({ module: 'Feature', baseModule: 'ReportWorkingInstance', flag: 'able-to-fail' })).toBe('able-to-fail');
  });
});

describe('insideDir', () => {
  it('says whether a path is the folder or under it', () => {
    expect(insideDir('/a/b/c', '/a/b')).toBe(true);
    expect(insideDir('/a/b', '/a/b')).toBe(true);
    expect(insideDir('/a/bc', '/a/b')).toBe(false);
  });
});
