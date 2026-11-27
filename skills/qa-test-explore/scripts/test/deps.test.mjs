// scripts/run/deps.mjs with the boundaries faked: the replay child (an injected exec) and the admin REST calls (an
// injected fetch, as monitors.test.mjs does). Real temp dirs; no network, no browser.
import { describe, it, expect } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { replayClass } from '../run/deps.mjs';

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

  it('a child that exits non-zero keeps the label it wrote', async () => {
    const { opts, env } = setUpReplay(null);
    const exec = async () => { throw Object.assign(new Error('exit 2'), { code: 2, killed: false }); };
    expect((await replayClass({ ...opts, timeoutMinutes: 12 }, { ...env, exec })).label).toBe('INCONCLUSIVE');
  });
});
