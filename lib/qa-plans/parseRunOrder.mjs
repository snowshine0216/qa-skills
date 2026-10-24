import { section } from './markdown.mjs';
import { planError } from './errors.mjs';

export function parseRunOrder(text, filePath) {
  const runOrderText = section(text, 'Run order');
  if (runOrderText === undefined) return undefined;

  const groups = [];
  const seenIds = new Set();
  const allIds = new Set();

  // First pass: collect all group IDs
  const groupPattern = /^-\s+(G\d+):\s+(sequential|parallel|serial)(\s+\(after\s+(G\d+)\))?/gm;
  let groupMatch;
  while ((groupMatch = groupPattern.exec(runOrderText)) !== null) {
    allIds.add(groupMatch[1]);
  }

  // Reset for second pass
  groupPattern.lastIndex = 0;

  while ((groupMatch = groupPattern.exec(runOrderText)) !== null) {
    const id = groupMatch[1];
    const mode = groupMatch[2];
    const afterId = groupMatch[4];

    if (seenIds.has(id)) {
      throw planError(filePath, `duplicate Run order group ID: ${id}`);
    }
    seenIds.add(id);

    if (!['sequential', 'parallel', 'serial'].includes(mode)) {
      throw planError(filePath, `invalid Run order mode: ${mode}`);
    }

    if (afterId && !allIds.has(afterId)) {
      throw planError(filePath, `Run order group ${id} references unknown dependency: ${afterId}`);
    }

    if (afterId && !seenIds.has(afterId)) {
      throw planError(filePath, `Run order group ${id} has forward dependency: ${afterId}`);
    }

    // Extract fixture notes and cases from the group block
    const groupStart = groupMatch.index + groupMatch[0].length;
    const nextGroupStart = runOrderText.indexOf('\n- G', groupStart);
    const groupBlock = nextGroupStart === -1
      ? runOrderText.slice(groupStart)
      : runOrderText.slice(groupStart, nextGroupStart);

    // Parse fixture notes
    const fixtureMatch = /^\s*-\s*Fixtures:\s*(.+)$/m.exec(groupBlock);
    const fixtureNotes = fixtureMatch ? fixtureMatch[1].trim() : undefined;

    // Parse cases
    const casesMatch = /^\s*-\s*Cases:\s*(.+)$/m.exec(groupBlock);
    if (!casesMatch) {
      throw planError(filePath, `Run order group ${id} missing Cases line`);
    }
    const caseIds = casesMatch[1]
      .split(/,\s*/)
      .map(id => id.trim())
      .filter(Boolean);

    groups.push({
      id,
      mode,
      cases: caseIds,
      fixtureNotes,
      ...(afterId && { after: afterId }),
    });
  }

  if (groups.length === 0) {
    throw planError(filePath, 'Run order section present but contains no groups');
  }

  return { groups };
}
