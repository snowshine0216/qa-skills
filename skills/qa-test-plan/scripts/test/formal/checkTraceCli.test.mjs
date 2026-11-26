// Subprocess tests of check-trace.mjs and trace-from-counterexample.mjs, with a stub java behind run-trace.sh
// (no TLC): usage and layout exits, the accepted / rejected verdicts, bisection, and the witness trace written.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const skillRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const checkEntry = join(skillRoot, 'scripts/check-trace.mjs');
const witnessEntry = join(skillRoot, 'scripts/trace-from-counterexample.mjs');
const witnessOut = readFileSync(new URL('fixtures/trace/witness-reach.tlc.out', import.meta.url), 'utf8');

// Accepts a trace module with at most STUB_ACCEPT_UPTO observations; prints STUB_TEXT when it is set.
const STUB = `#!/usr/bin/env bash
[ -n "\${STUB_ARGS:-}" ] && printf '%s\\n' "$@" > "$STUB_ARGS"
if [ -n "\${STUB_TEXT_FILE:-}" ]; then cat "$STUB_TEXT_FILE"; exit "\${STUB_EXIT:-12}"; fi
n=$(grep -c '^  \\[' ./*Trace.tla)
if [ "$n" -le "\${STUB_ACCEPT_UPTO:-99}" ]; then echo "Error: Invariant TraceNotDone is violated."; exit 12; fi
echo "Model checking completed. No error has been found."
echo "The depth of the complete state graph search is \${STUB_ACCEPT_UPTO}."
exit 0
`;

