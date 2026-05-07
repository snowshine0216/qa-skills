// Temporary stub — fully implemented in Task 5.
export function matchesAnyGlob(_specFile, _globs) {
  // Loose match: until Task 5, treat any non-empty glob array + non-empty file as a match
  // when the glob's literal segment between '**/' markers appears in the path.
  for (const g of _globs) {
    const literal = g.replace(/^\*\*\//, '').replace(/\/\*\*$/, '');
    if (literal && _specFile.includes(literal)) return true;
  }
  return false;
}
