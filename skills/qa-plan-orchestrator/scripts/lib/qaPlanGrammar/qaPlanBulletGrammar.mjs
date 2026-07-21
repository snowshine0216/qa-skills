// Plan-grammar contract: bullet/indentation hierarchy parsing shared by the
// qa-plan-orchestrator validators. Pure text transforms only. Extracted
// from qaPlanValidators.mjs (Batch 3B).

import { normalizeContent } from './qaPlanSectionGrammar.mjs';

export function bulletLines(content) {
  return normalizeContent(content)
    .split('\n')
    .filter((line) => /^\s*[-*] /.test(line));
}

export function bulletIndent(line) {
  return (line.match(/^\s*/) || [''])[0].length;
}

export function actionLines(content) {
  return normalizeContent(content)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /action:/i.test(line));
}

export function scenarioBlocks(content) {
  const lines = normalizeContent(content).split('\n');
  const blocks = [];
  let current = null;

  for (const line of lines) {
    if (/^\s*\* /.test(line)) {
      if (current) blocks.push(current);
      current = [line];
      continue;
    }
    if (current) {
      if (/^- [^\s]/.test(line)) {
        blocks.push(current);
        current = null;
      } else {
        current.push(line);
      }
    }
  }

  if (current) blocks.push(current);
  return blocks.map((block) => block.join('\n'));
}

export function topLevelBullets(content) {
  return bulletLines(content)
    .filter((line) => bulletIndent(line) === 0)
    .map((line) => line.replace(/^\s*[-*]\s+/, '').trim());
}

export function topLevelBulletEntries(content) {
  const lines = normalizeContent(content).split('\n');
  const entries = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!/^- [^\s]/.test(line)) continue;
    entries.push({
      label: line.replace(/^\s*[-*]\s+/, '').trim(),
      index,
    });
  }
  return { lines, entries };
}

export function hasAdjacentTopLayerExceptionComment(lines, bulletIndex) {
  let index = bulletIndex - 1;
  while (index >= 0 && String(lines[index] || '').trim() === '') {
    index -= 1;
  }
  if (index < 0) return false;
  return /^<!--\s*top_layer_exception(?::|\s|>).*/i.test(String(lines[index] || '').trim());
}

export function nestedBlocks(content) {
  const lines = normalizeContent(content).split('\n');
  const blocks = [];
  let currentTop = null;

  for (const line of lines) {
    if (!/^\s*[-*] /.test(line)) continue;
    const indent = bulletIndent(line);
    if (indent === 0) {
      currentTop = { title: line.replace(/^\s*[-*]\s+/, '').trim(), lines: [] };
      blocks.push(currentTop);
      continue;
    }
    if (currentTop) currentTop.lines.push(line);
  }

  return blocks;
}
