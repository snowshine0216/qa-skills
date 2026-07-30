import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPT = join(import.meta.dirname, '..', 'lib', 'inject_pause.mjs');

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
}

describe('inject_pause.mjs', () => {
  let dir;
  let specPath;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'inject-pause-'));
    specPath = join(dir, 'sample.spec.js');
  });

  it('inserts a pause block above the matched line', () => {
    writeFileSync(
      specPath,
      [
        'describe("foo", () => {',
        '    it("bar", async () => {',
        '        await reportToolbar.clickUndo(true);',
        '        await since("a").expect(1).toBe(1);',
        '    });',
        '});',
        '',
      ].join('\n'),
    );

    const r = run(['--spec', specPath, '--locator-snippet', 'await since("a")']);
    expect(r.status, r.stderr).toBe(0);

    const out = readFileSync(specPath, 'utf8');
    expect(out).toMatch(/\[fsf-pause-begin\]/);
    expect(out).toMatch(/\[fsf-pause-end\]/);
    expect(out).toMatch(/await new Promise\(\(r\) => setTimeout\(r, 3600000\)\);/);
    // The original target line is still present, after the pause block.
    const linesAfter = out.split('\n');
    const beginIdx = linesAfter.findIndex((l) => l.includes('[fsf-pause-begin]'));
    const endIdx = linesAfter.findIndex((l) => l.includes('[fsf-pause-end]'));
    const targetIdx = linesAfter.findIndex((l) => l.includes('await since("a")'));
    expect(beginIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(beginIdx);
    expect(targetIdx).toBe(endIdx + 1);
  });

  it('preserves indentation of the target line', () => {
    writeFileSync(
      specPath,
      ['            await reportToolbar.clickUndo(true);', ''].join('\n'),
    );

    const r = run(['--spec', specPath, '--locator-snippet', 'reportToolbar.clickUndo']);
    expect(r.status).toBe(0);
    const out = readFileSync(specPath, 'utf8');
    const beginLine = out.split('\n').find((l) => l.includes('[fsf-pause-begin]'));
    expect(beginLine.startsWith('            ')).toBe(true);
  });

  it('is idempotent: no-op when marker already present', () => {
    writeFileSync(
      specPath,
      [
        '        // [fsf-pause-begin]',
        '        console.log("[fsf-pause] reached");',
        '        await new Promise((r) => setTimeout(r, 3600000));',
        '        // [fsf-pause-end]',
        '        await reportToolbar.clickUndo(true);',
        '',
      ].join('\n'),
    );
    const before = readFileSync(specPath, 'utf8');
    const r = run(['--spec', specPath, '--locator-snippet', 'reportToolbar.clickUndo']);
    expect(r.status).toBe(0);
    expect(readFileSync(specPath, 'utf8')).toBe(before);
  });

  it('fails when locator snippet matches zero lines', () => {
    writeFileSync(specPath, ['const x = 1;', ''].join('\n'));
    const r = run(['--spec', specPath, '--locator-snippet', 'this-does-not-exist']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/no match/i);
  });

  it('fails when locator snippet matches more than one line', () => {
    writeFileSync(
      specPath,
      ['await since("a")', 'await since("a")', ''].join('\n'),
    );
    const r = run(['--spec', specPath, '--locator-snippet', 'await since("a")']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/multiple matches/i);
  });

  it('fails with a clean error when spec file does not exist', () => {
    const r = run(['--spec', '/nonexistent/path/spec.js', '--locator-snippet', 'anything']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/file not found/i);
  });
});
