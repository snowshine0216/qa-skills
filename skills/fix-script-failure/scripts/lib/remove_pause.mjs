#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs, makeMustGet } from './parse-args.mjs';

const mustGet = makeMustGet('remove_pause');
const args = parseArgs(process.argv.slice(2));
const spec = mustGet(args, 'spec');

let content;
try {
  content = readFileSync(spec, 'utf8');
} catch (err) {
  const msg = err.code === 'ENOENT' ? `file not found: ${spec}` : err.message;
  console.error(`remove_pause: ${msg}`);
  process.exit(1);
}
const lines = content.split('\n');

const out = [];
let inBlock = false;

for (const line of lines) {
  if (line.includes('[fsf-pause-begin]')) {
    if (inBlock) {
      console.error('remove_pause: unmatched [fsf-pause-begin] (nested begin)');
      process.exit(1);
    }
    inBlock = true;
    continue;
  }
  if (line.includes('[fsf-pause-end]')) {
    if (!inBlock) {
      console.error('remove_pause: unmatched [fsf-pause-end] (end without begin)');
      process.exit(1);
    }
    inBlock = false;
    continue;
  }
  if (!inBlock) out.push(line);
}

if (inBlock) {
  console.error('remove_pause: unmatched [fsf-pause-begin] (no closing end)');
  process.exit(1);
}

writeFileSync(spec, out.join('\n'));
process.exit(0);
