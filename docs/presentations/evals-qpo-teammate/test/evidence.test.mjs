import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import {
  initJudgeEvidence,
  JUDGE_METHOD_NOTE,
  JUDGE_SOURCE_PATH,
} from '../src/evidence.js';

const fixture = JSON.parse(await readFile(
  new URL('./fixtures/s4-repeat-r3-3-pairs.json', import.meta.url),
));
const realHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');

const makeDocument = ({ agreement = '43 / 53 = 81.13%' } = {}) => new JSDOM(`<!doctype html>
  <section data-judge-evidence>
    <span data-judge-status>Derived, non-official</span>
    <dd data-judge-metric="agreement">${agreement}</dd>
    <dd data-judge-metric="wilson">68.64%–89.41%</dd>
    <dd data-judge-metric="kappa">κ ≈ 0.713</dd>
    <dd data-judge-metric="bootstrap">0.549–0.858</dd>
    <p data-judge-method>${JUDGE_METHOD_NOTE}</p>
    <p data-judge-warning hidden></p>
  </section>`).window.document;

describe('runtime judge evidence verification', () => {
  it('verifies the exact visible status in the real presentation HTML', async () => {
    const document = new JSDOM(realHtml).window.document;

    const verified = await initJudgeEvidence(document, async () => fixture);
    expect(verified).toEqual({ status: 'verified' });

    document.querySelector('[data-judge-status]').textContent = 'Official';
    const warning = await initJudgeEvidence(document, async () => fixture);
    expect(warning.status).toBe('warning');
    expect(document.querySelector('[data-judge-warning]').textContent)
      .toMatch(/data-integrity.*status/i);
  });

  it('independently verifies and renders the digest-bound fixture', async () => {
    const document = makeDocument();

    const result = await initJudgeEvidence(document, async () => fixture);

    expect(result).toEqual({ status: 'verified' });
    expect(document.querySelector('[data-judge-evidence]').dataset.integrity).toBe('verified');
    expect(document.querySelector('[data-judge-status]').textContent).toBe('Derived, non-official');
    expect(document.querySelector('[data-judge-method]').textContent).toBe(JUDGE_METHOD_NOTE);
    expect(fixture.source_path).toBe(JUDGE_SOURCE_PATH);
    expect([...document.querySelectorAll('[data-judge-metric]')].map(({ textContent }) => textContent))
      .toEqual([
        '43 / 53 = 81.13%',
        '68.64%–89.41%',
        'κ ≈ 0.713',
        '0.549–0.858',
      ]);
    expect(document.querySelector('[data-judge-warning]').hidden).toBe(true);
  });

  it('warns inline instead of silently replacing a stale rounded fallback', async () => {
    const document = makeDocument({ agreement: '43 / 53 = 80.00%' });

    const result = await initJudgeEvidence(document, async () => fixture);

    expect(result.status).toBe('warning');
    expect(document.querySelector('[data-judge-evidence]').dataset.integrity).toBe('warning');
    expect(document.querySelector('[data-judge-warning]').hidden).toBe(false);
    expect(document.querySelector('[data-judge-warning]').textContent).toMatch(/data-integrity.*rounding mismatch/i);
    expect(document.querySelector('[data-judge-metric="agreement"]').textContent)
      .toBe('43 / 53 = 80.00%');
  });

  it('warns inline when the local fixture cannot be loaded', async () => {
    const document = makeDocument();

    const result = await initJudgeEvidence(document, async () => {
      throw new Error('fixture unavailable');
    });

    expect(result.status).toBe('warning');
    expect(document.querySelector('[data-judge-warning]').textContent)
      .toMatch(/data-integrity.*fixture unavailable/i);
  });

  it('warns inline when fixture identity diverges from the bound source', async () => {
    const document = makeDocument();
    const divergentFixture = { ...fixture, source_sha256: 'divergent-digest' };

    const result = await initJudgeEvidence(document, async () => divergentFixture);

    expect(result.status).toBe('warning');
    expect(document.querySelector('[data-judge-evidence]').dataset.integrity).toBe('warning');
    expect(document.querySelector('[data-judge-warning]').textContent)
      .toMatch(/data-integrity.*fixture source identity mismatch/i);
    expect(document.querySelector('[data-judge-metric="agreement"]').textContent)
      .toBe('43 / 53 = 81.13%');
  });

  it('warns inline when calculation rejects invalid fixture pairs', async () => {
    const document = makeDocument();
    const invalidFixture = { ...fixture, pairs: [] };

    const result = await initJudgeEvidence(document, async () => invalidFixture);

    expect(result.status).toBe('warning');
    expect(document.querySelector('[data-judge-evidence]').dataset.integrity).toBe('warning');
    expect(document.querySelector('[data-judge-warning]').textContent)
      .toMatch(/data-integrity.*pairs must be a non-empty array/i);
    expect(document.querySelector('[data-judge-metric="agreement"]').textContent)
      .toBe('43 / 53 = 81.13%');
  });
});
