// The pure helpers of pbt-summary.mjs: verdict flags and the summary folder.
import { describe, expect, it } from 'vitest';
import { parsePairs, parseReplay, summaryDir, unknownProperties } from '../../lib/formal/pbtCli.mjs';
import { TRIAGE } from '../../lib/formal/schemas.mjs';

describe('parsePairs', () => {
  it('reads repeated <property>=<verdict> flags', () => {
    expect(parsePairs(['INV_A=lead', 'noConsoleErrors=noise'], TRIAGE, '--triage'))
      .toEqual({ map: { INV_A: 'lead', noConsoleErrors: 'noise' }, problems: [] });
  });

  it('reports a bad value, a bad property and a missing =', () => {
    expect(parsePairs(['INV_A=bug', 'a b=lead', 'INV_C'], TRIAGE, '--triage').problems).toEqual([
      '--triage INV_A=bug: the value must be real, noise, tool, lead or untriaged',
      '--triage a b=lead: expected <property>=<value>',
      '--triage INV_C: expected <property>=<value>',
    ]);
  });

  it('maps true and false for --user-visible', () => {
    expect(parsePairs(['INV_A=false'], ['true', 'false'], '--user-visible', v => v === 'true').map).toEqual({ INV_A: false });
  });
});

describe('parseReplay', () => {
  it('reads <attempts>/<reproduced>', () => {
    expect(parseReplay('3/0')).toEqual({ replay: { attempts: 3, reproduced: 0 }, problem: null });
    expect(parseReplay(undefined)).toEqual({ replay: null, problem: null });
  });

  it('rejects a reproduced count above the attempts and a bad form', () => {
    expect(parseReplay('1/2').problem).toBe('--replay 1/2: reproduced cannot exceed attempts');
    expect(parseReplay('three').problem).toBe('--replay three: expected <attempts>/<reproduced>, such as 3/0');
  });
});

describe('unknownProperties', () => {
  it('names a verdict flag for a property the run never violated', () => {
    expect(unknownProperties({ triage: { INV_A: 'lead', INV_X: 'tool' }, userVisible: { INV_Y: false } }, ['INV_A']))
      .toEqual(['--triage INV_X: the run has no violation of INV_X', '--user-visible INV_Y: the run has no violation of INV_Y']);
  });
});

describe('summaryDir', () => {
  const mainRoot = '/main';
  it('defaults to <main>/output/qa-formal/pbt/<UTC stamp>-<target>', () => {
    expect(summaryDir({ mainRoot, runDir: '/elsewhere/M2', startedAt: '2026-11-24T01:18:13.131Z', target: 'RPT M2?x=1' }))
      .toBe('/main/output/qa-formal/pbt/20261124T011813Z-RPT-M2-x-1');
  });

  it('writes into a run folder that is already under the pbt output', () => {
    expect(summaryDir({ mainRoot, runDir: '/main/output/qa-formal/pbt/20261124T011813Z-RPT', startedAt: null, target: 'RPT' }))
      .toBe('/main/output/qa-formal/pbt/20261124T011813Z-RPT');
  });

  it('takes --out over both', () => {
    expect(summaryDir({ mainRoot, runDir: '/r', out: '/o', startedAt: null, target: 't' })).toBe('/o');
  });
});
