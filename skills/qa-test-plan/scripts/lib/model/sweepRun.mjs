// I/O for assumption-sweep.mjs: run TLC for one combination until every rule is checked (sweepLoop.mjs), one run
// at a time (a pilot run peaks at about 4.4 GB). Each run writes <sweepDir>/c<k>-r<j>.cfg and runs
// references/models/run-tlc.sh (SWEEP_TLC names another runner with the same arguments: <spec> <cfg> <out>) into
// <sweepDir>/c<k>-r<j>/, whose tlc.out tlcBreak.mjs reads.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tlcBreak } from '../formal/tlcBreak.mjs';
import { advance, startCombination } from './sweepLoop.mjs';
import { LayoutError } from './graphIo.mjs';

const RUN_TLC = fileURLToPath(new URL('../../../references/models/run-tlc.sh', import.meta.url));

// A TLC run that crashed or gave no verdict; the CLI exits 3 on it.
export class TlcError extends Error {}

function runnerCommand(env) {
  return env.SWEEP_TLC ? { command: env.SWEEP_TLC, prefix: [] } : { command: 'bash', prefix: [RUN_TLC] };
}

const readText = path => { try { return readFileSync(path, 'utf8'); } catch { return null; } };

function runOnce({ spec, cfgText, base, env }) {
  writeFileSync(`${base}.cfg`, cfgText);
  const { command, prefix } = runnerCommand(env);
  const result = spawnSync(command, [...prefix, spec, `${base}.cfg`, base], { encoding: 'utf8', env });
  if (result.error) throw new TlcError(`cannot run the TLC runner: ${result.error.message}`);
  if (result.status === 2) throw new LayoutError((result.stderr ?? '').trim() || 'the TLC runner refused its arguments');
  return tlcBreak(readText(join(base, 'tlc.out')));
}

const label = (k, j) => `c${String(k).padStart(2, '0')}-r${j}`;

// Runs TLC until the combination is done. A run drops one rule or the deadlock check, so it ends; the bound
// guards a runner that misbehaves.
function loop(state, context) {
  if (state.done) return state;
  const bound = context.bound;
  if (state.tlcRuns >= bound) throw new TlcError(`no verdict after ${bound} TLC runs`);
  const base = join(context.sweepDir, label(context.k, state.tlcRuns + 1));
  return loop(advance(state, runOnce({ spec: context.spec, cfgText: state.cfg, base, env: context.env })), context);
}

// The final sweepLoop state of combination k (1-based), with its wall time.
export function runCombination({ spec, cfg, assignment, sweepDir, k, env = process.env }) {
  const started = Date.now();
  const start = startCombination(cfg, assignment);
  const state = loop(start, { spec, sweepDir, k, env, bound: start.invariants.length + 2 });
  if (state.error) throw new TlcError(`TLC failed on combination ${k} (${join(sweepDir, label(k, state.tlcRuns))}): ${state.error}`);
  return { ...state, wallMs: Date.now() - started };
}
