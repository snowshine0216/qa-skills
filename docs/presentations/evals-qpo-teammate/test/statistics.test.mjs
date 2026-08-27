import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  agreementRate,
  bootstrapKappaInterval,
  cohenKappa,
  wilsonInterval,
} from '../src/statistics.js';

const fixture = JSON.parse(await readFile(
  new URL('./fixtures/s4-repeat-r3-3-pairs.json', import.meta.url),
));
const { pairs } = fixture;
const immutableSourcePath = 'skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/campaigns/presentation-statistics-v1/frozen-inputs/BCIN-8194/s4-repeat-r3-3/source/semantic_comparison.json';
const receiptPath = 'skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/campaigns/presentation-statistics-v1/frozen-inputs/BCIN-8194/s4-repeat-r3-3/ledger/semantic_comparison_receipt.json';

describe('derived judge statistics', () => {
  it('uses the complete, hash-verified source projection', async () => {
    const [source, receipt] = await Promise.all([
      readFile(new URL(`../../../../${immutableSourcePath}`, import.meta.url)),
      readFile(new URL(`../../../../${receiptPath}`, import.meta.url)),
    ]);
    const comparison = JSON.parse(source);
    const comparisonReceipt = JSON.parse(receipt);
    const projectedRows = comparison.rows.map((row) => ({
      id: row.reference_id,
      expected: row.evaluator_1,
      observed: row.evaluator_2,
    }));

    expect(pairs).toHaveLength(53);
    expect(fixture.source_path).toBe('output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/runs/s4-repeat-r3-3/semantic_comparison.json');
    expect(fixture.immutable_source_path).toBe(immutableSourcePath);
    expect(fixture.receipt_path).toBe(receiptPath);
    expect(fixture.projection).toEqual({
      id: 'reference_id',
      expected: 'evaluator_1',
      observed: 'evaluator_2',
    });
    expect(createHash('sha256').update(source).digest('hex')).toBe(fixture.source_sha256);
    expect(createHash('sha256').update(receipt).digest('hex')).toBe(fixture.receipt_sha256);
    expect(comparisonReceipt.comparison_sha256).toBe(fixture.source_sha256);
    expect(pairs).toEqual(projectedRows);
  });

  it('calculates the fixture agreement and Wilson interval', () => {
    const agreement = agreementRate(pairs);
    const interval = wilsonInterval(agreement.agreements, agreement.total);

    expect(agreement).toMatchObject({ agreements: 43, total: 53 });
    expect(agreement.rate).toBeCloseTo(0.8113207547, 10);
    expect(interval.lower).toBeCloseTo(0.6864, 4);
    expect(interval.upper).toBeCloseTo(0.8941, 4);
  });

  it('calculates unweighted four-class Cohen kappa', () => {
    const result = cohenKappa(pairs);

    expect(result.kappa).toBeCloseTo(0.7128927411, 10);
    expect(result.observedAgreement).toBeCloseTo(0.8113207547, 10);
    expect(result.expectedAgreement).toBeCloseTo(0.3428266287, 10);
    expect(result.labels).toEqual(['full', 'missing', 'partial', 'skipped']);
  });

  it('calculates a reproducible paired bootstrap kappa interval', () => {
    const result = bootstrapKappaInterval(pairs, {
      iterations: 20_000,
      seed: 0x12345678,
      lowerQuantile: 0.025,
      upperQuantile: 0.975,
    });

    expect(result.lower).toBeCloseTo(0.5488232349, 10);
    expect(result.upper).toBeCloseTo(0.8577563070, 10);
    expect(result).toMatchObject({ iterations: 20_000, seed: 0x12345678 });
  });

  it('validates invalid and degenerate input', () => {
    expect(() => agreementRate([])).toThrow(/non-empty/i);
    expect(() => cohenKappa([{ expected: 'full' }])).toThrow(/observed/i);
    expect(() => wilsonInterval(3, 2)).toThrow(/successes/i);
    expect(() => bootstrapKappaInterval(pairs, { iterations: 0 })).toThrow(/iterations/i);
    expect(cohenKappa([
      { id: 'one', expected: 'full', observed: 'full' },
      { id: 'two', expected: 'full', observed: 'full' },
    ])).toMatchObject({ kappa: 1, expectedAgreement: 1 });
  });

  it('counts labels that collide with Object prototype properties', () => {
    const result = cohenKappa([
      { id: 'one', expected: '__proto__', observed: '__proto__' },
      { id: 'two', expected: 'constructor', observed: 'constructor' },
      { id: 'three', expected: 'toString', observed: 'toString' },
    ]);

    expect(result).toMatchObject({
      agreements: 3,
      total: 3,
      observedAgreement: 1,
      expectedAgreement: 1 / 3,
      kappa: 1,
    });
    expect(result.labels).toEqual(['__proto__', 'constructor', 'toString']);
  });

  it('rejects coercible bootstrap quantiles', () => {
    const validOptions = { iterations: 1, seed: 1, lowerQuantile: 0, upperQuantile: 1 };

    expect(() => bootstrapKappaInterval(pairs, { ...validOptions, lowerQuantile: null }))
      .toThrow(/lowerQuantile/i);
    expect(() => bootstrapKappaInterval(pairs, { ...validOptions, upperQuantile: '1' }))
      .toThrow(/upperQuantile/i);
  });

  it('does not mutate inputs and freezes result objects', () => {
    const originalPairs = structuredClone(pairs);
    const options = { iterations: 10, seed: 4, lowerQuantile: 0.1, upperQuantile: 0.9 };
    const originalOptions = structuredClone(options);
    const results = [
      agreementRate(pairs),
      wilsonInterval(43, 53),
      cohenKappa(pairs),
      bootstrapKappaInterval(pairs, options),
    ];

    expect(pairs).toEqual(originalPairs);
    expect(options).toEqual(originalOptions);
    results.forEach((result) => expect(Object.isFrozen(result)).toBe(true));
  });
});
