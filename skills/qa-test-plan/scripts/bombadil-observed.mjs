// A Bombadil run as an observed trace (formal-observed/v1) for check-trace.mjs.
// Usage: node skills/qa-test-plan/scripts/bombadil-observed.mjs <bombadil-trace.jsonl> <observe.json> <out.jsonl>
// <bombadil-trace.jsonl> is the output of `bombadil trace <run.bin> --json` (one state per line; take a range
// with --state A..B); <observe.json> is the feature's model/observe.json (unit map, startClosed). Offline: it reads
// files only. Prints one JSON line: { states, lines, withScreen, withGrid, withRo, output }. Exit 0 written,
// 2 usage or unreadable input. I/O only; the logic lives in lib/formal/bombadilObserved.mjs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bombadilObserved, observeConfigProblems } from './lib/formal/bombadilObserved.mjs';
import { serializeObserved } from './lib/formal/observedTrace.mjs';

const USAGE = 'Usage: node skills/qa-test-plan/scripts/bombadil-observed.mjs <bombadil-trace.jsonl> <observe.json> <out.jsonl>';

const readText = path => readFile(path, 'utf8').catch(() => { throw new Error(`cannot read ${path}`); });

function parseStates(text, path) {
  return text.split('\n').filter(line => line.trim() !== '').map((line, n) => {
    try { return JSON.parse(line); } catch { throw new Error(`${path} line ${n + 1}: not JSON`); }
  });
}

async function main(args) {
  if (args.length !== 3) throw new Error(USAGE);
  const [tracePath, configPath, output] = args;
  const observe = await readText(configPath).then(text => { try { return JSON.parse(text); } catch { return null; } });
  const problems = observeConfigProblems(observe);
  if (problems.length > 0) throw new Error(`${configPath}: ${problems.join('; ')}`);
  const states = parseStates(await readText(tracePath), tracePath);
  const lines = bombadilObserved(states, observe);
  await mkdir(dirname(resolve(output)), { recursive: true });
  await writeFile(output, serializeObserved(lines));
  const count = field => lines.filter(line => Object.hasOwn(line.obs, field)).length;
  const summary = { states: states.length, lines: lines.length, withScreen: count('screen'), withGrid: count('grid'), withRo: count('ro'), output };
  process.stdout.write(`${JSON.stringify(summary)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  });
}
