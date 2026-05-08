#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const args = parseArgs(process.argv.slice(2));
const spec = mustGet(args, 'spec');
const locatorSnippet = mustGet(args, 'locator-snippet');

const content = readFileSync(spec, 'utf8');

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

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

function mustGet(obj, key) {
  if (!obj[key]) {
    console.error(`inject_pause: missing required --${key}`);
    process.exit(1);
  }
  return obj[key];
}
