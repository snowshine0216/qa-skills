// Plan-grammar contract: markdown heading/section extraction shared by the
// qa-plan-orchestrator validators. Pure text transforms only — no I/O, no
// project-specific vocabulary. Extracted from qaPlanValidators.mjs (Batch 3B).

import { escapeRegex } from './mergeXfInjections.mjs';

export function normalizeContent(content) {
  return String(content || '').replace(/\r\n/g, '\n');
}

export function stripHtmlComments(content) {
  return normalizeContent(content).replace(/<!--[\s\S]*?-->/g, '');
}

export function getSection(content, heading) {
  const text = normalizeContent(content);
  const start = text.indexOf(`${heading}\n`);
  if (start === -1) return '';
  const bodyStart = start + heading.length + 1;
  const rest = text.slice(bodyStart);
  const nextHeadingOffset = rest.search(/\n##\s+/);
  if (nextHeadingOffset === -1) return rest.trim();
  return rest.slice(0, nextHeadingOffset).trim();
}

export function getTopLevelBulletSection(content, heading) {
  const text = normalizeContent(content);
  const lines = text.split('\n');
  const startIndex = lines.findIndex((line) => line.trim() === heading);
  if (startIndex === -1) return '';

  const sectionLines = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^- [^\s]/.test(line)) break;
    sectionLines.push(line);
  }
  return sectionLines.join('\n').trim();
}

export function hasNonEmptyBullet(section) {
  return section
    .split('\n')
    .map((line) => line.trim())
    .some((line) => line.startsWith('- ') || line.startsWith('* '));
}

export function listMissingHeadings(content, headings) {
  return headings.filter((heading) => !normalizeContent(content).includes(`${heading}\n`));
}

/**
 * Remove a markdown heading section (from `## Heading` to the next same-or-higher
 * level heading or end-of-string) from `content`. Returns the stripped string.
 */
export function stripSection(content, heading) {
  const normalized = normalizeContent(content)
  const level = (heading.match(/^#+/) || [''])[0].length
  const headingPattern = new RegExp(`^${escapeRegex(heading)}\\s*$`, 'm')
  const start = normalized.search(headingPattern)
  if (start === -1) return normalized
  const afterStart = normalized.slice(start + heading.length)
  const nextHeadingPattern = new RegExp(`^#{1,${level}}\\s+`, 'm')
  const nextMatch = afterStart.search(nextHeadingPattern)
  if (nextMatch === -1) return normalized.slice(0, start).trimEnd()
  return normalized.slice(0, start).trimEnd() + '\n' + normalized.slice(start + heading.length + nextMatch)
}

/**
 * Defensively strip any `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check`
 * sections from a phase-4a draft. The agent's own pre-flight checklist sometimes leaks
 * into the output draft; downstream validators then parse each bullet inside the leaked
 * section as an orphan subcategory and fail with "block is missing a scenario layer".
 *
 * Pure — returns a new string. Idempotent.
 *
 * @param {string} content - Draft markdown content.
 * @returns {string} - Content with any self-check sections removed.
 */
export function stripSelfCheckSection(content) {
  const headings = ['## Final Self-Check', '## Self-Check', '## Pre-Flight Check']
  return headings.reduce((acc, heading) => stripSection(acc, heading), String(content || ''))
}
