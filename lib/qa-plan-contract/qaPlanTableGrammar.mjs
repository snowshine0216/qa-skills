// Plan-grammar contract: markdown table/row extraction shared by the
// qa-plan-orchestrator validators. Pure text transforms only. Extracted
// from qaPlanValidators.mjs (Batch 3B).

import { getSection } from './qaPlanSectionGrammar.mjs';

export function extractScenarioRows(section) {
  return extractTableRows(section, 5);
}

export function extractTableRows(section, minCells = 1) {
  const lines = section.split('\n').map((line) => line.trim());
  // Build a skip-set: separator rows and their immediately preceding header rows
  const skipIndices = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (/^\|[\s\-:|]+\|$/.test(lines[i])) {
      skipIndices.add(i); // separator row
      if (i > 0) skipIndices.add(i - 1); // header row above separator
    }
  }
  return lines
    .filter((line, i) => {
      if (skipIndices.has(i)) return false;
      return line.startsWith('- ') || line.startsWith('|');
    })
    .map((line) => {
      if (line.startsWith('- ')) {
        return splitTableCells(line.slice(2));
      }
      // Standard markdown: strip leading/trailing pipes then split. The
      // trailing strip must not eat an ESCAPED pipe that ends the line.
      return splitTableCells(line.replace(/^\|/, '').replace(/(?<!\\)\|$/, ''));
    })
    .filter((cells) => cells.length >= minCells);
}

// Split a table row on unescaped `|` only, then unescape `\|` back to a literal
// pipe. Without this, no cell could ever contain a pipe — which made phase 5a
// UNPASSABLE for BCIN-8194: listContextAuditRequirements captures `##` headings
// verbatim, and one Jira child-issue summary legitimately contains a pipe
// ("## Child Issue: BCDS-3814 — Server | Add the flag to disable email
// notifications"), so the required audit row could not be expressed at all.
// `\|` is the standard Markdown escape; honouring it costs nothing for the rows
// that don't use it (a row with no backslash-pipe splits exactly as before).
export function splitTableCells(row) {
  return row.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
}

export function parseScenarioIdCell(cell) {
  return String(cell || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}


export function extractRowsForSection(content, heading, minCells) {
  return extractTableRows(getSection(content, heading), minCells);
}
