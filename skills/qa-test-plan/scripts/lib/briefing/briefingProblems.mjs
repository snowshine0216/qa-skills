// Pure checks that keep briefing.md honest against its test-plan.md.
import { sectionLines } from './markdownSection.mjs';

export const REQUIRED_BRIEFING_HEADINGS = Object.freeze([
  '## The feature in 2 minutes',
  '## ★ Must-know',
  '## Align with developers',
  '## ⚠ Risks to watch',
  '## Objects to provide',
]);

const RISK_HEADING = '## ⚠ Risks to watch';

const section = (text, heading) => sectionLines(text, heading) ?? [];

function uniqueMatches(text, pattern) {
  return [...new Set([...text.matchAll(pattern)].map(([match]) => match))];
}

function knownQuestionNumbers(planText) {
  const open = section(planText, '## Open questions')
    .map(line => line.match(/^\s*(\d+)\.\s/)?.[1])
    .filter(Boolean);
  const answered = section(planText, '## Assumptions')
    .flatMap(line => [...line.matchAll(/\bQ(\d+)\b/g)].map(([, number]) => number));
  return new Set([...open, ...answered]);
}

function linkProblems(planText) {
  return /\]\(briefing\.md(?:#[^)]*)?\)/.test(planText) ? [] : ['test-plan.md does not link briefing.md'];
}

function headingProblems(briefingText) {
  const headings = new Set(briefingText.split('\n').map(line => line.trim()));
  return REQUIRED_BRIEFING_HEADINGS
    .filter(heading => !headings.has(heading))
    .map(heading => `briefing.md is missing heading "${heading}"`);
}

function caseProblems(briefingText, caseIds) {
  const known = new Set(caseIds);
  return uniqueMatches(briefingText, /\bTC-\d+\b/g)
    .filter(id => !known.has(id))
    .map(id => `briefing.md references ${id}, which is not a plan case`);
}

function questionProblems(planText, briefingText) {
  const known = knownQuestionNumbers(planText);
  return uniqueMatches(briefingText, /\bQ\d+\b/g)
    .filter(label => !known.has(label.slice(1)))
    .map(label => `briefing.md references ${label}, which is neither an open question nor an answered Qn in Assumptions`);
}

function riskProblems(briefingText) {
  return section(briefingText, RISK_HEADING)
    .filter(line => /^\s*[-*]\s/.test(line))
    .filter(line => !/\bTC-\d+\b/.test(line))
    .map(line => `risk "${line.trim()}" names no covering TC`);
}

export function briefingProblems({ planText, briefingText, caseIds }) {
  return [
    ...linkProblems(planText),
    ...headingProblems(briefingText),
    ...caseProblems(briefingText, caseIds),
    ...questionProblems(planText, briefingText),
    ...riskProblems(briefingText),
  ];
}
