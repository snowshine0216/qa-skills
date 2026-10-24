import { posix } from 'node:path';
import { sections } from '../markdown.mjs';

export const ISSUE_PATH = /^findings\/issues\/I-[^/]+\.md$/;
export const BLOCKER_PATH = /^findings\/blockers\/B-[^/]+\.md$/;

function decoded(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function isOutside(path) {
  return path === '..' || path.startsWith('../') || path.startsWith('/');
}

// Run-relative paths of local markdown link targets; web links and anchors are ignored.
export function linkTargets(text) {
  return [...text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map(match => match[1])
    .filter(target => !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('#'))
    .map(target => posix.normalize(decoded(target.split('#')[0])));
}

export function readIndex(runSections) {
  const section = runSections['Read this first'];
  if (!section) return null;
  const parts = Object.fromEntries(sections(section.lines.join('\n'), 3).map(part => [part.name, part.text]));
  const links = name => (name in parts ? linkTargets(parts[name]) : null);
  return {
    beforeSummary: !runSections.Summary || section.firstLine < runSections.Summary.firstLine,
    issuesFound: links('Issues found'),
    blockedByCause: links('Blocked by cause'),
  };
}

export function runLinks(run, index) {
  const cells = [...run.results, ...run.findings, ...run.defectCandidates].map(row => row.finding);
  return [...new Set([...cells.flatMap(linkTargets), ...(index?.issuesFound ?? []), ...(index?.blockedByCause ?? [])])];
}
