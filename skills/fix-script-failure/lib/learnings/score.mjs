import { matchesAnyGlob } from './glob.mjs';

const DEFAULT_GLOB_BONUS = 0;

export function scorePattern(pattern, input, options = {}) {
  const { errorMsg = '', specFile = '' } = input;
  const { spec_glob_bonus = DEFAULT_GLOB_BONUS } = options;

  // Blank entries are not signatures: `''` is a substring of every string, so an
  // unfiltered blank would match all errors and silently rank the pattern first.
  // Guard on `typeof string` too, so a malformed non-string entry is ignored
  // rather than throwing mid-scan (old behavior coerced it to a non-match).
  const sigs = (pattern.error_signatures ?? []).filter((s) => typeof s === 'string' && s.trim() !== '');
  if (sigs.length === 0) {
    throw new Error(`scorePattern: pattern '${pattern.id}' has no error_signatures`);
  }

  const matched = sigs.filter((s) => errorMsg.includes(s)).length;
  const base = matched / sigs.length;

  const globs = pattern.spec_globs ?? [];
  const bonus = specFile && globs.length > 0 && matchesAnyGlob(specFile, globs)
    ? spec_glob_bonus
    : 0;

  return base + bonus;
}
