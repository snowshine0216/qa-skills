// Subprocess tests of pbt-summary.mjs: one run, the D6 import, and no secret in any summary.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const skillRoot = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const entry = join(skillRoot, 'scripts/pbt-summary.mjs');
const m2Fixture = fileURLToPath(new URL('fixtures/pbt/m2-run.txt', import.meta.url));
const allFiles = dir => readdirSync(dir, { recursive: true }).map(String);

describe('pbt-summary.mjs', () => {
  let tmp;
  let main;
  let home;
  beforeEach(() => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'pbt-summary-')));
    main = join(tmp, 'main');
    home = join(tmp, 'home-of-someone');
    mkdirSync(main);
    mkdirSync(home);
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const run = (...args) => spawnSync(process.execPath, [entry, ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_MAIN_ROOT: main, HOME: home },
  });
  const runDir = (name, log) => {
    const dir = join(tmp, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'run.log'), log);
    return dir;
  };

  it('keeps every secret out of summary.json and copies nothing but the summary', () => {
    const log = `${readFileSync(m2Fixture, 'utf8')}\nError: navigation to https://host.example/app?token=abc123token failed, password=hunter2 Cookie: SESSION=SESSIONVALUE at ${home}/runs/run.bin\n`;
    const dir = runDir('m2', log.replace('[2026-11-24T01:26:38.387Z ERROR bombadil::runner] driver stalled', '[2026-11-24T01:26:38.387Z WARN x] y'));
    writeFileSync(join(dir, 'login.json'), JSON.stringify({ username: 'qa', password: 'loginSecret42' }));
    const result = run(dir, '--surface', 'report-editor', '--target', 'https://host.example/r?token=abc123token',
      '--triage', 'INV_ERR_noServerErrorDialog=lead', '--replay', '3/0', '--verdict', 'lead');
    expect(result.status, result.stderr).toBe(0);
    const pbt = join(main, 'output/qa-formal/pbt');
    const [folder] = readdirSync(pbt);
    expect(allFiles(join(pbt, folder))).toEqual(['summary.json']);
    const text = readFileSync(join(pbt, folder, 'summary.json'), 'utf8');
    for (const secret of ['abc123token', 'hunter2', 'SESSIONVALUE', 'loginSecret42', home, tmp]) expect(text).not.toContain(secret);
    expect(JSON.parse(text)).toMatchObject({ schema: 'formal-pbt-run/v1', featureKey: null, replay: { attempts: 3, reproduced: 0 }, verdict: 'lead' });
  });

  it('writes <main>/output/qa-formal/pbt/<UTC stamp>-<target>/summary.json by default', () => {
    const dir = runDir('m2', readFileSync(m2Fixture, 'utf8'));
    const result = run(dir, '--surface', 'report-editor', '--target', 'RPT_BOMBADIL_M2_20261124', '--feature-key', 'BCIN-6386-formal');
    expect(result.status, result.stderr).toBe(0);
    const path = join(main, 'output/qa-formal/pbt/20261124T011813Z-RPT_BOMBADIL_M2_20261124/summary.json');
    expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({
      featureKey: 'BCIN-6386-formal', actions: { clicks: 430, inputs: 1 }, stop: 'driver stalled', verdict: 'untriaged',
    });
  });

  it('never writes summary.json through a symlink planted in the run folder', () => {
    const dir = runDir('m2', readFileSync(m2Fixture, 'utf8'));
    const out = join(main, 'output/qa-formal/pbt/20261124T011813Z-RPT_BOMBADIL_M2_20261124');
    mkdirSync(out, { recursive: true });
    const target = join(tmp, 'target.txt');
    writeFileSync(target, 'keep');
    symlinkSync(target, join(out, 'summary.json'));
    const result = run(dir, '--surface', 'report-editor', '--target', 'RPT_BOMBADIL_M2_20261124');
    expect(result.status).toBe(3);
    expect(readFileSync(target, 'utf8')).toBe('keep');
  });

  it('prints without writing on --dry-run', () => {
    const dir = runDir('m2', readFileSync(m2Fixture, 'utf8'));
    const result = run(dir, '--surface', 'report-editor', '--target', 'T', '--dry-run');
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout.trim()).record.schema).toBe('formal-pbt-run/v1');
    expect(existsSync(join(main, 'output'))).toBe(false);
  });

  it('exits 2 on a bad verdict, a verdict for a property the run never broke, a bad replay or a missing target', () => {
    const dir = runDir('m2', readFileSync(m2Fixture, 'utf8'));
    const flags = ['--surface', 'report-editor', '--target', 'T'];
    expect(run(dir, ...flags, '--triage', 'INV_ERR_noServerErrorDialog=bug').status).toBe(2);
    expect(run(dir, ...flags, '--triage', 'INV_NOPE=lead').stderr).toContain('no violation of INV_NOPE');
    expect(run(dir, ...flags, '--replay', '1/2').status).toBe(2);
    expect(run(dir, '--surface', 'report-editor').status).toBe(2);
    expect(run(join(tmp, 'missing'), ...flags).status).toBe(2);
    expect(existsSync(join(main, 'output'))).toBe(false);
  }, 110000); // five node spawns at NODE_TIMEOUT_MS each

  it('imports four D6 runs with featureKey null and the cited verdicts, and leaves login.json behind', () => {
    const d6 = join(tmp, 'm-runs');
    const logs = {
      M1: '00:00.000 Waiting\nINV_BUSY_clears was violated:\n00:00.100 Waiting\nINV_LOAD_spinnerClears was violated:\n',
      M1b: '00:00.000 Clicking <div> (x: 1.0, y: 1.0)\nError: no actions available\n',
    };
    for (const id of ['M1', 'M1b', 'M2', 'M3']) {
      mkdirSync(join(d6, id), { recursive: true });
      if (logs[id]) writeFileSync(join(d6, id, 'run.log'), logs[id]);
      else cpSync(m2Fixture, join(d6, id, 'run.log'));
      writeFileSync(join(d6, id, 'login.json'), '{"password":"loginSecret42"}');
    }
    // M1 and M1b explored the same copy and have no wall clock: their file times (an hour apart) set their stamps.
    utimesSync(join(d6, 'M1/run.log'), new Date('2026-11-24T01:16:41Z'), new Date('2026-11-24T01:16:41Z'));
    utimesSync(join(d6, 'M1b/run.log'), new Date('2026-11-24T01:49:10Z'), new Date('2026-11-24T01:49:10Z'));
    const dry = run('--import-d6', '--d6-dir', d6, '--dry-run');
    expect(dry.status, dry.stderr).toBe(0);
    expect(existsSync(join(main, 'output'))).toBe(false);
    const result = run('--import-d6', '--d6-dir', d6);
    expect(result.status, result.stderr).toBe(0);
    const pbt = join(main, 'output/qa-formal/pbt');
    const summaries = readdirSync(pbt).map(folder => JSON.parse(readFileSync(join(pbt, folder, 'summary.json'), 'utf8')));
    expect(summaries).toHaveLength(4);
    expect(summaries.every(s => s.featureKey === null && s.surface === 'report-editor')).toBe(true);
    expect(summaries.map(s => s.verdict).sort()).toEqual(['lead', 'lead', 'tool', 'tool']);
    expect(allFiles(pbt).filter(name => name.endsWith('.json')).every(name => name.endsWith('summary.json'))).toBe(true);
    expect(allFiles(pbt).join('\n')).not.toContain('login');
  }, 50000); // two node spawns at NODE_TIMEOUT_MS each
});

