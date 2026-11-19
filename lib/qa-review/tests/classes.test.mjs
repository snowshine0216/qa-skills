import { describe, expect, it } from 'vitest';
import {
  BADGE_COLORS,
  CLASS_ORDER,
  CLASS_TOKENS,
  compareClasses,
  isClassToken,
  isKnownRef,
  renderClassCell,
} from '../classes.mjs';

describe('class tokens', () => {
  it('lists the six tokens in report order', () => {
    expect(CLASS_TOKENS).toEqual(['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'KNOWN', 'NOT ASSESSED']);
    expect(Object.isFrozen(CLASS_TOKENS)).toBe(true);
  });

  it('orders classes 1..6', () => {
    expect(CLASS_TOKENS.map((c) => CLASS_ORDER[c])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(['KNOWN', 'POSSIBLE PROD', 'ENV'].toSorted(compareClasses)).toEqual(['POSSIBLE PROD', 'ENV', 'KNOWN']);
  });

  it('rejects tokens outside the vocabulary', () => {
    expect(isClassToken('SCRIPT')).toBe(true);
    expect(isClassToken('Possible prod failure')).toBe(false);
    expect(isClassToken('PROD')).toBe(false);
  });

  it('pins the badge colors', () => {
    expect(BADGE_COLORS['POSSIBLE PROD']).toEqual({ fg: '#b3261e', bg: '#fdecea' });
    expect(BADGE_COLORS.SCRIPT).toEqual({ fg: '#1f5fbf', bg: '#e8f0fe' });
    expect(BADGE_COLORS.IMAGE).toEqual({ fg: '#b26a00', bg: '#fff4e0' });
    expect(BADGE_COLORS.ENV).toEqual({ fg: '#555', bg: '#eee' });
    expect(BADGE_COLORS.KNOWN).toEqual({ fg: '#2e7d32', bg: '#e8f5e9' });
    expect(BADGE_COLORS['NOT ASSESSED']).toEqual({ fg: '#777', bg: '#f3f3f3' });
    expect(Object.isFrozen(BADGE_COLORS.KNOWN)).toBe(true);
  });
});

describe('known refs', () => {
  it.each(['BCIN-10526', 'K-0007', 'DE1-42'])('accepts %s', (ref) => {
    expect(isKnownRef(ref)).toBe(true);
  });

  it.each(['K-7', 'k-0007', 'BCIN', 'BCIN-', '<ref>', '', null, 'K-00071'])('rejects %s', (ref) => {
    expect(isKnownRef(ref)).toBe(false);
  });

  it('rejects a ref that would put "prod" into a non-PROD cell', () => {
    expect(isKnownRef('PROD-1')).toBe(false);
    expect(isKnownRef('XPRODUCT-77')).toBe(false);
  });
});

describe('renderClassCell', () => {
  it('renders KNOWN with its ref', () => {
    expect(renderClassCell('KNOWN', 'BCIN-10526')).toBe('KNOWN (BCIN-10526)');
    expect(renderClassCell('KNOWN', 'K-0007')).toBe('KNOWN (K-0007)');
  });

  it('returns null for KNOWN without a valid ref and for unknown tokens', () => {
    expect(renderClassCell('KNOWN', null)).toBeNull();
    expect(renderClassCell('KNOWN', 'nope')).toBeNull();
    expect(renderClassCell('Possible prod failure', null)).toBeNull();
  });

  it('renders other tokens verbatim', () => {
    expect(renderClassCell('SCRIPT', null)).toBe('SCRIPT');
    expect(renderClassCell('NOT ASSESSED')).toBe('NOT ASSESSED');
  });

  it('never contains "prod" except for POSSIBLE PROD (bot contract rule 2)', () => {
    const refs = ['BCIN-10526', 'K-0007', 'PROD-1', 'PRODUCT-77', null];
    const cells = CLASS_TOKENS.filter((c) => c !== 'POSSIBLE PROD').flatMap((c) =>
      refs.map((r) => renderClassCell(c, r)),
    );
    expect(cells.filter((cell) => cell != null)).not.toHaveLength(0);
    expect(cells.filter((cell) => cell != null && /prod/i.test(cell))).toEqual([]);
  });
});
