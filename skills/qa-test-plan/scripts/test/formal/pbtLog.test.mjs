// parsePbtLog on a trimmed real Bombadil run.log (D6 M2; host and home replaced) and on small crafted logs.
// The counts were cross-checked against the D6 helper (measure/triage-log.mjs) on the same fixture.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePbtLog } from '../../lib/formal/pbtLog.mjs';

const m2 = readFileSync(new URL('fixtures/pbt/m2-run.txt', import.meta.url), 'utf8');

describe('parsePbtLog', () => {
  it('reads the M2 fixture: actions, violations with onsets, stop and clocks', () => {
    expect(parsePbtLog(m2)).toEqual({
      actions: { clicks: 430, inputs: 1 },
      violations: [
        { property: 'noConsoleErrors', count: 1, onsets: 1 },
        { property: 'INV_ERR_noServerErrorDialog', count: 17, onsets: 1 },
      ],
      stop: 'driver stalled',
      startedAtMs: Date.parse('2026-11-24T01:18:13.131Z'),
      endedAtMs: Date.parse('2026-11-24T01:26:38.387Z'),
      lastEventMs: 7 * 60000 + 25192,
    });
  });

  it('ends at start plus the last relative stamp when the only wall-clock lines come early (R6 run, 2026-11-25)', () => {
    const log = [
      '00:00.000 Waiting',
      '00:03.700 Clicking <div> (x: 1, y: 1)',
      '[2026-11-25T03:16:37.908Z WARN  bombadil_browser::browser::instrumentation] failed continuing request',
      '09:59.950 Clicking <div> (x: 2, y: 2)',
      '10:00.001 Waiting',
    ].join('\n');
    const startedAtMs = Date.parse('2026-11-25T03:16:37.908Z') - 3700;
    expect(parsePbtLog(log)).toMatchObject({ startedAtMs, endedAtMs: startedAtMs + 600001, lastEventMs: 600001 });
  });

  it('counts a new onset when a property breaks again more than 3 actions after its last violation', () => {
    const log = [
      '00:00.000 Clicking <div> (x: 1, y: 1)', 'P was violated:', '', 'as of 00:00.000, it should..., however at 00:00.000, v = "x"',
      '00:00.100 Clicking <div>', 'P was violated:', '00:00.200 Clicking <div>', '00:00.300 Typing "a"', '00:00.400 Pressing Tab',
      '00:00.500 Scrolling down', '00:00.600 Clicking <div>', 'P was violated:', 'Error: no actions available',
    ].join('\n');
    expect(parsePbtLog(log)).toMatchObject({
      actions: { clicks: 4, inputs: 1 }, violations: [{ property: 'P', count: 3, onsets: 2 }], stop: 'no actions available',
      startedAtMs: null, endedAtMs: null, lastEventMs: 600,
    });
  });

  it('reads the stop from "Test stopped after" when there is no error line, and null when there is none', () => {
    expect(parsePbtLog('00:01.000 Waiting\nTest stopped after the time limit, finding 0 violations!\n').stop).toBe('the time limit');
    expect(parsePbtLog('00:01.000 Waiting\n').stop).toBeNull();
  });

  it('keeps only the error class or the stopped phrase: cut at the first "{", "(", URL or ":" and capped at 80', () => {
    const stop = text => parsePbtLog(`00:01.000 Waiting\n${text}\n`).stop;
    expect(stop('Error: Navigation timeout of 30000 ms exceeded (waiting for {"sel":"#x"})')).toBe('Navigation timeout of 30000 ms exceeded');
    expect(stop('Error: TypeError: Cannot read properties of undefined')).toBe('TypeError');
    expect(stop('Error: request to https://u:p@host.example/x?token=abc failed')).toBe('request to');
    expect(stop('[2026-11-24T01:26:38.387Z ERROR bombadil::runner] driver stalled: no event for 60s, stopping')).toBe('driver stalled');
    expect(stop('[2026-11-24T01:26:38.387Z ERROR bombadil::runner] fetch https://host/x?cookie=1 failed')).toBe('fetch');
    expect(stop(`Error: ${'a'.repeat(200)}`)).toHaveLength(80);
    expect(stop('Error: {"password":"x"}')).toBeNull();
  });

  it('falls back to the file time for the end when the log has no wall clock', () => {
    const parsed = parsePbtLog('00:00.000 Clicking <div>\n00:00.179 Clicking <button>\n', { fileEndedAtMs: 1764000000000 });
    expect(parsed).toMatchObject({ endedAtMs: 1764000000000, startedAtMs: 1764000000000 - 179, lastEventMs: 179 });
  });

  it('gives empty counts for an empty log', () => {
    expect(parsePbtLog('')).toEqual({
      actions: { clicks: 0, inputs: 0 }, violations: [], stop: null, startedAtMs: null, endedAtMs: null, lastEventMs: null,
    });
  });
});
