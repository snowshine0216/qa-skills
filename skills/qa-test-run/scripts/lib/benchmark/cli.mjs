import { resolve } from 'node:path';
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs';
import { generateBenchmark } from './generate.mjs';
import { jiraAdapter } from './jira.mjs';

export const usage = 'Usage: node skills/qa-test-run/scripts/benchmark.mjs [--root <qa-plans>] [--offline] [--now <ISO timestamp>]\nDefault root: QA_PLANS_ROOT from environment or shared .env configuration.';
function options(args) {
  const result = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--offline') { result.offline = true; continue; }
    if (['--root', '--now'].includes(arg) && args[index + 1] && !args[index + 1].startsWith('--')) {
      result[arg.slice(2)] = args[++index];
      continue;
    }
    throw new Error(`Unknown option or missing value: ${arg}`);
  }
  return result;
}
export async function benchmarkCli(args, { env = process.env, stdout = console.log, stderr = console.error } = {}) {
  let parsed;
  try { parsed = options(args); }
  catch (error) { stderr(`${error.message}\n${usage}`); return 1; }
  if (parsed.help) { stdout(usage); return 0; }
  try {
    const root = parsed.root || env.QA_PLANS_ROOT || mergeConfig(env, loadDotenv()).QA_PLANS_ROOT;
    if (!root) throw new Error('Missing qa-plans root: pass --root or configure QA_PLANS_ROOT');
    const instant = parsed.now ? new Date(parsed.now) : new Date();
    if (!Number.isFinite(instant.getTime())) throw new Error('Invalid --now timestamp');
    const jira = parsed.offline ? async () => ({ note: 'Skipped: Jira unavailable (offline requested).' }) : jiraAdapter();
    stdout(await generateBenchmark({ root: resolve(root), now: () => instant, jira }));
    return 0;
  } catch (error) { stderr(error.message); return 3; }
}
