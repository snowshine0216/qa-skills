import { maskMarkdown } from '../markdown.mjs';
import { planError } from '../errors.mjs';

export function runSections(text, filePath) {
  const visible = maskMarkdown(text).split('\n');
  const headings = visible.flatMap((line, index) => /^## (.+)$/.test(line)
    ? [{ name: line.slice(3).trim(), index }] : []);
  const duplicate = headings.find((heading, index) => headings.slice(0, index).some(previous => previous.name === heading.name));
  if (duplicate) throw planError(filePath, `duplicate ${duplicate.name} section`);
  const sections = Object.fromEntries(headings.map((heading, index) => [heading.name, {
    lines: text.split('\n').slice(heading.index + 1, headings[index + 1]?.index),
    firstLine: heading.index + 2,
  }]));
  return { header: visible.slice(0, headings[0]?.index).join('\n'), sections };
}

export function requiredSection(sections, name, filePath) {
  const section = sections[name];
  if (!section) throw planError(filePath, `missing ${name} section`);
  return section;
}
