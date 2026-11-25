// prefixSearch: bisecting for the longest accepted prefix of a rejected observed trace.
import { describe, expect, it } from 'vitest';
import { afterProbe, nextProbe, startSearch } from '../../lib/formal/prefixSearch.mjs';

// Runs the search against an oracle that accepts every prefix up to `longest` lines.
const search = (steps, longest) => {
  let state = startSearch(steps);
  const probes = [];
  for (let k = nextProbe(state); k !== null; k = nextProbe(state)) {
    probes.push(k);
    state = afterProbe(state, k, k <= longest);
  }
  return { result: state.lo, probes };
};

describe('prefix search', () => {
  it('starts knowing the empty prefix is accepted and the whole trace is not', () => {
    expect(startSearch(8)).toEqual({ lo: 0, hi: 8 });
  });

  it('finds the longest accepted prefix in log2 probes', () => {
    expect(search(8, 3)).toEqual({ result: 3, probes: [4, 2, 3] });
    expect(search(8, 7)).toEqual({ result: 7, probes: [4, 6, 7] });
  });

  it('finds 0 when even the first observation does not match the model start', () => {
    expect(search(5, 0).result).toBe(0);
  });

  it('needs no probe for a one-line trace', () => {
    expect(search(1, 0)).toEqual({ result: 0, probes: [] });
  });
});
