// Executable-steps wording contract: per-line lint checks built on the
// phrase/vocabulary lists in executableStepsWordingLists.mjs. Extracted
// from qaPlanValidators.mjs (Batch 3B).

import { isDesignVocabularyMatch } from '../promptDrafting/designVocabulary.mjs';
import {
  CAMEL_CASE_PRODUCT_NAME_ALLOWLIST,
  FIXTURE_NAME_PATTERN,
  ALL_CAPS_ACRONYM_TOKENS,
  ALL_CAPS_ACRONYM_REGEX,
} from './executableStepsWordingLists.mjs';

export function hasCamelCaseImplementationToken(line, { designVocab = null } = {}) {
  const camelPattern = /[a-z]+[A-Z][A-Za-z0-9]+/
  // Split into whitespace-separated tokens; strip leading/trailing edge
  // punctuation so "iPhone," / "iPad." resolve to "iPhone" / "iPad" before the
  // allow-list check. Keep the ORIGINAL pre-strip word too — design-vocabulary
  // identifiers can start with an underscore (e.g. `_DocSelectorActions`,
  // `_preservedLayout`) and the edge-strip would drop that underscore, so
  // matching the post-strip token alone would miss the vocab entry. We pass
  // the original to isDesignVocabularyMatch which extracts identifier-shape
  // sub-tokens including the leading underscore.
  const rawWords = line.match(/\S+/g) || []
  return rawWords.some((rawWord) => {
    const word = rawWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
    if (!camelPattern.test(word)) return false
    if (CAMEL_CASE_PRODUCT_NAME_ALLOWLIST.has(word)) return false
    if (FIXTURE_NAME_PATTERN.test(word)) return false
    // Kebab-segment exception: tokens that contain at least one ASCII hyphen
    // are product-facing labels (Pendo tag names, analytics event names, CSS
    // classes) rather than internal implementation identifiers. An embedded
    // camelCase run inside such a token (e.g. `copy-selectors-toPage`) is
    // tag-naming convention, not an implementation leak. Internal identifiers
    // in JS/TS source never contain hyphens.
    if (word.includes('-')) return false
    if (isDesignVocabularyMatch(word, designVocab)) return false
    if (isDesignVocabularyMatch(rawWord, designVocab)) return false
    return true
  })
}

// Implementation-token bans (e.g. "service") match by case-insensitive substring,
// which sweeps in vocabulary identifiers that happen to contain the banned token —
// `DocDataService.getCopyControlAction` includes "service". This shelter narrows
// the ban: when EVERY whitespace-bounded token in the line that contains the
// banned substring is also a design-vocabulary match, the line is exempt.
export function isImplementationTokenSheltered(line, matchedToken, designVocab) {
  if (!designVocab || designVocab.size === 0) return false;
  const lowered = String(matchedToken || '').toLowerCase();
  if (!lowered) return false;
  const rawWords = line.match(/\S+/g) || [];
  let sawMatch = false;
  for (const rawWord of rawWords) {
    if (!rawWord.toLowerCase().includes(lowered)) continue;
    sawMatch = true;
    const word = rawWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    if (!isDesignVocabularyMatch(word, designVocab)
      && !isDesignVocabularyMatch(rawWord, designVocab)) {
      return false;
    }
  }
  return sawMatch;
}

export function hasAllCapsAcronymToken(line, { designVocab = null } = {}) {
  // Apply the acronym ban only to tokens that are NOT in the design vocabulary.
  // A design that names `API` or `DOM` as a testable contract still merits a
  // verbatim assertion in the draft; the spelled-out ban is a stylistic default
  // for prose, not a hard rule.
  if (!ALL_CAPS_ACRONYM_REGEX.test(line)) return false
  if (!designVocab || designVocab.size === 0) return true
  for (const token of ALL_CAPS_ACRONYM_TOKENS) {
    if (!new RegExp(`\\b${token}\\b`).test(line)) continue
    if (!isDesignVocabularyMatch(token, designVocab)) return true
  }
  return false
}
