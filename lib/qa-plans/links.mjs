import { dirname, resolve } from 'node:path';
import { planError } from './errors.mjs';
import { maskMarkdown, section } from './markdown.mjs';

export function caseLinks(text, filePath) {
  return [...maskMarkdown(text).matchAll(/\[[^\]\n]+\]\(([^)\s]+)\)/g)]
    .map(match => match[1]).filter(target => target.endsWith('.md') || target.startsWith('cases/'))
    .map(target => {
      if (!/^cases\/[^/\\?#%]+\.md$/.test(target) || target.includes('..')) {
        throw planError(filePath, `case link must be a confined cases/<category>.md path: ${target}`);
      }
      return target;
    });
}

export function planCaseLinks(text, filePath) {
  return caseLinks(section(text, 'Cases') ?? '', filePath);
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
  if (caseLinks(content, sourcePath).length) throw planError(sourcePath, 'nested case links are not supported');
  const heading = /^### (.+)$/m.exec(content);
  if (heading && heading[1].trim() !== category.name) {
    throw planError(sourcePath, `category heading must match ${category.name}`);
  }
  const text = heading ? content.replace(heading[0], '') : content;
  return { name: category.name, text, filePath: sourcePath };
}
