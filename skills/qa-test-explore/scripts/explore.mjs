#!/usr/bin/env node
// qa-test-explore CLI (I/O edge). `plan` prints the run plan (no login, no network); `run` runs it (run/cli.mjs;
// --dry-run prints what it would run without logging in); the loop commands (loops/cli.mjs); `metrics` writes the
// run's explore_run task-metrics record (metrics/cli.mjs).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainModule } from '../../../lib/isMainModule.mjs';
import { inputsFromFlags, inputsFromRunText } from './lib/inputs.mjs';
import { runPlan } from './lib/runPlan.mjs';

const USAGE = 'Usage: node skills/qa-test-explore/scripts/explore.mjs plan|run --from-run <runDir> | '
  + '--env <id|url> --report <id> [--report <id>] [--key K] [--project <id>] [--no-save] [--minutes N] [--runs N] [--port N] [--run-id ID] [--dry-run]'
  + ' | metrics <exploreDir> [--dry-run]';

const OPTIONS = {
  'from-run': { type: 'string' }, env: { type: 'string' }, report: { type: 'string', multiple: true },
  key: { type: 'string' }, project: { type: 'string' }, 'no-save': { type: 'boolean' },
  minutes: { type: 'string' }, runs: { type: 'string' }, port: { type: 'string' }, 'run-id': { type: 'string' }, 'dry-run': { type: 'boolean' },
};
const COMMANDS = ['plan', 'run'];
const LOOP_COMMANDS = ['triage', 'improve', 'improve-resume', 'canary-check'];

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

export async function main(argv) {
  if (LOOP_COMMANDS.includes(argv[0])) return (await import('./loops/cli.mjs')).loopCommand(argv);
  if (argv[0] === 'metrics') return (await import('./metrics/cli.mjs')).metricsCommand(argv);
  const { values, positionals, error } = parse(argv);
  if (error || !COMMANDS.includes(positionals?.[0]) || (!values['from-run'] && !values.env)) return fail([...(error ? [error] : []), USAGE]);
  const inputs = readInputs(values);
  if (!inputs.source) return fail(inputs.problems);
  const plan = runPlan(inputs, planOptions(values));
  if (plan.problems.length) return fail(plan.problems);
  if (positionals[0] === 'run') {
    const { runCommand } = await import('./run/cli.mjs');
    return runCommand({ plan, inputs, dryRun: values['dry-run'] === true, runId: values['run-id'], ...(values.port ? { port: Number(values.port) } : {}) });
  }
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  return 0;
}

if (isMainModule(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
