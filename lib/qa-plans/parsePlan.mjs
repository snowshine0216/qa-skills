import { parseCategories, flattenCases } from './cases.mjs';
import { maskMarkdown, preamble, section } from './markdown.mjs';
import { parseTestObjects } from './objects.mjs';
import { parseRunOrder } from './parseRunOrder.mjs';
import { planError } from './errors.mjs';

// superseded and abandoned close a plan; neither opens execution.
const STATUSES = ['skeleton', 'skeleton-approved', 'detailed', 'approved', 'superseded', 'abandoned'];

function parseStatus(text, filePath) {
  const statuses = [...text.matchAll(/^Status:[ \t]*(.*)$/gm)];
  if (statuses.length > 1) throw planError(filePath, 'expected exactly one Status line');
  const status = statuses[0]?.[1].trim();
  if (!status) throw planError(filePath, 'missing Status');
  if (!STATUSES.includes(status)) throw planError(filePath, `unknown status: ${status}`);
  return status;
}

function parseHeader(headerText, status, filePath) {
  const fields = headerText.split(/\n| · /).map(line =>
    /^(Owner|Release|Jira|Design|Component|Superseded by):\s*(.+)$/.exec(line)).filter(Boolean);
  const header = Object.fromEntries(fields.map(([, key, value]) => [key.toLowerCase(), value.trim()]));
  if (status === 'superseded' && !header['superseded by']) {
    throw planError(filePath, 'superseded plan needs a "Superseded by: <folder>" line');
  }
  return header;
}

export function parsePlan({ text, filePath, caseFiles = {} }) {
  const normalized = text.replace(/\r\n?/g, '\n');
  const headerText = maskMarkdown(preamble(normalized, 2));
  const status = parseStatus(headerText, filePath);
  const header = parseHeader(headerText, status, filePath);
  const caseText = section(normalized, 'Cases');
  if (caseText === undefined) throw planError(filePath, 'missing Cases heading');
  const categories = parseCategories(caseText, filePath, caseFiles);
  const cases = flattenCases(categories);
  const duplicate = cases.find((item, index) => cases.slice(0, index).some(previous => previous.id === item.id));
  if (duplicate) throw planError(duplicate.filePath, `duplicate case ID: ${duplicate.id}`);
  return {
    filePath,
    status,
    header,
    categories, cases,
    testObjects: parseTestObjects(section(normalized, 'Test objects'), filePath, ['detailed', 'approved'].includes(status)),
    runOrder: parseRunOrder(normalized, filePath),
  };
}
