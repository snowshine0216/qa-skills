import { describe, expect, it } from 'vitest';
import { assertAbsoluteMainRoot, isSafeSegment } from '../outputSegment.mjs';

describe('isSafeSegment', () => {
  it.each(['BCIN-6386', 'BCIN-1140-android', 'blind-BCIN-9416-20261020', '20261118-1132', 'run_a.2'])('accepts %j', value => {
    expect(isSafeSegment(value)).toBe(true);
  });

  it.each(['', '..', '../BCIN-1', 'BCIN-1/x', '.hidden', 'a b', 'a..b', null, undefined, 12])('rejects %j', value => {
    expect(isSafeSegment(value)).toBe(false);
  });
});

describe('assertAbsoluteMainRoot', () => {
  it('returns an absolute main root unchanged', () => {
    expect(assertAbsoluteMainRoot('/repo/qa-skills')).toBe('/repo/qa-skills');
  });

  it.each(['repo', '', null, undefined])('rejects %j', mainRoot => {
    expect(() => assertAbsoluteMainRoot(mainRoot)).toThrow(/main root must be an absolute path/);
  });
});
