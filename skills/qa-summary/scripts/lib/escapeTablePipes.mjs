/**
 * Pure function: escape unescaped | characters inside GFM table cells.
 *
 * Rules:
 *  - Only processes data rows (rows after the separator) in GFM tables
 *  - Skips separator rows (|---| patterns) and header rows (before separator)
 *  - Skips content inside fenced code blocks (``` or ~~~)
 *  - Preserves already-escaped \| sequences
 *  - Is idempotent (running twice yields the same result)
 *  - Only escapes pipes beyond the expected column count; column delimiters are preserved
 */

const SEPARATOR_PATTERN = /^\|[\s\-|:]+\|?\s*$/;
const FENCE_PATTERN = /^(`{3,}|~{3,})/;

function isSeparatorRow(line) {
  return SEPARATOR_PATTERN.test(line);
}

function isTableRow(line) {
  return line.trimStart().startsWith('|');
}

/** Count columns by stripping the outer | delimiters and splitting on | */
export function getColumnCount(separatorLine) {
  const inner = separatorLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  return inner.split('|').length;
}

/**
 * Escape extra `|` characters in a table data row.
 * Pipes acting as column delimiters (up to columnCount) are preserved.
 * Any additional interior pipes are escaped as `\|`.
 */
function escapeCellPipes(line, columnCount) {
  const PLACEHOLDER = '\x00EP\x00';
  const working = line.replace(/\\\|/g, PLACEHOLDER);

  const parts = working.split('|');
  const restored = parts.map((p) => p.replace(new RegExp(PLACEHOLDER, 'g'), '\\|'));

  const first = restored[0];
  const last = restored[restored.length - 1];
  const interior = restored.slice(1, -1);

  // Exactly the right number of cells — nothing to escape
  if (interior.length <= columnCount) {
    return line;
  }

  // Keep first columnCount cells as column-delimited; fold overflow into the last cell
  const cells = interior.slice(0, columnCount);
  const overflow = interior.slice(columnCount);
  cells[cells.length - 1] += overflow.map((p) => `\\|${p}`).join('');
  return `${first}|${cells.join('|')}|${last}`;
}

export function escapeTablePipes(markdown) {
  const lines = markdown.split('\n');
  let inFence = false;
  // columnCount > 0 means we've seen a separator row and are inside a table's data section
  let columnCount = 0;

  const result = lines.map((line) => {
    const fenceMatch = FENCE_PATTERN.exec(line.trimStart());
    if (fenceMatch) {
      inFence = !inFence;
      columnCount = 0;
      return line;
    }
    if (inFence) return line;
    if (!isTableRow(line)) {
      columnCount = 0;
      return line;
    }
    if (isSeparatorRow(line)) {
      columnCount = getColumnCount(line);
      return line;
    }
    // Header row (columnCount still 0, before separator) — leave unchanged
    // Data row (columnCount set by separator) — escape extra pipes
    return columnCount > 0 ? escapeCellPipes(line, columnCount) : line;
  });
  return result.join('\n');
}
