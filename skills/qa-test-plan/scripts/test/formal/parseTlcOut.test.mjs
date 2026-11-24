// parseTlcOut on real captured TLC output (base, B3, c1 and c1's holding variant), plus truncated and missing input.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTlcOut } from '../../lib/formal/parseTlcOut.mjs';

const fixture = name => readFileSync(new URL(`fixtures/tlc/${name}/tlc.out`, import.meta.url), 'utf8');

describe('parseTlcOut', () => {
  it('reads the counts of the base run', () => {
    expect(parseTlcOut(fixture('base'))).toEqual({ statesGenerated: 36, distinctStates: 23, depth: 4, reason: null });
  });

  it('reads the counts of the B3 run', () => {
    expect(parseTlcOut(fixture('b3'))).toEqual({ statesGenerated: 37, distinctStates: 24, depth: 4, reason: null });
  });

  it('reads the counts of the c1 run where feature rules break', () => {
    expect(parseTlcOut(fixture('c1'))).toEqual({ statesGenerated: 87, distinctStates: 64, depth: 4, reason: null });
  });

  it('takes the final count, not a Progress line, on a long run', () => {
    expect(parseTlcOut(fixture('c1-holds'))).toEqual({
      statesGenerated: 3055977, distinctStates: 1125548, depth: 35, reason: null,
    });
  });

  it('gives null counts with a reason on a truncated tlc.out, never a guess', () => {
    const text = fixture('c1-holds');
    const truncated = text.slice(0, text.indexOf('Model checking completed'));
    expect(parseTlcOut(truncated)).toEqual({
      statesGenerated: null, distinctStates: null, depth: null, reason: 'tlc.out has no final state count',
    });
  });

  it('gives null counts with a reason when tlc.out is missing', () => {
    expect(parseTlcOut(null)).toEqual({
      statesGenerated: null, distinctStates: null, depth: null, reason: 'tlc.out is missing',
    });
  });

  it('accepts thousands separators in the final count', () => {
    const text = '1,234 states generated, 567 distinct states found, 0 states left on queue.\n';
    expect(parseTlcOut(text)).toMatchObject({ statesGenerated: 1234, distinctStates: 567, depth: null, reason: null });
  });
});
