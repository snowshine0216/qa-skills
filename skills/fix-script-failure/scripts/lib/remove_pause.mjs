#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const args = parseArgs(process.argv.slice(2));
const spec = mustGet(args, 'spec');

const content = readFileSync(spec, 'utf8');
const lines = content.split('\n');

const out = [];
let inBlock = false;
let beginCount = 0;
let endCount = 0;

for (const line of lines) {
  if (line.includes('[fsf-pause-begin]')) {
    if (inBlock) {
      console.error('remove_pause: unmatched [fsf-pause-begin] (nested begin)');
      process.exit(1);
    }
    inBlock = true;
    beginCount++;
    continue;
  }
  if (line.includes('[fsf-pause-end]')) {
    if (!inBlock) {
      console.error('remove_pause: unmatched [fsf-pause-end] (end without begin)');
      process.exit(1);
    }
    inBlock = false;
    endCount++;
    continue;
  }
  if (!inBlock) out.push(line);
}

if (inBlock) {
  console.error('remove_pause: unmatched [fsf-pause-begin] (no closing end)');
  process.exit(1);
}
if (beginCount !== endCount) {
  console.error(
    `remove_pause: unmatched begin/end counts (${beginCount} begins, ${endCount} ends)`,
  );
  process.exit(1);
}

writeFileSync(spec, out.join('\n'));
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
    console.error(`remove_pause: missing required --${key}`);
    process.exit(1);
  }
  return obj[key];
}
