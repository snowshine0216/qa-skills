// scripts/run/deps.mjs with the boundaries faked: the replay child (an injected exec) and the admin REST calls (an
// injected fetch, as monitors.test.mjs does). Real temp dirs; no network, no browser.
import { describe, it, expect } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { replayClass, sweep } from '../run/deps.mjs';

const PRJ = 'B7CA92F04B9FAE8D941C3E9B7E0CD754';
const A = 'A'.repeat(32);

describe('replayClass (review F3)', () => {
  function setUpReplay(reduce) {
    const root = mkdtempSync(join(tmpdir(), 'xpl-deps-'));
    mkdirSync(join(root, 'x/replay-1'), { recursive: true });
    if (reduce) writeFileSync(join(root, 'x/replay-1/reduce.json'), JSON.stringify(reduce));
    writeFileSync(join(root, 'x/replay-1/reduce-sessions.jsonl'), '{"phase":"gate","login":{"start":1000,"end":2000}}\n');
    const opts = { cls: { property: 'INV_ERR', first: 5 }, run: { outDir: 'x/run-1', copyId: 'C'.repeat(32), objectId: A }, folderId: 'F'.repeat(32), out: 'x/replay-1', k: 1 };
    const env = { abs: p => join(root, p), lib: 'https://h/MicroStrategyLibrary', ctx: { app: 'D'.repeat(32), runId: '20261127-030405' }, plan: { projectId: PRJ },
      vars: { user: 'U', pass: 'P', libraryUrl: 'L' }, envFile: join(root, '.env'), profileRoot: join(root, 'x/profiles') };
    return { opts, env };
  }

  it('runs the child with the minutes left under the cap as its timeout and reads its label and login windows', async () => {
    const { opts, env } = setUpReplay({ label: 'CONFIRMED (auto-reduced)' });
    const seen = [];
    const exec = async (file, args, o) => { seen.push(o.timeout); return { stdout: '' }; };
    const result = await replayClass({ ...opts, timeoutMinutes: 37 }, { ...env, exec });
    expect(seen).toEqual([37 * 60000]);
    expect(result).toEqual({ label: 'CONFIRMED (auto-reduced)', reason: null, windows: [{ start: 1000, end: 2000 }] });
  });

  it('a child killed at its timeout is INCONCLUSIVE with the reason, even with a label already written', async () => {
    const { opts, env } = setUpReplay({ label: 'CONFIRMED (auto-reduced)' });
    const exec = async () => { throw Object.assign(new Error('killed'), { killed: true, signal: 'SIGTERM' }); };
    const result = await replayClass({ ...opts, timeoutMinutes: 12 }, { ...env, exec });
    expect(result).toMatchObject({ label: 'INCONCLUSIVE', reason: 'live cap: replay stopped at its 12 min limit', windows: [{ start: 1000, end: 2000 }] });
  });

  it('runs the child with the parent\'s --use-system-ca before the script (X9 attempt 3)', async () => {
    const { opts, env } = setUpReplay({ label: 'NOT_CONFIRMED (window)' });
    const seen = [];
    const exec = async (file, args) => { seen.push(args); return { stdout: '', stderr: '' }; };
    await replayClass({ ...opts, timeoutMinutes: 12 }, { ...env, exec, execArgv: ['--inspect', '--use-system-ca'] });
    expect(seen[0][0]).toBe('--use-system-ca');
    expect(seen[0][1]).toMatch(/replay-window\.mjs$/);
    expect(seen[0]).not.toContain('--inspect');
  });

  it('keeps the child\'s output in replay.log and names its exit code when it wrote no label (X9 attempt 3)', async () => {
    const { opts, env } = setUpReplay(null);
    const exec = async () => { throw Object.assign(new Error('exit 1'), { code: 1, killed: false, stdout: '[replay] INV_ERR: onset 5\n', stderr: 'TypeError: fetch failed\n' }); };
    const result = await replayClass({ ...opts, timeoutMinutes: 12 }, { ...env, exec, execArgv: [] });
    expect(result.reason).toBe('replay exit 1: TypeError: fetch failed (see replay.log)');
    const log = readFileSync(env.abs('x/replay-1/replay.log'), 'utf8');
    expect(log).toContain('[replay] INV_ERR: onset 5');
    expect(log).toContain('TypeError: fetch failed');
  });

  // The lesson of attempts 1-3: the I/O edge is tested through the real child, not only a fake exec.
  it('runs the real replay-window child with --use-system-ca and keeps why it stopped', async () => {
    const { opts, env } = setUpReplay(null);
    const result = await replayClass({ ...opts, out: 'x/replay-2', timeoutMinutes: 1 }, { ...env, execArgv: ['--use-system-ca'] });
    expect(result.label).toBe('INCONCLUSIVE');
    expect(result.reason).toMatch(/^replay exit 2: \[replay\] .*trace\.json.* \(see replay\.log\)$/);
    expect(readFileSync(env.abs('x/replay-2/replay.log'), 'utf8')).toMatch(/\[exit 2\]\n$/);
  });

  it('a child that exits non-zero keeps the label it wrote', async () => {
    const { opts, env } = setUpReplay(null);
    const exec = async () => { throw Object.assign(new Error('exit 2'), { code: 2, killed: false }); };
    expect((await replayClass({ ...opts, timeoutMinutes: 12 }, { ...env, exec })).label).toBe('INCONCLUSIVE');
  });
});

