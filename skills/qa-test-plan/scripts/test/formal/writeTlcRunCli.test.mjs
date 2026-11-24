// Subprocess tests of lib/formal/write-tlc-run.mjs: the record and pointer it writes, and no secret in either.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const entry = join(skillRoot, 'scripts/lib/formal/write-tlc-run.mjs');
const SECRETS = ['hunter2', 'abc123token', 'SESSIONVALUE', 'secret-home'];

describe('write-tlc-run.mjs', () => {
  let main;
  beforeEach(() => { main = realpathSync(mkdtempSync(join(tmpdir(), 'tlc-run-'))); });
  afterEach(() => rmSync(main, { recursive: true, force: true }));

  const run = (args, env = {}) => spawnSync(process.execPath, [entry, ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_MAIN_ROOT: main, ...env },
  });

  function layout() {
    const feature = join(main, 'output/qa-test-plan/DEMO-1');
    const out = join(main, 'output/qa-test-plan/models/Feature/20261124T000000Z-Feature');
    mkdirSync(join(feature, 'model'), { recursive: true });
    mkdirSync(join(out, 'out'), { recursive: true });
    writeFileSync(join(feature, 'model/Feature.tla'), '---- MODULE Feature ----\n====\n');
    return { feature, out };
  }

  const args = ({ out, spec }) => ['--out', out, '--spec', spec, '--cfg', spec.replace(/\.tla$/, '.cfg'),
    '--surface', 'report-editor', '--base-module', 'ReportWorkingInstance', '--exit', '1',
    '--started-at', '1764000000000', '--ended-at', '1764000001500'];

  it('keeps every secret-bearing input value out of run.json and runs.jsonl', () => {
    const { feature, out } = layout();
    writeFileSync(join(out, 'out/tlc.out'), [
      'Parsing file /Users/secret-home/plan/Feature.tla?token=abc123token',
      'Error: password=hunter2 Cookie: SESSION=SESSIONVALUE',
      '5 states generated, 4 distinct states found, 0 states left on queue.',
      'The depth of the complete state graph search is 2.',
    ].join('\n'));
    writeFileSync(join(out, 'out/report.md'), [
      '# Feature', 'See https://host.example/x?token=abc123token and password=hunter2.', '',
      '## INV_F1 breaks', 'The shortest path has 2 steps:', '0. Cookie: SESSION=SESSIONVALUE', '',
      '## Rules that hold', 'TypeOK, NoDeadlock',
    ].join('\n'));
    const result = run(args({ out, spec: join(feature, 'model/Feature.tla') }));
    expect(result.status, result.stderr).toBe(0);
    const record = readFileSync(join(out, 'run.json'), 'utf8');
    const pointer = readFileSync(join(feature, 'formal/runs.jsonl'), 'utf8');
    for (const secret of SECRETS) {
      expect(record).not.toContain(secret);
      expect(pointer).not.toContain(secret);
    }
    expect(record).not.toContain(main);
    expect(JSON.parse(record)).toMatchObject({ featureDir: 'output/qa-test-plan/DEMO-1', statesGenerated: 5,
      rulesBroken: [{ name: 'INV_F1', steps: 2 }], rulesHeld: ['TypeOK'], deadlock: false, wallMs: 1500 });
  });

  it('writes no pointer for a feature folder inside the base folder', () => {
    const { feature, out } = layout();
    const result = run([...args({ out, spec: join(feature, 'model/Feature.tla') }), '--base-dir', feature]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('no runs.jsonl pointer');
    expect(() => readFileSync(join(feature, 'formal/runs.jsonl'))).toThrow();
  });

  it('exits 2 without the required flags', () => {
    const result = run(['--out', main]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('required');
  });
});
