import { describe, it, expect } from 'vitest';
import { envConfigFor, gateResult, scanHits } from '../lib/runHelpers.mjs';

describe('gateResult', () => {
  it('reads an allowed bypass with its privilege numbers', () => {
    const out = 'ALLOWED-BYPASS QA_X (bxu): 16 Bypass all object security access checks; 61 Bypass schema objects security access checks; reason: r\naccount gate: PASS\n';
    expect(gateResult(0, out)).toEqual({ ok: true, gate: 'allowed-bypass', bypass: [16, 61], text: 'account gate: PASS' });
  });
  it('reads a plain pass', () => {
    expect(gateResult(0, 'PASS QA_X (u)\naccount gate: PASS\n')).toEqual({ ok: true, gate: 'pass', bypass: [], text: 'account gate: PASS' });
  });
  it('fails on a non-zero exit, with the last line as the reason', () => {
    expect(gateResult(2, 'REJECT QA_X\naccount gate: FAIL. Do not start the run.\n')).toMatchObject({ ok: false, text: 'account gate: FAIL. Do not start the run.' });
  });
});

describe('scanHits', () => {
  it('counts each secret found, and ignores empty or short ones', () => {
    expect(scanHits('a pw-one b pw-one', ['pw-one', '', 'ab'])).toBe(1);
    expect(scanHits('nothing here', ['pw-one'])).toBe(0);
  });
});

describe('envConfigFor', () => {
  const config = { 'tec-l-1183620': { app: '6B59ABCDB05047AB8692F7C756A46ADA', bypass: { reason: 'ADR 0061 decision 7' } } };
  it('gives the report-mode app and the bypass reason of a known environment', () => {
    expect(envConfigFor(config, 'tec-l-1183620')).toEqual({ app: '6B59ABCDB05047AB8692F7C756A46ADA', bypassReason: 'ADR 0061 decision 7', problems: [] });
  });
  it('refuses an environment with no report-mode app', () => {
    expect(envConfigFor(config, 'tec-l-9').problems).toEqual(['no report-mode app for tec-l-9 in config/environments.json (create one with the owner first)']);
  });
});
