// Case checks for build links, console excerpt, attempts, signals, signature,
// cluster and evidence entries. Pure.
import { check, checkEnum, isIsoUtc, isNonEmptyString, isObject, isSha8, join } from './validate.mjs';

export const EXCERPT_MAX_BYTES = 4096;
export const ATTEMPT_MESSAGE_MAX = 500;
export const ATTEMPT_OUTCOMES = Object.freeze(['failed', 'passed']);
export const EVIDENCE_KINDS = Object.freeze([
  'console-excerpt', 'spec-source', 'spectre-run', 'spectre-baseline', 'spectre-test', 'spectre-diff', 'hand-screenshot',
]);

const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const byteLength = (s) => new TextEncoder().encode(s).length;

const arrayOf = (value, path, entryErrors) =>
  Array.isArray(value) ? value.flatMap((entry, i) => entryErrors(entry, `${path}[${i}]`)) : [`${path}: must be an array`];

const BUILD_LINKS = Object.freeze(['url', 'consoleUrl', 'consoleTextUrl']);

export const buildErrors = (build) => {
  if (!isObject(build)) return ['build: must be an object'];
  return [
    ...check(Number.isInteger(build.number) && build.number > 0, 'build.number', 'must be a positive integer'),
    ...BUILD_LINKS.flatMap((key) => check(isNonEmptyString(build[key]), `build.${key}`, 'must be a non-empty string')),
    ...check(isIsoUtc(build.timestamp), 'build.timestamp', 'must be ISO-8601 UTC'),
  ];
};

export const excerptErrors = (excerpt) =>
  check(typeof excerpt === 'string' && byteLength(excerpt) <= EXCERPT_MAX_BYTES, 'excerpt',
    `must be a string of at most ${EXCERPT_MAX_BYTES} bytes`);

const attemptErrors = (a, path) => {
  if (!isObject(a)) return [`${path}: must be an object`];
  return [
    ...check(Number.isInteger(a.n) && a.n > 0, join(path, 'n'), 'must be a positive integer'),
    ...checkEnum(a.outcome, ATTEMPT_OUTCOMES, join(path, 'outcome')),
    ...check(typeof a.message === 'string' && a.message.length <= ATTEMPT_MESSAGE_MAX, join(path, 'message'),
      `must be a string of at most ${ATTEMPT_MESSAGE_MAX} characters`),
  ];
};

const signalErrors = (s, path) => {
  if (!isObject(s)) return [`${path}: must be an object`];
  return [
    ...check(isNonEmptyString(s.id), join(path, 'id'), 'must be a non-empty string'),
    ...check(isNonEmptyString(s.evidence), join(path, 'evidence'), 'must be a non-empty string'),
  ];
};

// Relative, no `..` segment, no drive letter or leading slash. Existence is
// checked by the I/O layer, not here.
export const isSafeRelativePath = (p) =>
  isNonEmptyString(p) &&
  !/^[\\/]/.test(p) &&
  !/^[A-Za-z]:/.test(p) &&
  !p.split(/[\\/]/).includes('..');

const evidenceEntryErrors = (e, path) => {
  if (!isObject(e)) return [`${path}: must be an object`];
  return [
    ...checkEnum(e.kind, EVIDENCE_KINDS, join(path, 'kind')),
    ...check(isSafeRelativePath(e.path), join(path, 'path'), 'must be relative without .. (relative to the run dir)'),
    ...check(e.url == null || isNonEmptyString(e.url), join(path, 'url'), 'must be a string or null'),
    ...check(typeof e.sha256 === 'string' && SHA256_PATTERN.test(e.sha256), join(path, 'sha256'), 'must be a sha256 hex digest'),
  ];
};

const signatureErrors = (c) => {
  const expected = `${c.job}#${c.build?.number}:${c.signature}`;
  return [
    ...check(isSha8(c.signature), 'signature', 'must be a sha8 of the normalized first failure message'),
    ...check(c.cluster === expected, 'cluster', `must be "${expected}"`),
  ];
};

export const caseEvidenceErrors = (c) => [
  ...buildErrors(c.build),
  ...excerptErrors(c.excerpt),
  ...arrayOf(c.attempts, 'attempts', attemptErrors),
  ...arrayOf(c.signals, 'signals', signalErrors),
  ...signatureErrors(c),
  ...arrayOf(c.evidence, 'evidence', evidenceEntryErrors),
];
