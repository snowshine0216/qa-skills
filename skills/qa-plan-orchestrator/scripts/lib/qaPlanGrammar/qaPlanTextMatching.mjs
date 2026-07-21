// Plan-grammar contract: generic phrase/disposition/status-keyword matching
// shared by the qa-plan-orchestrator validators. Pure text transforms only.
// Extracted from qaPlanValidators.mjs (Batch 3B).

import { normalizeContent } from './qaPlanSectionGrammar.mjs';

export const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'after',
  'before',
  'still',
  'next',
  'action',
  'comment',
  'trigger',
  'unclear',
]);

export function includesAny(text, phrases) {
  const lower = normalizeContent(text).toLowerCase();
  return phrases.filter((phrase) => lower.includes(phrase));
}

export function parseDisposition(section, allowedValues) {
  const bulletValues = section
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim().toLowerCase());
  const allowed = new Set(allowedValues.map((value) => value.toLowerCase()));
  return {
    values: bulletValues,
    invalid: bulletValues.filter((value) => !allowed.has(value)),
  };
}

export function tokenizeReference(text) {
  return normalizeContent(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 4 && !STOPWORDS.has(token));
}

// LLM commonly appends a free-text reason after the status keyword in the same cell,
// e.g. `accepted-risk — reason: regression watch ...` or `accepted-risk: deferred`.
// Match the leading status keyword and discard any trailing free-text. Status keywords
// only contain a-z, digits, hyphens, and underscores (e.g. `accepted-risk`, `bypass-review`,
// `partially_resolved`); the first character that is not in that alphabet terminates the keyword.
export function normalizeStatusKeyword(rawStatus) {
  const trimmed = String(rawStatus || '').toLowerCase().trim();
  const match = trimmed.match(/^([a-z][a-z0-9_-]*)/);
  return match ? match[1] : trimmed;
}
