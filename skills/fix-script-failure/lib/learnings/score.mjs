import { matchesAnyGlob } from './glob.mjs';

const DEFAULT_GLOB_BONUS = 0;

export function scorePattern(pattern, input, options = {}) {
  const { errorMsg = '', specFile = '' } = input;
  const { spec_glob_bonus = DEFAULT_GLOB_BONUS } = options;

  const sigs = pattern.error_signatures ?? [];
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
