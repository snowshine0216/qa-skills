/**
 * Pure function: merge feature_design.json content into background_solution_seed.
 *
 * Preference rule: feature_design fields win over empty/absent seed fields.
 * Existing non-empty seed fields are preserved when the corresponding design field is empty.
 */

function normalize(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function mergeFeatureDesignSeed(seed, featureDesign) {
  const bg = normalize(featureDesign.backgroundText);
  const problem = normalize(featureDesign.problemText);
  const solution = normalize(featureDesign.solutionText);
  const outOfScope = normalize(featureDesign.outOfScopeText);

  const mergedOutOfScope = outOfScope || normalize(seed.outOfScopeText || '');
  const outOfScopeLines = mergedOutOfScope
    ? mergedOutOfScope.split('\n').filter(Boolean)
    : (seed.outOfScopeLines ?? []);

  return {
    ...seed,
    backgroundText: bg || normalize(seed.backgroundText || ''),
    problemText: problem || normalize(seed.problemText || ''),
    solutionText: solution || normalize(seed.solutionText || ''),
    outOfScopeText: mergedOutOfScope,
    outOfScopeLines,
  };
}