// The real D6 runs live in the primary checkout's gitignored output; skipped where they are absent.
const d6Real = (() => {
  try { return join(resolveMainRepoRoot({ cwd: skillRoot }), 'output/qa-formal-spike/2026-11-24/m-runs'); } catch { return null; }
})();

describe.skipIf(!d6Real || !existsSync(join(d6Real, 'M2/run.log')))('pbt-summary.mjs --import-d6 on the real D6 runs', () => {
  it('gives 4 summaries whose clicks, verdicts and replay match measure/results.md', () => {
    const result = spawnSync(process.execPath, [entry, '--import-d6', '--d6-dir', d6Real, '--dry-run'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
    expect(result.status, result.stderr).toBe(0);
    const records = result.stdout.trim().split('\n').map(line => JSON.parse(line).record);
    expect(records.map(r => r.actions)).toEqual([
      { clicks: 0, inputs: 0 }, { clicks: 6, inputs: 0 }, { clicks: 3207, inputs: 15 }, { clicks: 3062, inputs: 15 },
    ]);
    expect(records.map(r => r.verdict)).toEqual(['tool', 'tool', 'lead', 'lead']);
    expect(records.map(r => r.replay)).toEqual([null, null, { attempts: 3, reproduced: 0 }, { attempts: 3, reproduced: 0 }]);
    expect(records.map(r => r.stop)).toEqual(['driver stalled', 'no actions available', 'driver stalled', 'driver stalled']);
    const userVisible = records.map(r => r.violations.filter(v => v.userVisible).map(v => `${v.property}:${v.triage}`));
    expect(userVisible).toEqual([[], [], ['INV_ERR_noServerErrorDialog:lead'], ['INV_ERR_noServerErrorDialog:lead']]);
  });
});
