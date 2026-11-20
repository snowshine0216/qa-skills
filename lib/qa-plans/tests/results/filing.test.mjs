import { expect, it } from 'vitest';
import { parseFiling } from '../../results/filing.mjs';

it.each([
  ['not filed: false alarm (the grid was still loading)', 'false-alarm', 'the grid was still loading'],
  ['Not Filed: False Alarm (stale cache)', 'false-alarm', 'stale cache'],
  ['not filed: by design (AC-4 of BCIN-9416)', 'by-design', 'AC-4 of BCIN-9416'],
  ['owner decides (no spec for empty folders)', 'owner-decides', 'no spec for empty folders'],
  ['open (retry in a fresh session)', 'open', 'retry in a fresh session'],
  ['owner decides', 'owner-decides', ''],
  ['owner decides ()', 'owner-decides', ''],
])('reads "%s" as %s', (value, state, text) => {
  expect(parseFiling(value)).toEqual({ state, text });
});

it.each(['pending', 'filed later', 'opened (x)', 'not filed (no time)', 'false alarm (x)'])('reads the unknown value "%s" as state null', value => {
  expect(parseFiling(value)).toEqual({ state: null, text: value });
});

it.each([null, undefined, '', '   '])('returns null for the empty value %j', value => {
  expect(parseFiling(value)).toBeNull();
});
