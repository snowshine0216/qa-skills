import { describe, it, expect } from 'vitest';
import { ourConnections } from '../lib/connections.mjs';

const at = iso => Date.parse(iso);
const conn = (id, username, created) => ({ id, username, dateConnectionCreated: created });
const WINDOW = { start: at('2026-11-27T03:00:00Z'), end: at('2026-11-27T03:20:00Z') };

describe('ourConnections', () => {
  it('closes the user connections created inside one of our windows', () => {
    const connections = [conn('a', 'xpl', '2026-11-27T03:05:00.000+0000'), conn('b', 'xpl', '2026-11-27T02:00:00.000+0000')];
    expect(ourConnections({ connections, user: 'xpl', windows: [WINDOW] })).toEqual({ close: ['a'], kept: 1 });
  });
  it('widens each window by the slack', () => {
    const connections = [conn('a', 'xpl', '2026-11-27T02:59:57Z'), conn('b', 'xpl', '2026-11-27T03:20:04Z'), conn('c', 'xpl', '2026-11-27T02:59:50Z')];
    expect(ourConnections({ connections, user: 'xpl', windows: [WINDOW] }).close).toEqual(['a', 'b']);
    expect(ourConnections({ connections, user: 'xpl', windows: [WINDOW], slackMs: 0 }).close).toEqual([]);
  });
  it('never closes another user, whatever the time', () => {
    const connections = [conn('a', 'someone', '2026-11-27T03:05:00Z')];
    expect(ourConnections({ connections, user: 'xpl', windows: [WINDOW] })).toEqual({ close: [], kept: 0 });
  });
  it('matches the user name without case', () => {
    const connections = [conn('a', 'XPL', '2026-11-27T03:05:00Z')];
    expect(ourConnections({ connections, user: 'xpl', windows: [WINDOW] }).close).toEqual(['a']);
  });
  it('keeps a connection with an unreadable creation time', () => {
    const connections = [conn('a', 'xpl', 'not a date'), conn('b', 'xpl', undefined)];
    expect(ourConnections({ connections, user: 'xpl', windows: [WINDOW] })).toEqual({ close: [], kept: 2 });
  });
  it('accepts ISO strings as window bounds and several windows', () => {
    const windows = [{ start: '2026-11-27T01:00:00Z', end: '2026-11-27T01:10:00Z' }, WINDOW];
    const connections = [conn('a', 'xpl', '2026-11-27T01:05:00Z'), conn('b', 'xpl', '2026-11-27T03:10:00Z')];
    expect(ourConnections({ connections, user: 'xpl', windows }).close).toEqual(['a', 'b']);
  });
  it('closes nothing with no windows or no user', () => {
    const connections = [conn('a', 'xpl', '2026-11-27T03:05:00Z')];
    expect(ourConnections({ connections, user: 'xpl', windows: [] }).close).toEqual([]);
    expect(ourConnections({ connections, user: '', windows: [WINDOW] }).close).toEqual([]);
  });
  it('ignores a window without an end', () => {
    const connections = [conn('a', 'xpl', '2026-11-27T03:05:00Z')];
    expect(ourConnections({ connections, user: 'xpl', windows: [{ start: WINDOW.start }] }).close).toEqual([]);
  });
});
