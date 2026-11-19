// Class tokens of qa-review/v1: vocabulary, order, badge colors, Class cell.
// Pure. See docs/2026-11-18-automation-review/SPEC-review-contract.md "Classes".

export const CLASS_TOKENS = Object.freeze([
  'POSSIBLE PROD',
  'SCRIPT',
  'IMAGE',
  'ENV',
  'KNOWN',
  'NOT ASSESSED',
]);

// A job-level case (`<job>#job`) has no TC: it is either not assessed, or a pipeline failure on the
// job itself (ENV), e.g. a MultiJob that cannot trigger a child (clarified 2026-11-18, T6).
export const JOB_LEVEL_CLASSES = Object.freeze(['NOT ASSESSED', 'ENV']);

export const CLASS_ORDER = Object.freeze(
  Object.fromEntries(CLASS_TOKENS.map((token, i) => [token, i + 1])),
);

const badge = (fg, bg) => Object.freeze({ fg, bg });

export const BADGE_COLORS = Object.freeze({
  'POSSIBLE PROD': badge('#b3261e', '#fdecea'),
  SCRIPT: badge('#1f5fbf', '#e8f0fe'),
  IMAGE: badge('#b26a00', '#fff4e0'),
  ENV: badge('#555', '#eee'),
  KNOWN: badge('#2e7d32', '#e8f5e9'),
  'NOT ASSESSED': badge('#777', '#f3f3f3'),
});

// A Jira key (BCIN-10526) or a known-registry id (K-0007).
export const KNOWN_REF_PATTERN = /^(?:[A-Z][A-Z0-9]+-\d+|K-\d{4})$/;

export const isClassToken = (value) => CLASS_TOKENS.includes(value);

// A ref containing "prod" would put "prod" into a KNOWN cell, which bot
// contract rule 2 forbids, so it is not a valid ref.
export const isKnownRef = (value) =>
  typeof value === 'string' && KNOWN_REF_PATTERN.test(value) && !/prod/i.test(value);

export const compareClasses = (a, b) => (CLASS_ORDER[a] ?? 99) - (CLASS_ORDER[b] ?? 99);

// Rendered Class cell, or null when the token/ref pair cannot be rendered.
export const renderClassCell = (token, knownRef = null) => {
  if (!isClassToken(token)) return null;
  if (token !== 'KNOWN') return token;
  return isKnownRef(knownRef) ? `KNOWN (${knownRef})` : null;
};
