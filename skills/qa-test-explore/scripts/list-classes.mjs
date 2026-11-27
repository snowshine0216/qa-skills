#!/usr/bin/env node
// List the violation classes of Bombadil traces, marked known or unknown (I/O edge; logic in lib/).
// Usage: node skills/qa-test-explore/scripts/list-classes.mjs [--known <file>]... <trace.json>...
// Without --known it uses the report editor's product-wide list (profiles/report-editor/known/any.json).
import { createReadStream, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { classesOf } from './lib/classes.mjs';
import { matchKnown, validateSignatures } from './lib/known.mjs';

const DEFAULT_KNOWN = fileURLToPath(new URL('../profiles/report-editor/known/any.json', import.meta.url));
const USAGE = 'usage: list-classes.mjs [--known <file>]... <trace.json>...';

const parseArgs = argv => argv.reduce((acc, arg, i, all) => {
  if (all[i - 1] === '--known') return acc;
  if (arg === '--known') return { ...acc, known: [...acc.known, all[i + 1]] };
  return { ...acc, traces: [...acc.traces, arg] };
}, { known: [], traces: [] });

// Only what classesOf reads, so a 200 MB trace does not stay in memory.
const slim = state => ({ index: state.index, metadata: { timestamp: state.metadata?.timestamp, violations: state.metadata?.violations ?? [] } });

async function readStates(file) {
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  const states = [];
  for await (const line of lines) if (line.trim()) states.push(slim(JSON.parse(line)));
  return states;
}

const formatClass = c => [c.property, `first ${c.first}`, `x${c.occurrences}`, c.known?.id ?? 'unknown', JSON.stringify(c.item)].join('\t');

async function main(argv) {
  const { known, traces } = parseArgs(argv);
  if (!traces.length || known.some(k => !k)) return { code: 2, err: USAGE };
  const signatures = (known.length ? known : [DEFAULT_KNOWN]).flatMap(file => JSON.parse(readFileSync(file, 'utf8')));
  const problems = validateSignatures(signatures);
  if (problems.length) return { code: 2, err: problems.join('\n') };
  for (const trace of traces) {
    const classes = matchKnown(classesOf(await readStates(trace)), signatures);
    process.stdout.write(`== ${trace} (${classes.length} classes)\n${classes.map(formatClass).join('\n')}\n`);
  }
  return { code: 0 };
}

const { code, err } = await main(process.argv.slice(2));
if (err) process.stderr.write(`${err}\n`);
process.exitCode = code;
