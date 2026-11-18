// Pure check that a TC id from the frozen draft is never repurposed for a different case.
import { titleSimilarity } from './caseTitles.mjs';

// Below this overlap of title words, the plan's case is a different case under an old id.
// On BCIN-6386 every owner-edited title scored 0.71 or more; 1% of distinct-case pairs reached 0.5.
export const REUSED_TITLE_SIMILARITY = 0.5;

const ID = /^TC-(\d+)$/;

// A bare heading or id-only line has no title to compare, so it is never evidence of reuse.
const hasTitle = title => Boolean(title?.trim());

export function reusedCaseIds({ frozenCases, planCases, threshold = REUSED_TITLE_SIMILARITY }) {
  const frozenTitles = new Map(frozenCases.map(({ id, title }) => [id, title]));
  return planCases
    .filter(({ id, title }) => frozenTitles.has(id) && hasTitle(frozenTitles.get(id)) && hasTitle(title))
    .map(({ id, title }) => ({
      id,
      frozenTitle: frozenTitles.get(id),
      planTitle: title,
      similarity: titleSimilarity(frozenTitles.get(id), title),
    }))
    .filter(({ similarity }) => similarity < threshold);
}

// The next `count` unused ids after the highest one, padded to the widest existing number.
export function nextFreeCaseIds(ids, count) {
  const numbers = ids.map(id => ID.exec(id)?.[1]).filter(Boolean);
  const width = Math.max(2, ...numbers.map(digits => digits.length));
  const highest = Math.max(0, ...numbers.map(Number));
  return Array.from({ length: count }, (_, index) => `TC-${String(highest + index + 1).padStart(width, '0')}`);
}

export function reusedIdProblems({ frozenCases, frozenIds, planCases }) {
  const reused = reusedCaseIds({ frozenCases, planCases });
  const allIds = [...frozenIds, ...frozenCases.map(({ id }) => id), ...planCases.map(({ id }) => id)];
  const freeIds = nextFreeCaseIds(allIds, reused.length);
  return reused.map(({ id, frozenTitle, planTitle }, index) =>
    `${id} is reused: the frozen draft names it "${frozenTitle}" but the plan names it "${planTitle}"; `
      + `keep the frozen case under ${id} or retire it, and give the new case ${freeIds[index]}`);
}
