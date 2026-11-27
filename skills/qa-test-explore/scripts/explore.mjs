#!/usr/bin/env node
// qa-test-explore CLI (I/O edge). `plan` prints what an invocation would run; no login, no network.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainModule } from '../../../lib/isMainModule.mjs';
import { inputsFromFlags, inputsFromRunText } from './lib/inputs.mjs';
import { runPlan } from './lib/runPlan.mjs';

const USAGE = 'Usage: node skills/qa-test-explore/scripts/explore.mjs plan --from-run <runDir> | '
  + '--env <id|url> --report <id> [--report <id>] [--key K] [--project <id>] [--no-save] [--minutes N] [--runs N]';

const OPTIONS = {
  'from-run': { type: 'string' }, env: { type: 'string' }, report: { type: 'string', multiple: true },
  key: { type: 'string' }, project: { type: 'string' }, 'no-save': { type: 'boolean' },
  minutes: { type: 'string' }, runs: { type: 'string' },
};

function fail(lines) {
  process.stderr.write(`${lines.join('\n')}\n`);
  return 2;
}

function parse(argv) {
  try {
    return parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    return { error: error.message };
  }
}

function readInputs(values) {
  if (!values['from-run']) return inputsFromFlags({ env: values.env, reports: values.report, key: values.key, project: values.project });
  const file = join(values['from-run'], 'test-results.md');
  if (!existsSync(file)) return { problems: [`no test-results.md in ${values['from-run']}`] };
  return inputsFromRunText({ text: readFileSync(file, 'utf8'), runDir: values['from-run'] });
}

function planOptions(values) {
  return {
    save: !values['no-save'],
    ...(values.minutes === undefined ? {} : { minutes: Number(values.minutes) }),
    ...(values.runs === undefined ? {} : { runs: Number(values.runs) }),
  };
}

export function main(argv) {
  const { values, positionals, error } = parse(argv);
  if (error || positionals?.[0] !== 'plan' || (!values['from-run'] && !values.env)) return fail([...(error ? [error] : []), USAGE]);
  const inputs = readInputs(values);
  if (!inputs.source) return fail(inputs.problems);
  const plan = runPlan(inputs, planOptions(values));
  if (plan.problems.length) return fail(plan.problems);
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  return 0;
}

if (isMainModule(import.meta.url)) process.exitCode = main(process.argv.slice(2));