describe('check-trace.mjs and trace-from-counterexample.mjs', () => {
  let tmp;
  beforeEach(() => { tmp = realpathSync(mkdtempSync(join(tmpdir(), 'check-trace-'))); });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  function layout({ obs = true, next = 'BaseNext \\/ YouDoX' } = {}) {
    const feature = join(tmp, 'DEMO-1');
    mkdirSync(join(feature, 'model'), { recursive: true });
    writeFileSync(join(feature, 'model/Feat.tla'), `---- MODULE Feat ----\nEXTENDS ReportWorkingInstance\nNext == ${next}\n====\n`);
    writeFileSync(join(feature, 'model/Feat.cfg'), 'SPECIFICATION Spec\nCONSTANT MaxVer = 3\n');
    if (obs) writeFileSync(join(feature, 'model/FeatObs.tla'), '---- MODULE FeatObs ----\nEXTENDS Feat\n====\n');
    const stub = join(tmp, 'java-stub');
    writeFileSync(stub, STUB);
    chmodSync(stub, 0o755);
    return { feature, stub };
  }

  const observed = count => {
    const path = join(tmp, 'observed.jsonl');
    const lines = Array.from({ length: count }, (_, i) => JSON.stringify({ i, t: null, action: null, obs: { screen: 'author' } }));
    writeFileSync(path, `${lines.join('\n')}\n`);
    return path;
  };

  const run = (entry, args, env = {}) => spawnSync(process.execPath, [entry, ...args], {
    encoding: 'utf8', timeout: 60000,
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: join(tmp, 'main'), TLA2TOOLS: join(tmp, 'x.jar'), ...env },
  });

  it('prints the usage and exits 2 without arguments', () => {
    const result = run(checkEntry, []);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/^Usage: node skills\/qa-test-plan\/scripts\/check-trace\.mjs/);
  }, 65000);

  it('exits 2 when the feature folder has no observation module', () => {
    const { feature, stub } = layout({ obs: false });
    const result = run(checkEntry, [feature, observed(2)], { JAVA: stub });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('FeatObs.tla');
  }, 65000);

  it('exits 2 on an observed trace that breaks formal-observed/v1', () => {
    const { feature, stub } = layout();
    const bad = join(tmp, 'bad.jsonl');
    writeFileSync(bad, '{"i":3,"obs":{}}\n');
    const result = run(checkEntry, [feature, bad], { JAVA: stub });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('line 1: i must be 0');
  }, 65000);

  it('accepts: exit 0, the summary, and trace-check.json beside the run', () => {
    const { feature, stub } = layout();
    const result = run(checkEntry, [feature, observed(3)], { JAVA: stub });
    expect(result.status).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(summary).toMatchObject({ accepted: true, steps: 3, acceptedPrefix: 3, runs: 1 });
    expect(summary.wallMs).toEqual(expect.any(Number));
    expect(summary.out).toMatch(/\/output\/qa-test-plan\/models\/Feat\/\d{8}T\d{6}Z-trace$/);
    expect(JSON.parse(readFileSync(join(summary.out, 'trace-check.json'), 'utf8'))).toMatchObject({ accepted: true, steps: 3 });
    expect(existsSync(join(summary.out, 'src/FeatTrace.tla'))).toBe(true);
  }, 65000);

  it('runs TLC with every worker for a trace check, and with one for a witness (the shortest break path)', () => {
    const { feature, stub } = layout();
    const args = join(tmp, 'args.txt');
    const env = { JAVA: stub, STUB_ARGS: args, TLC_WORKERS: '' };
    run(checkEntry, [feature, observed(2)], env);
    expect(readFileSync(args, 'utf8')).toContain('-workers\nauto\n');
    const text = join(tmp, 'witness.txt');
    writeFileSync(text, witnessOut);
    run(witnessEntry, [feature, 'REACH_RFR_AFTER_EXECUTED_UNSAVED_TEMPLATE', join(tmp, 'w.jsonl')], { ...env, STUB_TEXT_FILE: text });
    expect(readFileSync(args, 'utf8')).toContain('-workers\n1\n');
  }, 125000);

  it('rejects: exit 1 and the longest accepted prefix found by bisection', () => {
    const { feature, stub } = layout();
    const result = run(checkEntry, [feature, observed(8)], { JAVA: stub, STUB_ACCEPT_UPTO: '5' });
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ accepted: false, steps: 8, acceptedPrefix: 5, tlcDepth: 5, runs: 4 });
  }, 65000);

  it('exits 2 when TLC gives no verdict', () => {
    const { feature, stub } = layout();
    const text = join(tmp, 'err.txt');
    writeFileSync(text, 'Error: Unknown operator: `Matches`.\n');
    const result = run(checkEntry, [feature, observed(2)], { JAVA: stub, STUB_TEXT_FILE: text, STUB_EXIT: '75' });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Unknown operator');
  }, 65000);

  it('writes the observations of a witness counterexample as an observed trace', () => {
    const { feature, stub } = layout();
    const text = join(tmp, 'witness.txt');
    writeFileSync(text, witnessOut);
    const output = join(tmp, 'traces/witness.jsonl');
    const rule = 'REACH_RFR_AFTER_EXECUTED_UNSAVED_TEMPLATE';
    const result = run(witnessEntry, [feature, rule, output], { JAVA: stub, STUB_TEXT_FILE: text });
    expect(result.status).toBe(0);
    const lines = readFileSync(output, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    expect(lines.map(line => line.action)).toEqual([
      null, 'YouOpenReport', 'YouClickEdit', 'YouAddToTheTemplate', 'YouChooseRemoveFromReportInTheMenu',
    ]);
    expect(lines[0]).toEqual({ i: 0, t: null, action: null, obs: { screen: 'closed', retrieval: 'paused', grid: ['A', 'M'], ro: ['A', 'M'], undo: false } });
    expect(JSON.parse(result.stdout)).toMatchObject({ rule, steps: 5, output });
  }, 65000);

  it('exits 1 when the rule holds, so there is no counterexample', () => {
    const { feature, stub } = layout();
    const text = join(tmp, 'holds.txt');
    writeFileSync(text, 'Model checking completed. No error has been found.\n');
    const result = run(witnessEntry, [feature, 'REACH_X', join(tmp, 'w.jsonl')], { JAVA: stub, STUB_TEXT_FILE: text, STUB_EXIT: '0' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('REACH_X holds');
  }, 65000);

  it('exits 2 without running TLC when a Next disjunct is not a single action name', () => {
    const { feature, stub } = layout({ next: 'BaseNext \\/ \\E u \\in Units : YouDoX(u)' });
    const args = join(tmp, 'args.txt');
    const result = run(witnessEntry, [feature, 'REACH_X', join(tmp, 'w.jsonl')], { JAVA: stub, STUB_ARGS: args });
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/Next disjunct .* is not a single action name/);
    expect(existsSync(args)).toBe(false);
  }, 65000);
});
