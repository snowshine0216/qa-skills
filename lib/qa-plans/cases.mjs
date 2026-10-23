import { isCaseStart, maskMarkdown, preamble, sections } from './markdown.mjs';
import { parseDetails } from './details.mjs';
import { categorySource } from './links.mjs';
import { planError } from './errors.mjs';

function parseCase(block, filePath) {
  const pattern = /^(?:[-*+]\s+|##### )(TC-\d+) \[(P\d+)\] (.+) \((.+?) \/ (.+?); automate: (yes|no)(?:: (.+))?\)$/;
  const [first] = block.split('\n');
  const match = pattern.exec(first.trim());
  if (!match) throw planError(filePath, `malformed case: ${first}`);
  const [, id, priority, title, surface, mode, decision, reason] = match;
  return {
    id, priority, title, surface, mode,
    automate: { decision, reason: reason ?? null },
    rawBlock: block.trim(), filePath, ...parseDetails(block),
  };
}

function caseBlocks(text, filePath) {
  const lines = text.split('\n');
  const starts = maskMarkdown(text).split('\n').flatMap((line, index) => isCaseStart(line) ? [index] : []);
  return starts.map((start, index) => parseCase(lines.slice(start, starts[index + 1]).join('\n'), filePath));
}

function treeNode(name, text, filePath) {
  return {
    name, cases: caseBlocks(text, filePath),
    emptyReason: /^ {0,3}[-*+]\s+Not applicable:\s*(.+)$/m.exec(maskMarkdown(text))?.[1] ?? null,
  };
}

export function parseCategories(text, filePath, caseFiles = {}) {
  return sections(text, 3).map(category => categorySource(category, filePath, caseFiles)).map(category => ({
    ...treeNode(category.name, preamble(category.text, 4), category.filePath),
    subcategories: sections(category.text, 4).map(subcategory =>
      treeNode(subcategory.name, subcategory.text, category.filePath)),
  }));
}

export function flattenCases(categories) {
  return categories.flatMap(category => [
    ...category.cases, ...category.subcategories.flatMap(subcategory => subcategory.cases),
  ]);
}
