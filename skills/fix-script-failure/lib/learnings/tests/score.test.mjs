import { describe, it, expect } from 'vitest';
import { scorePattern, scorePatterns } from '../score.mjs';

const samplePattern = {
  id: 'non-determinism/value-swap-flip',
  error_signatures: ['getGridCellTextByPos', "Expected '$"],
  spec_globs: ['**/reportEditor/**'],
};

describe('scorePattern', () => {
  it('returns 0 when no signature matches', () => {
    const score = scorePattern(samplePattern, { errorMsg: 'unrelated error', specFile: '' });
    expect(score).toBe(0);
  });

  it('returns 0.5 when half of signatures match', () => {
    const score = scorePattern(samplePattern, {
      errorMsg: 'something getGridCellTextByPos something',
      specFile: '',
    });
    expect(score).toBeCloseTo(0.5, 5);
  });

  it('returns 1.0 when all signatures match and no glob bonus applies', () => {
    const score = scorePattern(samplePattern, {
      errorMsg: "getGridCellTextByPos failed: Expected '$5' got '$3'",
      specFile: '',
    });
    expect(score).toBeCloseTo(1.0, 5);
  });

  it('adds the glob bonus when specFile matches a spec_glob', () => {
    const score = scorePattern(
      samplePattern,
      {
        errorMsg: "getGridCellTextByPos failed: Expected '$5'",
        specFile: 'specs/regression/reportEditor/sort.spec.js',
      },
      { spec_glob_bonus: 0.15 }
    );
    expect(score).toBeCloseTo(1.15, 5);
  });

  it('adds the glob bonus only once even if multiple globs match', () => {
    const pattern = { ...samplePattern, spec_globs: ['**/reportEditor/**', '**/sort.spec.js'] };
    const score = scorePattern(
      pattern,
      {
        errorMsg: "getGridCellTextByPos failed: Expected '$5'",
        specFile: 'specs/regression/reportEditor/sort.spec.js',
      },
      { spec_glob_bonus: 0.15 }
    );
    expect(score).toBeCloseTo(1.15, 5);
  });

  it('treats empty spec_globs as no glob match (no bonus)', () => {
    const pattern = { ...samplePattern, spec_globs: [] };
    const score = scorePattern(
      pattern,
      {
        errorMsg: "getGridCellTextByPos failed: Expected '$5'",
        specFile: 'specs/regression/reportEditor/sort.spec.js',
      },
      { spec_glob_bonus: 0.15 }
    );
    expect(score).toBeCloseTo(1.0, 5);
  });

  it('throws if the pattern has zero error_signatures (corpus invariant)', () => {
    const pattern = { ...samplePattern, error_signatures: [] };
    expect(() => scorePattern(pattern, { errorMsg: 'x', specFile: '' })).toThrow();
  });

  it('throws if every error_signature is blank (corpus invariant)', () => {
    const pattern = { ...samplePattern, error_signatures: [''], spec_globs: [] };
    expect(() => scorePattern(pattern, { errorMsg: 'anything at all', specFile: '' })).toThrow();
  });

  it('ignores blank signatures so they never inflate the match score', () => {
    const pattern = { ...samplePattern, error_signatures: ['NEEDLE', ''], spec_globs: [] };
    // errorMsg lacks NEEDLE; the blank entry must NOT count as a match.
    const score = scorePattern(pattern, { errorMsg: 'totally unrelated', specFile: '' });
    expect(score).toBe(0);
  });

  it('ignores non-string signature entries instead of throwing mid-scan', () => {
    const pattern = { ...samplePattern, error_signatures: ['getGridCellTextByPos', null, 42], spec_globs: [] };
    const score = scorePattern(pattern, { errorMsg: 'x getGridCellTextByPos y', specFile: '' });
    expect(score).toBe(1); // only the valid string signature is considered, and it matches
  });
});

describe('scorePatterns', () => {
  const valid = { id: 'ok/one', error_signatures: ['NEEDLE'], spec_globs: [] };
  const corrupt = { id: 'bad/blank', error_signatures: [''], spec_globs: [] };

  it('scores valid patterns and isolates throwing patterns into skipped', () => {
    const { scored, skipped } = scorePatterns([valid, corrupt], { errorMsg: 'has NEEDLE here', specFile: '' });
    expect(scored).toEqual([{ pattern: valid, score: 1 }]);
    expect(skipped).toHaveLength(1);
    expect(skipped[0].pattern.id).toBe('bad/blank');
    expect(skipped[0].error).toMatch(/error_signatures/);
  });

  it('one corrupt pattern does not blind the scan to the rest', () => {
    const { scored } = scorePatterns([corrupt, valid], { errorMsg: 'has NEEDLE here', specFile: '' });
    expect(scored.map((s) => s.pattern.id)).toEqual(['ok/one']);
  });

  it('returns empty scored/skipped for an empty pattern list', () => {
    expect(scorePatterns([], { errorMsg: 'x', specFile: '' })).toEqual({ scored: [], skipped: [] });
  });
});
