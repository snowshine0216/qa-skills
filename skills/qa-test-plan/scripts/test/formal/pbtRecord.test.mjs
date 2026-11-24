// formal-pbt-run/v1: one Bombadil run, from its parsed run.log plus the human verdicts passed as flags.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePbtLog } from '../../lib/formal/pbtLog.mjs';
import { buildPbtRun, validatePbtRun } from '../../lib/formal/pbtRecord.mjs';

const log = parsePbtLog(readFileSync(new URL('fixtures/pbt/m2-run.txt', import.meta.url), 'utf8'));
const base = { surface: 'report-editor', target: 'RPT_BOMBADIL_M2_20261124', featureKey: null, log, home: '/Users/someone' };

describe('buildPbtRun', () => {
  it('builds the M2 record with its verdicts: untriaged unless a flag says otherwise', () => {
    const record = buildPbtRun({ ...base, triage: { INV_ERR_noServerErrorDialog: 'lead' }, replay: { attempts: 3, reproduced: 0 }, verdict: 'lead' });
    expect(record).toEqual({
      schema: 'formal-pbt-run/v1',
      surface: 'report-editor', target: 'RPT_BOMBADIL_M2_20261124', featureKey: null,
      startedAt: '2026-11-24T01:18:13.131Z', endedAt: '2026-11-24T01:26:38.387Z', wallMs: 505256, stop: 'driver stalled',
      actions: { clicks: 430, inputs: 1 },
      violations: [
        { property: 'noConsoleErrors', userVisible: false, onsets: 1, triage: 'untriaged' },
        { property: 'INV_ERR_noServerErrorDialog', userVisible: true, onsets: 1, triage: 'lead' },
      ],
      replay: { attempts: 3, reproduced: 0 },
      verdict: 'lead',
    });
    expect(Object.isFrozen(record)).toBe(true);
    expect(validatePbtRun(record)).toEqual([]);
  });

  it('defaults to no replay and an untriaged run, and takes a userVisible override', () => {
    const record = buildPbtRun({ ...base, userVisible: { INV_ERR_noServerErrorDialog: false } });
    expect(record).toMatchObject({ replay: null, verdict: 'untriaged' });
    expect(record.violations.map(v => v.userVisible)).toEqual([false, false]);
  });

  it('scrubs the free-text fields: target, featureKey and stop', () => {
    const record = buildPbtRun({
      ...base, target: 'https://host.example/app/r?token=abc123', featureKey: 'BCIN-1 password=hunter2',
      log: { ...log, stop: 'navigation to /Users/someone/x?cookie=1 failed' },
    });
    const text = JSON.stringify(record);
    for (const secret of ['abc123', 'hunter2', '/Users/someone', 'cookie=1']) expect(text).not.toContain(secret);
  });

  it('keeps the stop to its allow-list even when the log was not parsed by parsePbtLog', () => {
    const record = buildPbtRun({ ...base, log: { ...log, stop: 'driver stalled (auth {"JSESSIONID":"abc"}) at https://u:p@h/x' } });
    expect(record.stop).toBe('driver stalled');
  });
});

describe('validatePbtRun', () => {
  const good = buildPbtRun(base);
  it('rejects a bad triage, a replay that reproduced more than it tried, and zero clicks standing in for unknown', () => {
    expect(validatePbtRun({ ...good, violations: [{ ...good.violations[0], triage: 'bug' }] })).toEqual(['violations has a bad entry']);
    expect(validatePbtRun({ ...good, replay: { attempts: 1, reproduced: 2 } })).toEqual(['replay must be { attempts, reproduced <= attempts } or null']);
    expect(validatePbtRun({ ...good, actions: { clicks: -1, inputs: 0 } })).toEqual(['actions must be { clicks, inputs } counts']);
    expect(validatePbtRun({ ...good, verdict: 'maybe' })).toEqual(['verdict must be real, noise, tool, lead or untriaged']);
  });
});
