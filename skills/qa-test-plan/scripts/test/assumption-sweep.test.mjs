import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const entry = join(skillRoot, 'scripts/assumption-sweep.mjs');
const scratch = mkdtempSync(join(tmpdir(), 'assumption-sweep-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const MODULE = [
  '---- MODULE Feat ----', 'EXTENDS ReportWorkingInstance',
  '\\* SWITCH Q4: Is a removal a working-instance edit?; TRUE = Save commits it, FALSE = it does not mark dirty',
  'CONSTANT A',
  '\\* SWITCH Q5: Offered while paused?; TRUE = offered while paused, FALSE = not offered while paused',
  'CONSTANT B', '====',
].join('\n');
const CFG = ['SPECIFICATION Spec', 'CONSTANT MaxVer = 3', 'CONSTANT A = TRUE', 'CONSTANT B = TRUE',
  'INVARIANT TypeOK', 'INVARIANT INV_F', 'INVARIANT REACH_R', ''].join('\n');

// A stub TLC runner (<spec> <cfg> <out>): REACH_R breaks in 2 steps while B is TRUE, INV_F in 3 steps while A is
// FALSE; STUB_CRASH makes a run with nothing broken crash. Each call appends its cfg name to STUB_LOG.
const STUB = `#!/usr/bin/env bash
mkdir -p "$3"; echo "$(basename "$2")" >> "$STUB_LOG"
has() { grep -qx "$1" "$2"; }
state() { printf 'State %s: <Step>\\n/\\\\ x = %s\\n\\n' "$1" "$1"; }
{
  if has 'INVARIANT REACH_R' "$2" && has 'CONSTANT B = TRUE' "$2"; then
    echo 'Error: Invariant REACH_R is violated.'; echo 'Error: The behavior up to this point is:'; for i in 1 2 3; do state $i; done
  elif has 'INVARIANT INV_F' "$2" && has 'CONSTANT A = FALSE' "$2"; then
    echo 'Error: Invariant INV_F is violated.'; echo 'Error: The behavior up to this point is:'; for i in 1 2 3 4; do state $i; done
  elif [ -n "\${STUB_CRASH:-}" ]; then
    echo 'Error: TLC threw an unexpected exception.'; exit 1
  else
    echo 'Model checking completed. No error has been found.'
    echo '9 states generated, 7 distinct states found, 0 states left on queue.'
  fi
} > "$3/tlc.out"
`;
const stub = join(scratch, 'tlc-stub.sh');
writeFileSync(stub, STUB);
chmodSync(stub, 0o755);

function feature(name, { module = MODULE, cfg = CFG } = {}) {
  const dir = join(scratch, name);
  mkdirSync(join(dir, 'model'), { recursive: true });
  writeFileSync(join(dir, 'model/Feat.tla'), module);
  writeFileSync(join(dir, 'model/Feat.cfg'), cfg);
  writeFileSync(join(dir, 'model/view-feat.ts'), 'export const state = () => "";\n');
  return dir;
}

function run(args, env = {}) {
  const log = join(scratch, `log-${Math.random().toString(36).slice(2)}`);
  const result = spawnSync(process.execPath, [entry, ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, SWEEP_TLC: stub, STUB_LOG: log, QA_SKILLS_MAIN_ROOT: join(scratch, 'main'), ...env },
  });
  return { ...result, calls: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] };
}

