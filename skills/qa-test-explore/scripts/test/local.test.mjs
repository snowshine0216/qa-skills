// scripts/run/local.mjs on a real temp dir: the password scan of a run's output (review F6, F8). A Chrome profile holds
// dangling symlinks (SingletonLock -> host-pid) and sockets; neither may throw or block the scan.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { passwordHits, writeFile } from '../run/local.mjs';

const SECRET = 'p"w&d/1 x';
const servers = [];
afterEach(() => { servers.splice(0).forEach(s => s.close()); });

const listen = path => new Promise(done => { const s = createServer(); servers.push(s); s.listen(path, () => done()); });

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'xpl-scan-'));
  mkdirSync(join(dir, 'profiles/run-1/Default'), { recursive: true });
  symlinkSync('host-12345', join(dir, 'profiles/run-1/SingletonLock'));
  return dir;
}

describe('passwordHits', () => {
  it('skips a dangling symlink and finds a secret in a nested file', () => {
    const dir = runDir();
    writeFileSync(join(dir, 'profiles/run-1/Default/Preferences'), `x ${SECRET} y`);
    expect(passwordHits(dir, [SECRET])).toBe(1);
  });

  it('finds the JSON-escaped and the URL-encoded forms, once per file each', () => {
    const dir = runDir();
    writeFileSync(join(dir, 'trace.json'), JSON.stringify({ body: `{"password":"${SECRET}"}` }));
    writeFileSync(join(dir, 'profiles/run-1/Default/History'), `GET /login?pw=${encodeURIComponent(SECRET)}`);
    writeFileSync(join(dir, 'clean.txt'), 'nothing');
    expect(passwordHits(dir, [SECRET])).toBe(2);
  });

  it('never scans an empty secret, and counts each secret once per file', () => {
    const dir = runDir();
    writeFileSync(join(dir, 'a.txt'), `${SECRET} ${SECRET} ${JSON.stringify(SECRET)}`);
    expect(passwordHits(dir, ['', SECRET, undefined])).toBe(1);
    expect(passwordHits(dir, [''])).toBe(0);
  });

  it('does not follow a symlink to a file outside the run folder', () => {
    const dir = runDir();
    const outside = mkdtempSync(join(tmpdir(), 'xpl-out-'));
    writeFileSync(join(outside, 'secret.txt'), SECRET);
    symlinkSync(join(outside, 'secret.txt'), join(dir, 'link.txt'));
    expect(passwordHits(dir, [SECRET])).toBe(0);
  });

  it('skips a socket', async () => {
    const dir = runDir();
    await listen(join(dir, 'profiles/run-1/SingletonSocket'));
    writeFileSync(join(dir, 'b.txt'), SECRET);
    expect(passwordHits(dir, [SECRET])).toBe(1);
  });

  it('is 0 for a folder that does not exist', () => {
    expect(passwordHits(join(tmpdir(), 'xpl-none-does-not-exist'), [SECRET])).toBe(0);
  });
});

describe('writeFile', () => {
  it('creates the parent folders', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xpl-write-'));
    writeFile(join(dir, 'a/b/summary.json'), '{}\n');
    expect(readFileSync(join(dir, 'a/b/summary.json'), 'utf8')).toBe('{}\n');
  });
});
