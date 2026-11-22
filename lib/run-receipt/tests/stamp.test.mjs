import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, symlinkSync, chmodSync, lstatSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { main, readPrior } from '../stamp.mjs';
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const CLAUDE_ENV = Object.freeze({ CLAUDE_CODE_SESSION_ID: 'abc-123' });
const T1 = '2026-11-16T02:00:00.000Z';
const T2 = '2026-11-16T03:00:00.000Z';
const T9 = '2026-11-16T09:00:00.000Z';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const receiptsOf = (runDir) => join(runDir, 'receipts');

describe('stamp main', () => {
  let tmp;
  let runDir;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'run-receipt-'));
    runDir = join(tmp, 'run');
    mkdirSync(runDir);
  });

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  const run = (args, opts = {}) =>
    main(args, { env: CLAUDE_ENV, now: T1, cwd: tmp, ...opts });

  it('writes a start stamp and prints its path', () => {
    const result = run(['--skill', 'qa-test-run', '--run-dir', runDir]);
    const expected = join(receiptsOf(runDir), 'session-claude-abc-123.json');
    expect(result).toEqual({ code: 0, stdout: expected, stderr: '' });
    expect(readJson(expected)).toEqual({
      schema: 1,
      skill: 'qa-test-run',
      runtime: 'claude',
      sessionId: 'abc-123',
      startedAt: T1,
      endedAt: null,
    });
  });

  it('start then end keeps startedAt and adds endedAt', () => {
    run(['--skill', 'qa-test-run', '--run-dir', runDir, '--phase', 'start']);
    const { stdout } = run(['--skill', 'qa-test-run', '--run-dir', runDir, '--phase', 'end'], { now: T2 });
    const stamp = readJson(stdout);
    expect(stamp.startedAt).toBe(T1);
    expect(stamp.endedAt).toBe(T2);
  });

  describe('two skills in one session and one run folder', () => {
    const DEFAULT = 'session-claude-abc-123.json';
    const FILE = 'session-claude-abc-123-automation-review-file.json';
    const T3 = '2026-11-16T04:00:00.000Z';
    const T4 = '2026-11-16T05:00:00.000Z';
    const stampAt = (skill, phase, now) => run(['--skill', skill, '--run-dir', runDir, '--phase', phase], { now });

    it('writes the second skill to its own file; each keeps its own window', () => {
      stampAt('automation-review', 'start', T1);
      stampAt('automation-review', 'end', T2);
      const started = stampAt('automation-review-file', 'start', T3);
      expect(started).toEqual({ code: 0, stdout: join(receiptsOf(runDir), FILE), stderr: '' });
      stampAt('automation-review-file', 'end', T4);
      expect(readdirSync(receiptsOf(runDir)).sort()).toEqual([FILE, DEFAULT]);
      expect(readJson(join(receiptsOf(runDir), DEFAULT))).toMatchObject({ skill: 'automation-review', startedAt: T1, endedAt: T2 });
      expect(readJson(join(receiptsOf(runDir), FILE))).toMatchObject({ skill: 'automation-review-file', startedAt: T3, endedAt: T4 });
    });

    it('the first skill again still writes the default file', () => {
      stampAt('automation-review', 'start', T1);
      stampAt('automation-review-file', 'start', T2);
      const { stdout } = stampAt('automation-review', 'end', T9);
      expect(stdout).toBe(join(receiptsOf(runDir), DEFAULT));
      expect(readJson(stdout)).toMatchObject({ skill: 'automation-review', startedAt: T1, endedAt: T9 });
    });

    it('an unreadable default file is overwritten as before', () => {
      mkdirSync(receiptsOf(runDir));
      writeFileSync(join(receiptsOf(runDir), DEFAULT), '{not json');
      expect(stampAt('automation-review-file', 'start', T1).stdout).toBe(join(receiptsOf(runDir), DEFAULT));
    });

    it('exits 2 when the skill-specific file is a symlink, and leaves its target alone', () => {
      stampAt('automation-review', 'start', T1);
      const outside = join(tmp, 'outside.json');
      writeFileSync(outside, JSON.stringify({ startedAt: T1 }));
      symlinkSync(outside, join(receiptsOf(runDir), FILE));
      expectExit2(stampAt('automation-review-file', 'start', T2), /stamp/);
      expect(readJson(outside)).toEqual({ startedAt: T1 });
    });
  });

  it('leaves no temp files behind', () => {
    run(['--skill', 'qa-test-run', '--run-dir', runDir]);
    expect(readdirSync(receiptsOf(runDir))).toEqual(['session-claude-abc-123.json']);
  });

  it('resolves a relative run dir against cwd', () => {
    const { code, stdout } = run(['--skill', 'qa-test-run', '--run-dir', 'run']);
    expect(code).toBe(0);
    expect(stdout).toBe(join(receiptsOf(runDir), 'session-claude-abc-123.json'));
  });

  it('names the file session-unknown-unknown.json with no runtime env', () => {
    const { code, stdout } = run(['--skill', 'qa-test-run', '--run-dir', runDir], { env: {} });
    expect(code).toBe(0);
    expect(stdout).toBe(join(receiptsOf(runDir), 'session-unknown-unknown.json'));
    expect(readJson(stdout)).toMatchObject({ runtime: 'unknown', sessionId: null });
  });

  it('treats a prior stamp with bad JSON as no prior', () => {
    mkdirSync(receiptsOf(runDir));
    writeFileSync(join(receiptsOf(runDir), 'session-claude-abc-123.json'), '{not json');
    const { code, stdout } = run(['--skill', 'qa-test-run', '--run-dir', runDir, '--phase', 'end'], { now: T9 });
    expect(code).toBe(0);
    expect(readJson(stdout)).toMatchObject({ startedAt: null, endedAt: T9 });
  });

  it('treats a prior stamp over 64 KB as no prior', () => {
    mkdirSync(receiptsOf(runDir));
    const big = JSON.stringify({ startedAt: T1, pad: 'x'.repeat(70 * 1024) });
    writeFileSync(join(receiptsOf(runDir), 'session-claude-abc-123.json'), big);
    const { code, stdout } = run(['--skill', 'qa-test-run', '--run-dir', runDir, '--phase', 'end'], { now: T9 });
    expect(code).toBe(0);
    expect(readJson(stdout)).toEqual({ schema: 1, skill: 'qa-test-run', runtime: 'claude', sessionId: 'abc-123', startedAt: null, endedAt: T9 });
  });

  const expectExit2 = (result, pattern) => {
    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).not.toContain('\n');
    expect(JSON.parse(result.stderr).error).toMatch(pattern);
  };

  it('exits 2 on a bad skill name', () => {
    expectExit2(run(['--skill', 'Bad_Skill', '--run-dir', runDir]), /skill/);
    expect(existsSync(receiptsOf(runDir))).toBe(false);
  });

  it('exits 2 on a missing skill', () => {
    expectExit2(run(['--run-dir', runDir]), /skill/);
  });

  it('exits 2 on a missing run dir', () => {
    expectExit2(run(['--skill', 'qa-test-run', '--run-dir', join(tmp, 'nope')]), /run-dir/);
  });

  it('exits 2 when the run dir is a file', () => {
    const file = join(tmp, 'file.txt');
    writeFileSync(file, 'x');
    expectExit2(run(['--skill', 'qa-test-run', '--run-dir', file]), /run-dir/);
  });

  it('exits 2 on a bad phase', () => {
    expectExit2(run(['--skill', 'qa-test-run', '--run-dir', runDir, '--phase', 'middle']), /phase/);
  });

  it('exits 2 on an unknown option', () => {
    expectExit2(run(['--skill', 'qa-test-run', '--run-dir', runDir, '--bogus']), /./);
  });

  it('exits 2 when receipts is a symlink, and writes nothing through it', () => {
    const elsewhere = join(tmp, 'elsewhere');
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, receiptsOf(runDir));
    expectExit2(run(['--skill', 'qa-test-run', '--run-dir', runDir]), /receipts/);
    expect(readdirSync(elsewhere)).toEqual([]);
  });

  it('exits 2 when the stamp file is a symlink, and leaves its target alone', () => {
    mkdirSync(receiptsOf(runDir));
    const outside = join(tmp, 'outside.json');
    writeFileSync(outside, JSON.stringify({ startedAt: T1 }));
    const link = join(receiptsOf(runDir), 'session-claude-abc-123.json');
    symlinkSync(outside, link);
    expectExit2(run(['--skill', 'qa-test-run', '--run-dir', runDir, '--phase', 'end']), /stamp/);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readJson(outside)).toEqual({ startedAt: T1 });
  });

  it('exits 2 with one JSON line, no stack trace, when the write fails', () => {
    mkdirSync(receiptsOf(runDir));
    chmodSync(receiptsOf(runDir), 0o500);
    try {
      const result = run(['--skill', 'qa-test-run', '--run-dir', runDir]);
      expectExit2(result, /write/);
      expect(result.stderr).not.toMatch(/\bat \S+ \(/);
      expect(result.stderr).not.toContain(tmp);
    } finally {
      chmodSync(receiptsOf(runDir), 0o755);
    }
  });

  it('exits 2 on a session id longer than 128 characters', () => {
    expectExit2(run(['--skill', 'qa-test-run', '--run-dir', runDir], { env: { CLAUDE_CODE_SESSION_ID: 'a'.repeat(129) } }), /session/);
    expect(existsSync(receiptsOf(runDir))).toBe(false);
  });

  it('exits 2 on an unsafe session id', () => {
    const result = run(['--skill', 'qa-test-run', '--run-dir', runDir], { env: { CLAUDE_CODE_SESSION_ID: '../x' } });
    expectExit2(result, /session/);
  });
});

