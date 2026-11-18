// Pure case-title reading and comparison for the frozen draft's ids.
import { maskMarkdown, section } from '../../../../../lib/qa-plans/markdown.mjs';

// A bullet (`- TC-01 …`) or heading (`##### TC-01 …`) case line; lenient so any draft shape reads.
const CASE_LINE = /^ {0,3}(?:[-*+]\s+|#{3,6} )(TC-\d+)\b[ \t]*(.*)$/;
const PRIORITY = /^\[P\d+\]\s*/;
// The trailing `(surface / mode; automate: …)` suffix, allowing one level of nested parentheses.
const SURFACE_SUFFIX = /\s*\((?:[^()]|\([^()]*\))*\)\s*$/;
const STOP_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'by', 'at', 'as', 'is', 'be']);

function caseTitle(rest) {
  return rest.replace(PRIORITY, '').replace(SURFACE_SUFFIX, '').replace(/^[★⚠\s]+/u, '').trim();
}

function caseLines(text) {
  const normalized = text.replace(/\r\n?/g, '\n');
  return maskMarkdown(section(normalized, 'Cases') ?? normalized).split('\n');
}

// Ids and titles of the cases listed in a draft's Cases section (whole text when it has none).
export function draftCases(text) {
  const parsed = caseLines(text).flatMap(line => {
    const match = CASE_LINE.exec(line);
    return match ? [{ id: match[1], title: caseTitle(match[2]) }] : [];
  });
  return parsed.filter((item, index) => parsed.findIndex(({ id }) => id === item.id) === index);
}

export function titleWords(title) {
  const words = title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return new Set(words.filter(word => !STOP_WORDS.has(word)));
}

// Overlap coefficient of the two titles' word sets: shared words over the smaller set's size.
// An owner who expands or trims a title keeps most of the shorter title's words; a different
// case does not.
export function titleSimilarity(left, right) {
  const a = titleWords(left);
  const b = titleWords(right);
  const smaller = Math.min(a.size, b.size);
  if (smaller === 0) return a.size === b.size ? 1 : 0;
  const shared = [...a].filter(word => b.has(word)).length;
  return shared / smaller;
}