describe('assumption-sweep.mjs: usage and layout errors exit 2', () => {
  const dir = feature('usage');

  it('prints usage without a folder, on an unknown flag, a bad --max-runs or an --only with no value', () => {
    for (const args of [[], [dir, '--bogus'], [dir, '--max-runs', '0'], [dir, '--max-runs'], [dir, '--only']]) {
      const result = run(args);
      expect(result.status, args.join(' ')).toBe(2);
      expect(result.stderr).toContain('Usage');
    }
  }, 110000);

  it('refuses a module with no switches, a switch the cfg does not pin, and an unknown --only id', () => {
    const none = run([feature('none', { module: '---- MODULE Feat ----\nEXTENDS ReportWorkingInstance\n====\n' })]);
    expect(none.status).toBe(2);
    expect(none.stderr).toContain('no SWITCH');
    const unpinned = run([feature('unpinned', { cfg: CFG.replace('CONSTANT B = TRUE\n', '') })]);
    expect(unpinned.status).toBe(2);
    expect(unpinned.stderr).toContain('CONSTANT B = TRUE or FALSE');
    const unknown = run([dir, '--only', 'Q4,Q9']);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain('Q9');
    expect(unknown.calls).toEqual([]);
  }, 70000);

  it('refuses more combinations than --max-runs and points at --only, before running TLC', () => {
    const result = run([dir, '--max-runs', '3']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('4 combinations');
    expect(result.stderr).toContain('--only');
    expect(result.calls).toEqual([]);
  });
});

describe('assumption-sweep.mjs with a stub TLC', () => {
  it('sweeps every combination and writes model/decisions.md and formal/decisions.json', () => {
    const dir = feature('sweep');
    const result = run([dir]);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, module: 'Feat', swept: ['Q4', 'Q5'], combinations: 4, changed: 3 });
    expect(result.calls).toHaveLength(2 + 3 + 1 + 2);
    const record = JSON.parse(readFileSync(join(dir, 'formal/decisions.json'), 'utf8'));
    expect(record.schema).toBe('formal-decisions/v1');
    expect(record.sweepDir).toMatch(/^output\/qa-test-plan\/models\/Feat\/\d{8}T\d{6}Z-sweep$/);
    expect(record.combinations.map(c => c.answers)).toEqual([
      { Q4: true, Q5: true }, { Q4: false, Q5: true }, { Q4: true, Q5: false }, { Q4: false, Q5: false }]);
    expect(record.combinations[0]).toMatchObject({ isDefault: true, reach: [{ name: 'REACH_R', steps: 2 }],
      featureRulesBroken: [], baseRulesBroken: [], tlcRuns: 2, distinctStates: 7 });
    expect(record.combinations[1]).toMatchObject({ featureRulesBroken: [{ name: 'INV_F', steps: 3 }], tlcRuns: 3 });
    expect(record.combinations[2]).toMatchObject({ reach: [], reachUnreachable: ['REACH_R'], tlcRuns: 1 });
    const text = readFileSync(join(dir, 'model/decisions.md'), 'utf8');
    expect(text).toContain('# Assumption decisions: Feat');
    expect(text).toContain('| 2 | Q4: **it does not mark dirty**<br>Q5: offered while paused | INV_F (3 steps) |');
  });

  it('sweeps only the --only switches, the others at their cfg value', () => {
    const dir = feature('only');
    const result = run([dir, '--only', 'Q5', '--max-runs', '2']);
    expect(result.status, result.stderr).toBe(0);
    const record = JSON.parse(readFileSync(join(dir, 'formal/decisions.json'), 'utf8'));
    expect(record.only).toEqual(['Q5']);
    expect(record.combinations.map(c => c.answers)).toEqual([{ Q4: true, Q5: true }, { Q4: true, Q5: false }]);
  });

  it('exits 3 when TLC crashes, and writes no decision files', () => {
    const dir = feature('crash');
    const result = run([dir, '--only', 'Q5'], { STUB_CRASH: '1' });
    expect(result.status).toBe(3);
    expect(result.stderr).toContain('TLC');
    expect(existsSync(join(dir, 'formal/decisions.json'))).toBe(false);
  });
});

describe('assumption-sweep.mjs --briefing', () => {
  it('prints the per-question rows from formal/decisions.json without running TLC, and edits no file', () => {
    const dir = feature('briefing');
    expect(run([dir, '--only', 'Q4']).status).toBe(0);
    const before = readFileSync(join(dir, 'model/decisions.md'), 'utf8');
    const result = run([dir, '--briefing']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.calls).toEqual([]);
    expect(result.stdout).toContain('### Q4: Is a removal a working-instance edit?');
    expect(result.stdout).toContain('| FALSE: it does not mark dirty | INV_F (3 steps) | none | newly broken: INV_F |');
    expect(result.stdout).toContain('### Q5: Offered while paused?\n\nNot swept (--only)');
    expect(readFileSync(join(dir, 'model/decisions.md'), 'utf8')).toBe(before);
  }, 50000);

  it('exits 2 without a sweep record, or with --briefing next to sweep flags', () => {
    const dir = feature('briefing-none');
    const none = run([dir, '--briefing']);
    expect(none.status).toBe(2);
    expect(none.stderr).toContain('decisions.json');
    expect(run([dir, '--briefing', '--only', 'Q4']).status).toBe(2);
  }, 50000);
});
