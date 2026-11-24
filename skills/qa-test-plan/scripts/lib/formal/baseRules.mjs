// The base rules of a surface: the INVARIANT names in its base cfg (<module>.cfg in the surface folder). Pure.
// A broken rule that is not one of them (and not a REACH_* target or the deadlock check) is a feature rule.
const KEYWORDS = new Set(['SPECIFICATION', 'INIT', 'NEXT', 'CONSTANT', 'CONSTANTS', 'INVARIANT', 'INVARIANTS', 'PROPERTY',
  'PROPERTIES', 'CONSTRAINT', 'CONSTRAINTS', 'ACTION_CONSTRAINT', 'ACTION_CONSTRAINTS', 'SYMMETRY', 'VIEW',
  'CHECK_DEADLOCK', 'POSTCONDITION', 'ALIAS']);

const dropComments = cfg => cfg.replace(/\(\*[\s\S]*?\*\)/g, ' ').replace(/\\\*[^\n]*/g, '');

export function cfgInvariants(cfg) {
  const tokens = dropComments(cfg).split(/\s+/).filter(Boolean);
  return tokens.reduce(({ inside, names }, token) => {
    if (KEYWORDS.has(token)) return { inside: token.startsWith('INVARIANT'), names };
    return { inside, names: inside ? [...names, token] : names };
  }, { inside: false, names: [] }).names;
}
