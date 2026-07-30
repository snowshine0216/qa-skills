import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const SCRIPT = join(import.meta.dirname, '..', 'lib', 'remove_pause.mjs');

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' });
}

describe('remove_pause.mjs', () => {
  let dir;
  let specPath;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'remove-pause-'));
    specPath = join(dir, 'sample.spec.js');
  });

  it('removes a marker-bracketed pause block', () => {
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
    const r = run(['--spec', specPath]);
    expect(r.status, r.stderr).toBe(0);
    const out = readFileSync(specPath, 'utf8');
    expect(out).not.toMatch(/fsf-pause/);
    expect(out).toMatch(/await reportToolbar\.clickUndo/);
  });

  it('is a no-op when no markers are present', () => {
    const before = ['const x = 1;', ''].join('\n');
    writeFileSync(specPath, before);
    const r = run(['--spec', specPath]);
    expect(r.status).toBe(0);
    expect(readFileSync(specPath, 'utf8')).toBe(before);
  });

  it('fails on corrupted state (begin without end)', () => {
    writeFileSync(
      specPath,
      ['// [fsf-pause-begin]', 'await new Promise(...);', ''].join('\n'),
    );
    const r = run(['--spec', specPath]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/unmatched/i);
  });

  it('fails on corrupted state (end without begin)', () => {
    writeFileSync(specPath, ['// [fsf-pause-end]', ''].join('\n'));
    const r = run(['--spec', specPath]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/unmatched/i);
  });

  it('removes multiple separate pause blocks', () => {
    writeFileSync(
      specPath,
      [
        '// [fsf-pause-begin]',
        'await new Promise((r) => setTimeout(r, 3600000));',
        '// [fsf-pause-end]',
        'const a = 1;',
        '// [fsf-pause-begin]',
        'await new Promise((r) => setTimeout(r, 3600000));',
        '// [fsf-pause-end]',
        'const b = 2;',
        '',
      ].join('\n'),
    );
    const r = run(['--spec', specPath]);
    expect(r.status).toBe(0);
    const out = readFileSync(specPath, 'utf8');
    expect(out).not.toMatch(/fsf-pause/);
    expect(out).toMatch(/const a = 1;/);
    expect(out).toMatch(/const b = 2;/);
  });

  it('fails with a clean error when spec file does not exist', () => {
    const r = run(['--spec', '/nonexistent/path/spec.js']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/file not found/i);
  });
});
