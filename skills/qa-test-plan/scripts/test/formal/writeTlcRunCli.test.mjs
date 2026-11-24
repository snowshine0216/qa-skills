// Subprocess tests of lib/formal/write-tlc-run.mjs: the record and pointer it writes, and no secret in either.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

  const breakReport = out => writeFileSync(join(out, 'out/report.md'), [
    '# Feature', '', '## INV_F1 breaks', 'The shortest path has 2 steps:', '', '## INV_NOLOSS breaks', 'The shortest path has 3 steps:', '',
    '## Rules that hold', 'TypeOK, NoDeadlock',
  ].join('\n'));

  it('records featureRulesBroken (broken minus the base cfg INVARIANTs) in run.json and runs.jsonl, base from the registry', () => {
    const { feature, out } = layout();
    breakReport(out);
    const result = run(args({ out, spec: join(feature, 'model/Feature.tla') }), { QA_MODELS_REGISTRY: '' });
    expect(result.status, result.stderr).toBe(0);
    const record = JSON.parse(readFileSync(join(out, 'run.json'), 'utf8'));
    const pointer = JSON.parse(readFileSync(join(feature, 'formal/runs.jsonl'), 'utf8'));
    expect(record.rulesBroken.map(r => r.name)).toEqual(['INV_F1', 'INV_NOLOSS']);
    expect(record.featureRulesBroken).toEqual([{ name: 'INV_F1', steps: 2 }]);
    expect(pointer.featureRulesBroken).toEqual([{ name: 'INV_F1', steps: 2 }]);
  });

  it('reads the base cfg from --base-dir and --base-module when given', () => {
    const { feature, out } = layout();
    breakReport(out);
    const baseDir = join(main, 'base');
    mkdirSync(baseDir);
    writeFileSync(join(baseDir, 'Base.cfg'), 'SPECIFICATION Spec\nINVARIANT INV_F1\n');
    const flags = args({ out, spec: join(feature, 'model/Feature.tla') }).map(a => (a === 'ReportWorkingInstance' ? 'Base' : a));
    const result = run([...flags, '--base-dir', baseDir]);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(readFileSync(join(out, 'run.json'), 'utf8')).featureRulesBroken).toEqual([{ name: 'INV_NOLOSS', steps: 3 }]);
  });

  it('records featureRulesBroken null, never a guess, when the base cfg cannot be found', () => {
    const { feature, out } = layout();
    breakReport(out);
    const flags = args({ out, spec: join(feature, 'model/Feature.tla') }).map(a => (a === 'report-editor' ? 'no-such-surface' : a))
      .filter((a, i, all) => a !== '--base-module' && all[i - 1] !== '--base-module');
    const result = run(flags, { QA_MODELS_REGISTRY: '' });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(readFileSync(join(out, 'run.json'), 'utf8')).featureRulesBroken).toBeNull();
  });

  // Secret-bearing values placed where they do reach the record: the feature folder path and the free text.
  it('records featureDir null for a secret-bearing --feature-dir outside the main checkout', () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'secret-home-')));
    try {
      const { out } = layout();
      const feature = join(outside, 'token=abc123token', 'DEMO-9');
      mkdirSync(join(feature, 'model'), { recursive: true });
      const spec = join(outside, 'Copy.tla');
      writeFileSync(spec, '---- MODULE Copy ----\n====\n');
      const result = run([...args({ out, spec }), '--purpose', 'able-to-fail', '--feature-dir', feature]);
      expect(result.status, result.stderr).toBe(0);
      const record = readFileSync(join(out, 'run.json'), 'utf8');
      const pointer = readFileSync(join(feature, 'formal/runs.jsonl'), 'utf8');
      expect(JSON.parse(record).featureDir).toBeNull();
      for (const text of [record, pointer]) {
        expect(text).not.toContain('abc123token');
        expect(text).not.toContain(outside);
      }
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('keeps the home folder and credentials out of the free text it copies (spec under HOME)', () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'secret-home-')));
    try {
      const { out } = layout();
      mkdirSync(join(home, 'work'));
      const spec = join(home, 'work/Feature.tla');
      writeFileSync(spec, '---- MODULE Feature ----\n====\n');
      const flags = args({ out, spec }).map(a => (a === 'report-editor' ? `report-editor password=hunter2 ${home}/x` : a))
        .map(a => (a.endsWith('Feature.cfg') ? `${a}?token=abc123token` : a));
      const result = run(flags, { HOME: home });
      expect(result.status, result.stderr).toBe(0);
      const text = readFileSync(join(out, 'run.json'), 'utf8');
      for (const secret of ['hunter2', 'abc123token', home]) expect(text).not.toContain(secret);
      expect(JSON.parse(text)).toMatchObject({ surface: 'report-editor password=<redacted> ~/x', cfg: 'Feature.cfg', featureDir: null });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it.each([
    ['runs.jsonl', ({ feature }) => join(feature, 'formal/runs.jsonl')],
    ['run.json', ({ out }) => join(out, 'run.json')],
  ])('never writes through a symlink planted at %s', (_, at) => {
    const paths = layout();
    mkdirSync(join(paths.feature, 'formal'), { recursive: true });
    const target = join(main, 'target.txt');
    writeFileSync(target, 'keep');
    symlinkSync(target, at(paths));
    const result = run(args({ out: paths.out, spec: join(paths.feature, 'model/Feature.tla') }));
    expect(result.status).toBe(2);
    expect(readFileSync(target, 'utf8')).toBe('keep');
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
