import { describe, it, expect } from 'vitest';
import { matchesAnyGlob, globToRegex } from '../glob.mjs';

describe('globToRegex', () => {
  it('matches ** as any number of path segments', () => {
    const re = globToRegex('**/reportEditor/**');
    expect(re.test('a/b/reportEditor/c/d.spec.js')).toBe(true);
    expect(re.test('reportEditor/c.spec.js')).toBe(true);
    expect(re.test('a/b/c.spec.js')).toBe(false);
  });

  it('matches * as non-slash chars', () => {
    const re = globToRegex('*.spec.js');
    expect(re.test('foo.spec.js')).toBe(true);
    expect(re.test('foo/bar.spec.js')).toBe(false);
  });

  it('treats a literal path as exact', () => {
    const re = globToRegex('specs/regression/foo.spec.js');
    expect(re.test('specs/regression/foo.spec.js')).toBe(true);
    expect(re.test('xspecs/regression/foo.spec.js')).toBe(false);
  });

  it('escapes regex metacharacters in the literal portions', () => {
    const re = globToRegex('foo.bar/baz.spec.js');
    expect(re.test('foo.bar/baz.spec.js')).toBe(true);
    expect(re.test('fooXbar/baz.spec.js')).toBe(false);
  });
});

describe('matchesAnyGlob', () => {
  it('returns true if at least one glob matches', () => {
    expect(matchesAnyGlob('a/reportEditor/x.spec.js', ['**/grid/**', '**/reportEditor/**'])).toBe(true);
  });

  it('returns false if no glob matches', () => {
    expect(matchesAnyGlob('a/grid/x.spec.js', ['**/reportEditor/**'])).toBe(false);
  });

  it('returns false on empty glob list', () => {
    expect(matchesAnyGlob('a/b/c.js', [])).toBe(false);
  });

  it('returns false on empty file path', () => {
    expect(matchesAnyGlob('', ['**/foo/**'])).toBe(false);
  });
});
