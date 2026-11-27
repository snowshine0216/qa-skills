// Round 3: the live side of `replay-window.mjs --reduce`. The pure flow (skills/qa-test-plan/scripts/lib/formal/
// reduceFlow.mjs: pre-pass, base, ddmin, gate, control) gets two effects from here: one fresh replay session per
// candidate, and the 2-of-N gate (fresh sessions until `runs` are valid). Every session goes to
// <out>/reduce-sessions.jsonl as it ends; <out>/reduce.json is written after the reduction and again after the gate.
// Screenshots: cand-<n>-<attempt>.png, gate-session-<k>.png, control-session-<k>.png.
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gateReduction, reduceWindow } from '../../../../skills/qa-test-plan/scripts/lib/formal/reduceFlow.mjs';
import { needAnotherSession, replayVerdict } from '../../../../skills/qa-test-plan/scripts/lib/formal/replayVerdict.mjs';

const compact = s => ({ at: s.at, valid: s.valid, invalidReason: s.invalidReason, reproduced: s.reproduced, note: s.note, steps: s.steps });
const outcome = s => (s.valid ? (s.reproduced ? 'reproduced' : 'not reproduced') : `invalid (${s.invalidReason})`);
const say = line => process.stdout.write(`[reduce] ${line}\n`);
// Round 5: every session leaves about 2 lane connections the logout does not free (62 after 33 sessions); the
// host then failed every editor load. The runner's optional sweep (close the lane's connections) runs after an
// invalid session and after every SWEEP_EVERY sessions, always between sessions (one live session at a time).
const SWEEP_EVERY = 10;

function effects({ plan, opts, runner }) {
  const log = join(opts.out, 'reduce-sessions.jsonl');
  let count = 0;
  const sweep = async why => { if (runner.sweep) say(`sweep (${why}): ${await runner.sweep(why)}`); };
  const session = async (steps, shot, tag) => {
    const s = await runner.run({ ...plan, steps }, shot);
    count += 1;
    if (!s.valid) await sweep('after an invalid session');
    else if (count % SWEEP_EVERY === 0) await sweep(`every ${SWEEP_EVERY} sessions`);
    appendFileSync(log, `${JSON.stringify({ ...tag, stateIndexes: steps.map(x => x.index), ...s })}\n`);
    say(`${Object.values(tag).join(' ')} (${steps.length} steps): ${outcome(s)}: ${s.note}`);
    return compact(s);
  };
  const test = (steps, { phase, n, attempt }) => session(steps, `cand-${n}-${attempt}.png`, { phase, n, attempt });
  const gate = async (steps, phase) => {
    const sessions = [];
    while (needAnotherSession(sessions, opts.runs)) {
      const k = sessions.length + 1;
      sessions.push({ n: k, ...(await session(steps, `${phase}-session-${k}.png`, { phase, session: k })) });
    }
    return { verdict: replayVerdict(sessions, opts.runs), stateIndexes: steps.map(x => x.index), sessions };
  };
  return { test, gate };
}

export async function reduceLive({ trace, plan, opts, runner }) {
  const startedAt = new Date();
  const handWindow = Number.isInteger(opts.onset);
  const { test, gate } = effects({ plan, opts, runner });
  const head = {
    schema: 'formal-reduce/v1', trace, property: plan.property, onset: plan.onset, anchor: plan.anchor, window: { mode: plan.windowMode, from: plan.from, to: plan.to, size: plan.window, load: plan.load, carriedSeam: plan.carriedSeam },
    handWindow, start: runner.start, allowUrl: runner.allowUrl, paceMs: opts.paceMs, runs: opts.runs, oracle: plan.oracle, startedAt: startedAt.toISOString(),
  };
  const write = record => writeFileSync(join(opts.out, 'reduce.json'), `${JSON.stringify({ ...head, ...record, wallSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000) }, null, 2)}\n`);
  const reduction = await reduceWindow({ plan, budget: opts.reduceBudget, test });
  write({ reduction, gate: 'pending' });
  say(`reduction ${reduction.status}: ${plan.steps.length} -> ${reduction.final.positions.length} steps (states ${reduction.final.stateIndexes.join(', ')}); 1-minimal ${reduction.ddmin?.oneMinimal ?? '-'}`);
  const gated = await gateReduction({ plan, reduction, gate, handWindow });
  write({ reduction, ...gated });
  say(`${gated.label}; control ${gated.control.verdict ?? gated.control.skipped}`);
}
