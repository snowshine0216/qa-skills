// Executable-steps wording contract: phrase/vocabulary ban and allow lists
// used to lint XMindMark action/expected-result steps for vague phrasing and
// implementation-leaking identifiers. Extracted from qaPlanValidators.mjs
// (Batch 3B).

export const BANNED_VAGUE_PHRASES = [
  'verify correct behavior',
  'verify expected behavior',
  'ensure it works',
  'test parity',
  'perform another valid action',
  'confirm functionality',
  'validate integration',
  'check the feature',
];

// Well-known camelCase product names that are NOT implementation tokens.
// Extend when new false-positives are reported.
export const CAMEL_CASE_PRODUCT_NAME_ALLOWLIST = new Set([
  'iPhone',
  'iPad',
  'iOS', // forbidden-token-allow: \bios\b product name in a list of product names, not feature coupling
  'macOS',
  'iCloud',
  'iMessage',
  'iWatch',
  'MicroStrategy',
  'iServer',
  'eBay',
  'LinkedIn',
  'GitHub',
  'YouTube',
  'PowerPoint',
  'JavaScript',
  'TypeScript',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'OpenAI',
  'ChatGPT',
])

export const GENERIC_EXPECTED_RESULT_PHRASES = [
  'remains usable',
  'works correctly',
  'correct behavior',
  'safe understandable way',
];

export const IMPLEMENTATION_TOKENS = [
  'service',
  'bridge api',
  'bridge function',
  'internal api',
  'hook',
  'sdk',
  'renderproxy',
  'updatefuncreactcomponent',
];

export const ALL_CAPS_ACRONYM_TOKENS = ['DOM', 'API', 'CSS', 'SDK', 'XSS'];
export const ALL_CAPS_ACRONYM_REGEX = new RegExp(`\\b(${ALL_CAPS_ACRONYM_TOKENS.join('|')})\\b`);

// Item 005 (composition defect between items 001 and 003, live BCIN-8337 run):
// `Iterates:` / `Applies to:` bullets are byte-pinned declaration grammar (ADR-0018,
// phaseDescriptions/iteratesGrammar.mjs), NOT prose action steps. Their values must
// appear byte-verbatim — spineCoverageValidator.mjs proves every spine dimension value
// with an exact Set.has() membership test against coverage_spine.json — and spine /
// capability-matrix values are legitimately camelCase or acronym-shaped (DateTime,
// BigDecimal, HTML, CSS...). The implementation-heavy-wording lint therefore skips
// any line matching this shape; values inside are exempt BY CONSTRUCTION (the line
// can only carry the pinned grammar, never free prose). Anchored to the bullet
// marker: a prose step merely mentioning "Iterates:" mid-sentence is NOT exempt.
//
// Task 3 (checklist 4, upstream fixture capability grammar, fix B1/B2): `Fixture:` /
// `Provides fixture capabilities:` / `Requires fixture capabilities:` are a THIRD
// pinned-declaration-line family, same class as Iterates:/Applies to: above — their
// token grammar (open-vocabulary kebab-case flags, plus the one numeric
// axis-cardinality token) lives in lib/fixture-capabilities.mjs, shared with
// qa-browser-test's planGrammar.mjs, so both intake sides recognize the identical
// annotation syntax. This regex only recognizes the declaration line's SHAPE (bullet
// marker + label + colon) — it never re-parses the token grammar itself — so the
// wording lint skips these lines exactly like Iterates:/Applies to:, without
// duplicating fixture-capabilities.mjs's parsing logic.
export const PINNED_METADATA_GRAMMAR_RE = /^\s*[-*]\s*(?:Iterates|Applies to|Fixture|Provides fixture capabilities|Requires fixture capabilities):\s/;

// Fixture-name convention: PREFIX_PartA[_PartB...] where PREFIX is at least two
// uppercase letters. Examples: FX_MultiPageDashboard, USR_DashboardDesigner,
// PV_RemoveControl_Single, ENV_LibraryWeb2607, DSH_BasicGrid. Tokens matching
// this pattern are permitted at leaf depth so scenarios can reference fixture
// rows verbatim, which keeps the dead-fixture sweep (stripDeadFixtures.mjs)
// from stripping them out of ## Pre-Requisites.
export const FIXTURE_NAME_PATTERN = /^[A-Z]{2,}(_[A-Za-z0-9]+)+$/;
