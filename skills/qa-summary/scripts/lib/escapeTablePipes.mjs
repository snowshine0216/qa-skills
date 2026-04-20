/**
 * Pure function: escape unescaped | characters inside GFM table cells.
 *
 * Rules:
 *  - Only processes lines that are part of a GFM table (start with |)
 *  - Skips separator rows (|---| patterns)
 *  - Skips content inside fenced code blocks (``` or ~~~)
 *  - Preserves already-escaped \| sequences
 *  - Is idempotent (running twice yields the same result)
 */

const SEPARATOR_PATTERN = /^\|[\s\-|:]+\|?\s*$/;
const FENCE_PATTERN = /^(`{3,}|~{3,})/;

function isSeparatorRow(line) {
  return SEPARATOR_PATTERN.test(line);
}

function isTableRow(line) {
  return line.trimStart().startsWith('|');
}

function escapeCellPipes(line) {
  // Replace | that are:
  // - not at the start of the line (leading |)
  // - not at the end of the line (trailing | possibly with whitespace)
  // - not already escaped (\|)
  //
  // Strategy: split by the delimiter | (but not \|), then re-join with |
  // We escape by replacing unescaped | with a placeholder, then restoring \| intact.

  // Temporarily replace \| with a safe placeholder
  const ESCAPED_PIPE_PLACEHOLDER = '\x00EP\x00';
  const working = line.replace(/\\\|/g, ESCAPED_PIPE_PLACEHOLDER);

  // Split on remaining unescaped |
  const parts = working.split('|');

  // parts[0] is before the leading |, parts[last] is after trailing |
  // The leading and trailing | are the table delimiters — keep them as |
  // Any additional | characters in intermediate parts need escaping
  // but we only need to escape | within cell content, not the delimiters.

  // After splitting, parts look like: ['', ' cell1 ', ' cell2 | extra ', ' ']
  // We want the leading | (delimiter) and trailing | (delimiter) to stay as |,
  // and any extra | within a cell to become \|.
  // But since we split on |, any extra pipes created more parts.

  // Restore placeholders before joining
  const restored = parts.map((p) => p.replace(new RegExp(ESCAPED_PIPE_PLACEHOLDER, 'g'), '\\|'));

  // Re-join: first and last delimiters stay as |, interior delimiters become \|
  if (restored.length <= 2) {
    // Only leading + trailing | — nothing to escape
    return restored.join('|');
  }

  // The first element is before the leading | (empty string for |...) and
  // last is after the trailing |. Join interior splits with \| instead of |.
  const first = restored[0];
  const last = restored[restored.length - 1];
  const middle = restored.slice(1, -1).join('\\|');
  return `${first}|${middle}|${last}`;
}

export function escapeTablePipes(markdown) {
  const lines = markdown.split('\n');
  let inFence = false;
  const result = lines.map((line) => {
    const fenceMatch = FENCE_PATTERN.exec(line.trimStart());
    if (fenceMatch) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;
    if (!isTableRow(line)) return line;
    if (isSeparatorRow(line)) return line;
    return escapeCellPipes(line);
  });
  return result.join('\n');
}