describe('stamp CLI subprocess', () => {
  let tmp;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'run-receipt-cli-'));
  });

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  const minimalEnv = () => ({ PATH: process.env.PATH, HOME: process.env.HOME });

  it('writes the stamp through the main guard and exits 0', () => {
    const result = spawnSync(
      process.execPath,
      ['lib/run-receipt/stamp.mjs', '--skill', 'qa-wdio-author', '--run-dir', tmp],
      { cwd: repoRoot, env: { ...minimalEnv(), CLAUDE_CODE_SESSION_ID: 'abc-123' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS },
    );
    expect(result.status).toBe(0);
    const path = result.stdout.trim();
    expect(path).toBe(join(tmp, 'receipts', 'session-claude-abc-123.json'));
    const stamp = readJson(path);
    expect(stamp).toMatchObject({
      schema: 1,
      skill: 'qa-wdio-author',
      runtime: 'claude',
      sessionId: 'abc-123',
      endedAt: null,
    });
    expect(stamp).not.toHaveProperty('cwd');
    expect(stamp.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('exits 2 through the main guard on a bad skill', () => {
    const result = spawnSync(
      process.execPath,
      ['lib/run-receipt/stamp.mjs', '--skill', 'BAD', '--run-dir', tmp],
      { cwd: repoRoot, env: minimalEnv(), encoding: 'utf8', timeout: NODE_TIMEOUT_MS },
    );
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr.trim()).error).toMatch(/skill/);
  });
});

// readPrior is shared: a stamp, or any small JSON record another reader must not follow a link to.
describe('readPrior', () => {
  let tmp;
  beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'read-prior-')); });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  it('reads a small JSON object; a symlink, an oversized file, an array or a missing file is null', () => {
    writeFileSync(join(tmp, 'ok.json'), JSON.stringify({ a: 1 }));
    symlinkSync(join(tmp, 'ok.json'), join(tmp, 'link.json'));
    writeFileSync(join(tmp, 'big.json'), JSON.stringify({ pad: 'x'.repeat(65 * 1024) }));
    writeFileSync(join(tmp, 'array.json'), '[1]');
    expect(readPrior(join(tmp, 'ok.json'))).toEqual({ a: 1 });
    expect(['link.json', 'big.json', 'array.json', 'none.json'].map((name) => readPrior(join(tmp, name)))).toEqual([null, null, null, null]);
  });
});
