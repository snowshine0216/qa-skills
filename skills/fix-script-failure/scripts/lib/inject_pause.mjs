#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs, makeMustGet } from './parse-args.mjs';

const mustGet = makeMustGet('inject_pause');
const args = parseArgs(process.argv.slice(2));
const spec = mustGet(args, 'spec');
const locatorSnippet = mustGet(args, 'locator-snippet');

let content;
try {
  content = readFileSync(spec, 'utf8');
} catch (err) {
  const msg = err.code === 'ENOENT' ? `file not found: ${spec}` : err.message;
  console.error(`inject_pause: ${msg}`);
  process.exit(1);
}

if (content.includes('[fsf-pause-begin]')) {
  // Idempotent — already has a pause.
  process.exit(0);
}

const lines = content.split('\n');
const matchIndices = [];
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes(locatorSnippet)) matchIndices.push(i);
}

if (matchIndices.length === 0) {
  console.error(`inject_pause: no match for locator snippet: ${locatorSnippet}`);
  process.exit(1);
}
if (matchIndices.length > 1) {
  console.error(
    `inject_pause: multiple matches (${matchIndices.length}) for locator snippet: ${locatorSnippet}`,
  );
  process.exit(1);
}

const targetIdx = matchIndices[0];
const targetLine = lines[targetIdx];
const indent = targetLine.match(/^\s*/)[0];

const pauseBlock = [
  `${indent}// [fsf-pause-begin]`,
  `${indent}console.log('[fsf-pause] reached');`,
  `${indent}await new Promise((r) => setTimeout(r, 3600000));`,
  `${indent}// [fsf-pause-end]`,
];

const newLines = [...lines.slice(0, targetIdx), ...pauseBlock, ...lines.slice(targetIdx)];
writeFileSync(spec, newLines.join('\n'));
process.exit(0);
