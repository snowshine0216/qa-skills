import { describe, it, expect } from 'vitest';
import { findDuplicatePattern } from '../dedup.mjs';

const existing = [
  {
    id: 'non-determinism/value-swap-flip',
    error_signatures: ['getGridCellTextByPos', "Expected '$", 'flips between'],
  },
  {
    id: 'dnd/move-target-out-of-bounds',
    error_signatures: ['move target out of bounds', 'WebDriver actions'],
  },
];

describe('findDuplicatePattern', () => {
  it('returns null when overlap < threshold', () => {
    const dup = findDuplicatePattern(['totally unrelated signature'], existing, 0.6);
    expect(dup).toBeNull();
  });

  it('returns the matching pattern when overlap ≥ threshold', () => {
    // 2 of 3 sigs from value-swap-flip overlap → 0.667 ≥ 0.6
    const dup = findDuplicatePattern(
      ['getGridCellTextByPos', "Expected '$", 'something else'],
      existing,
      0.6
    );
    expect(dup?.id).toBe('non-determinism/value-swap-flip');
  });

  it('returns the highest-scoring pattern when multiple match', () => {
    const candidate = ['getGridCellTextByPos', "Expected '$", 'flips between', 'move target out of bounds'];
    // value-swap-flip: 3/3 = 1.0 ; dnd: 1/2 = 0.5 ; threshold 0.4 → both pass; expect higher
    const dup = findDuplicatePattern(candidate, existing, 0.4);
    expect(dup?.id).toBe('non-determinism/value-swap-flip');
  });

  it('uses overlap denominated by the existing pattern (not the candidate)', () => {
    // candidate has 1 sig; existing value-swap-flip has 3 sigs; overlap = 1/3 ≈ 0.333
    const dup = findDuplicatePattern(['getGridCellTextByPos'], existing, 0.5);
    expect(dup).toBeNull(); // 0.333 < 0.5
  });

  it('returns null when existing list is empty', () => {
    const dup = findDuplicatePattern(['anything'], [], 0.6);
    expect(dup).toBeNull();
  });
});
