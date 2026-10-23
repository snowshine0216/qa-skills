import { dirname, resolve } from 'node:path';
import { planError } from './errors.mjs';
import { categoryIndex, maskMarkdown, section, sections } from './markdown.mjs';

export function caseLinks(text, filePath) {
  const index = maskMarkdown(categoryIndex(text));
  if (/^ {0,3}(?:[-*+]\s+)?\[[^\]\n]+\]\[[^\]\n]*\]/m.test(index) || /^\[[^\]\n]+\]:\s*cases\//m.test(index)) {
    throw planError(filePath, 'unsupported reference-style case link; use [label](cases/<category>.md)');
  }
  return [...index.matchAll(/^ {0,3}(?:[-*+]\s+)?\[[^\]\n]+\]\(([^)\s]+)\)[ \t]*$/gm)]
    .map(match => match[1]).filter(target => target.startsWith('cases/') || target.includes('/cases/') || target.startsWith('../') || target.startsWith('/'))
    .map(target => {
      if (!/^cases\/[^/\\?#%]+\.md$/.test(target) || target.includes('..')) {
        throw planError(filePath, `case link must be a confined cases/<category>.md path: ${target}`);
      }
      return target;
    });
}

export function planCaseLinks(text, filePath) {
  return sections(section(text, 'Cases') ?? '', 3).flatMap(category => caseLinks(category.text, filePath));
}

export function categorySource(category, filePath, caseFiles) {
  const links = caseLinks(category.text, filePath);
  if (!links.length) return { ...category, filePath };
  if (links.length !== 1) throw planError(filePath, `category ${category.name} must link one case file`);
  const target = links[0];
  const sourcePath = resolve(dirname(filePath), target);
  const supplied = caseFiles[target];
  if (typeof supplied !== 'string') throw planError(sourcePath, 'missing linked case contents');
  const content = supplied.replace(/\r\n?/g, '\n');
  const heading = /^### (.+)$/m.exec(maskMarkdown(content));
  if (heading && heading[1].trim() !== category.name) {
    throw planError(sourcePath, `category heading must match ${category.name}`);
  }
  const text = heading ? content.replace(heading[0], '') : content;
  if (caseLinks(text, sourcePath).length) throw planError(sourcePath, 'nested case links are not supported');
  return { name: category.name, text, filePath: sourcePath };
}