// Review F8: the admin connection sweep closes only our connections and always logs the admin out.
describe('sweep', () => {
  const LIB = 'https://host/MicroStrategyLibrary/';
  const env = { QA_LIBRARY_ADMINISTRATOR_USER: 'admin', QA_LIBRARY_ADMINISTRATOR_PASS: 'admin-pass' };
  const windows = [{ start: Date.parse('2026-11-27T03:00:00Z'), end: Date.parse('2026-11-27T03:01:00Z') }];
  const ours = { id: 'c1', username: 'xpl', dateConnectionCreated: '2026-11-27T03:00:30Z' };
  const someoneElse = { id: 'c2', username: 'xpl', dateConnectionCreated: '2026-11-27T05:00:00Z' };
  const response = (status, json) => ({ status, headers: { get: n => (n === 'x-mstr-authtoken' ? 'T' : null), getSetCookie: () => [] },
    text: async () => (json === undefined ? '' : JSON.stringify(json)) });
  function admin({ nodes = { nodes: [{ name: 'n1' }] }, connections = [[ours, someoneElse], []], close = 204 } = {}) {
    const calls = [];
    let listing = 0;
    const fetch = async (url, init = {}) => {
      const key = `${init.method} ${url.slice(LIB.length).replace(/\?.*/, '')}`;
      calls.push(key);
      if (key === 'POST api/auth/login') return response(204);
      if (key === 'POST api/auth/logout') return response(204);
      if (key === 'GET api/monitors/iServer/nodes') return response(200, nodes);
      if (key === 'GET api/monitors/userConnections') return response(200, { userConnections: connections[Math.min(listing++, connections.length - 1)] });
      if (key.startsWith('DELETE api/monitors/userConnections/')) return response(close);
      return response(404);
    };
    return { fetch, calls };
  }

  it('closes only the connections created in our windows, and none is left', async () => {
    const a = admin();
    expect(await sweep({ env, lib: LIB, user: 'xpl', windows, fetch: a.fetch })).toEqual({ left: 0 });
    expect(a.calls.filter(c => c.startsWith('DELETE'))).toEqual(['DELETE api/monitors/userConnections/c1']);
    expect(a.calls.at(-1)).toBe('POST api/auth/logout');
  });

  it('a close refused with 403 leaves the connection: left > 0', async () => {
    const a = admin({ connections: [[ours, someoneElse]], close: 403 });
    expect(await sweep({ env, lib: LIB, user: 'xpl', windows, fetch: a.fetch })).toEqual({ left: 1 });
  });

  it('a listing that throws rejects (the flow then reads sessionsLeft as not checked), after the admin logout', async () => {
    const a = admin({ nodes: { nodes: [] } });
    await expect(sweep({ env, lib: LIB, user: 'xpl', windows, fetch: a.fetch })).rejects.toThrow(/no cluster nodes/);
    expect(a.calls.at(-1)).toBe('POST api/auth/logout');
  });

  it('missing admin variables reject before any request, naming the variable only', async () => {
    const a = admin();
    await expect(sweep({ env: {}, lib: LIB, user: 'xpl', windows, fetch: a.fetch })).rejects.toThrow('QA_LIBRARY_ADMINISTRATOR_USER missing or empty in .env');
    expect(a.calls).toEqual([]);
  });
});
