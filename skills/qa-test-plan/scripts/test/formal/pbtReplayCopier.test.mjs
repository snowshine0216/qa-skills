// pbt/replay-copier.mjs: the --fresh-copy REST session of replay-window.mjs (review F9). Its login window goes to
// <out>/reduce-sessions.jsonl like every replay session's, so qa-test-explore's connection sweep closes its connection.
// The REST login and copy are stand-ins; the session log goes to a real temp dir.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendSessionLine, freshCopier } from '../../../../../docs/plans/2026-11-25-formal-integration/pbt/replay-copier.mjs';
import { sessionWindows } from '../../../../qa-test-explore/scripts/lib/replayArgs.mjs';

const ticks = (...values) => { const left = [...values]; return () => left.shift(); };

describe('freshCopier', () => {
  it('records its login window, then names each copy <prefix>_<n> and logs out on close', async () => {
    const lines = []; const copies = []; const out = [];
    const session = { logout: async () => out.push('logout') };
    const copier = await freshCopier({ prefix: 'XPL_r1', login: async () => session, copy: async ({ session: s, name }) => { copies.push([s === session, name]); return { id: `ID${copies.length}` }; },
      clock: ticks(1000, 1800), record: line => lines.push(line) });
    expect(lines).toEqual([{ phase: 'copier', login: { start: 1000, end: 1800 } }]);
    expect([await copier.next(), await copier.next()]).toEqual(['ID1', 'ID2']);
    expect(copies).toEqual([[true, 'XPL_r1_1'], [true, 'XPL_r1_2']]);
    await copier.close();
    expect(out).toEqual(['logout']);
  });

  it('records the window even when the login fails', async () => {
    const lines = [];
    await expect(freshCopier({ prefix: 'p', login: async () => { throw new Error('login failed: HTTP 401'); }, copy: async () => ({}), clock: ticks(5, 9), record: l => lines.push(l) }))
      .rejects.toThrow('login failed: HTTP 401');
    expect(lines).toEqual([{ phase: 'copier', login: { start: 5, end: 9 } }]);
  });
});

describe('appendSessionLine', () => {
  it('appends to <out>/reduce-sessions.jsonl in the format qa-test-explore reads the windows from', () => {
    const out = mkdtempSync(join(tmpdir(), 'replay-copier-'));
    appendSessionLine(out, { phase: 'gate', session: 1, login: { start: 1, end: 2 } });
    appendSessionLine(out, { phase: 'copier', login: { start: 1000, end: 1800 } });
    const lines = readFileSync(join(out, 'reduce-sessions.jsonl'), 'utf8').trim().split('\n');
    expect(sessionWindows(lines)).toEqual([{ start: 1, end: 2 }, { start: 1000, end: 1800 }]);
  });
});
