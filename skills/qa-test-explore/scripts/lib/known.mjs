// Known signatures: which violation classes are already known (a defect, environment noise or a tool artifact). Pure.
// A signature is { id, property, match, kind, ref, note }; `match` is a regex source tested against the class's
// normalised item (classes.mjs). The first matching signature in list order wins.

export const KINDS = Object.freeze(['defect', 'noise', 'tool']);
const REQUIRED = Object.freeze(['id', 'property', 'match', 'kind', 'note']);

const isText = v => typeof v === 'string' && v.length > 0;

const compile = signatures => signatures.map(s => ({ ...s, re: new RegExp(s.match) }));

const knownOf = (cls, compiled) => {
  const hit = compiled.find(s => s.property === cls.property && s.re.test(cls.item));
  return hit ? { id: hit.id, kind: hit.kind, ref: hit.ref ?? null } : null;
};

/** Each class with `known: { id, kind, ref } | null`. Signatures must be valid (validateSignatures). */
export function matchKnown(classes, signatures) {
  const compiled = compile(signatures);
  return classes.map(cls => ({ ...cls, known: knownOf(cls, compiled) }));
}

const regexProblem = source => {
  try {
    new RegExp(source);
    return null;
  } catch (error) {
    return `bad regex ${error.message}`;
  }
};

const fieldProblems = s => [
  ...REQUIRED.filter(field => !isText(s?.[field])).map(field => `missing ${field}`),
  ...(s && 'ref' in s && (s.ref === null || isText(s.ref)) ? [] : ['missing ref (a string or null)']),
];

const entryProblems = (s, label) => {
  const missing = fieldProblems(s);
  if (missing.length) return missing.map(p => `${label}: ${p}`);
  const kind = KINDS.includes(s.kind) ? [] : [`unknown kind ${s.kind}`];
  const regex = regexProblem(s.match);
  return [...kind, ...(regex ? [regex] : [])].map(p => `${label}: ${p}`);
};

const duplicateProblems = (s, i, list) => (isText(s?.id) && list.findIndex(o => o?.id === s.id) < i
  ? [`${s.id}: duplicate id`]
  : []);

/** Problems in a signature list: missing fields, unknown kind, bad regex, duplicate id. [] when it is valid. */
export function validateSignatures(list) {
  if (!Array.isArray(list)) return ['signatures must be an array'];
  return list.flatMap((s, i, all) => [
    ...entryProblems(s, isText(s?.id) ? s.id : `#${i}`),
    ...duplicateProblems(s, i, all),
  ]);
}
