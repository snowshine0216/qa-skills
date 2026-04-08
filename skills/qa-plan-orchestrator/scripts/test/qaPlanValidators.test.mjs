import { describe, it, expect } from 'vitest';
import {
  validateReviewDelta,
  validatePhase5aAcceptanceGate,
  validateCheckpointDelta,
} from '../lib/qaPlanValidators.mjs';

// Minimal valid review_delta content with controllable advisory section.
function makeReviewDelta({ advisorySection = '', blockingSection = '- none', verdict = 'accept' } = {}) {
  return [
    '## Blocking Findings Resolution',
    blockingSection,
    '',
    '## Advisory Findings Resolution',
    advisorySection,
    '',
    '## Verdict After Refactor',
    `- ${verdict}`,
  ].join('\n');
}

// Minimal valid review_delta using the old non-blocking heading.
function makeReviewDeltaOldHeading({ advisorySection = '', verdict = 'accept' } = {}) {
  return [
    '## Blocking Findings Resolution',
    '- none',
    '',
    '## Non-Blocking Findings Resolution',
    advisorySection,
    '',
    '## Verdict After Refactor',
    `- ${verdict}`,
  ].join('\n');
}

// Minimal valid review_notes with controllable advisory findings section.
function makeReviewNotes({ advisoryFindings = '' } = {}) {
  return [
    '## Coverage Preservation Audit',
    '',
    '## Advisory Findings',
    advisoryFindings,
  ].join('\n');
}

// Minimal valid checkpoint_delta content with controllable advisory section.
function makeCheckpointDelta({ advisorySection = '', blockingSection = '- none', disposition = 'accept' } = {}) {
  return [
    '## Blocking Checkpoint Resolution',
    blockingSection,
    '',
    '## Advisory Checkpoint Resolution',
    advisorySection,
    '',
    '## Final Disposition',
    `- ${disposition}`,
  ].join('\n');
}

// ─── validateReviewDelta: advisory findings ────────────────────────────────

describe('validateReviewDelta — advisory findings', () => {
  it('passes when advisory section has a resolved row', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-1 | Added error recovery scenarios | resolved',
    });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('passes when advisory section has an acknowledged row', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-1 | No draft change needed; backend-only scope | acknowledged',
    });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('passes when advisory section has an accepted-risk row', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-2 | i18n advisory inapplicable to backend feature | accepted-risk',
    });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('passes when advisory section has explicit none marker', () => {
    const content = makeReviewDelta({ advisorySection: '- none' });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('fails when advisory section is absent (no marker)', () => {
    // Build delta without the advisory section at all
    const content = [
      '## Blocking Findings Resolution',
      '- none',
      '',
      '## Verdict After Refactor',
      '- accept',
    ].join('\n');
    const { ok, failures } = validateReviewDelta(content);
    expect(ok).toBe(false);
    expect(failures.some((f) => f.includes('Advisory Findings Resolution'))).toBe(true);
  });

  it('fails when advisory row has open status', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-1 | Not yet addressed | open',
    });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok).toBe(false);
    expect(failures.some((f) => f.includes('non-terminal status: open'))).toBe(true);
  });

  it('fails when advisory row has deferred status', () => {
    const content = makeReviewDelta({
      advisorySection: '- AF-2 | Pushed to next sprint | deferred',
    });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok).toBe(false);
    expect(failures.some((f) => f.includes('non-terminal status: deferred'))).toBe(true);
  });

  it('passes when old heading ## Non-Blocking Findings Resolution is used (backward compat)', () => {
    const content = makeReviewDeltaOldHeading({
      advisorySection: '- AF-1 | Addressed in refactor | resolved',
    });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('passes when advisory section has mix of resolved and acknowledged rows', () => {
    const content = makeReviewDelta({
      advisorySection: [
        '- AF-1 | Added scenario | resolved',
        '- AF-2 | Not applicable to this flow; acknowledged | acknowledged',
      ].join('\n'),
    });
    const { ok, failures } = validateReviewDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });
});

// ─── validatePhase5aAcceptanceGate: advisory gate ─────────────────────────

describe('validatePhase5aAcceptanceGate — advisory gate', () => {
  it('fails when accept verdict and AF-1 has no resolution entry', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: '### AF-1 - Coverage gap in error handling\nSome description.',
    });
    const reviewDelta = makeReviewDelta({
      advisorySection: '- none',
      verdict: 'accept',
    });
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta);
    expect(ok).toBe(false);
    expect(failures.some((f) => f.includes('AF-1') && f.includes('advisory findings remain unresolved'))).toBe(true);
  });

  it('passes when accept verdict and all advisory findings have terminal-status entries', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: [
        '### AF-1 - Coverage gap in error handling',
        'Description.',
        '',
        '### AF-2 - i18n advisory',
        'Description.',
      ].join('\n'),
    });
    const reviewDelta = makeReviewDelta({
      advisorySection: [
        '- AF-1 | Added error recovery scenario | resolved',
        '- AF-2 | Inapplicable to backend-only change | accepted-risk',
      ].join('\n'),
      verdict: 'accept',
    });
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('passes when return phase5a verdict and advisories are unresolved (gate only fires on accept)', () => {
    const reviewNotes = makeReviewNotes({
      advisoryFindings: '### AF-1 - Some finding\nDescription.',
    });
    const reviewDelta = makeReviewDelta({
      advisorySection: '- none',
      verdict: 'return phase5a',
    });
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('passes when review_notes has no ## Advisory Findings section', () => {
    const reviewNotes = '## Coverage Preservation Audit\n\n## Section Review Checklist\n';
    const reviewDelta = makeReviewDelta({ advisorySection: '- none', verdict: 'accept' });
    const { ok, failures } = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta);
    expect(ok, failures.join('\n')).toBe(true);
  });
});

// ─── validateCheckpointDelta: advisory checkpoints ────────────────────────

describe('validateCheckpointDelta — advisory checkpoints', () => {
  it('fails when ## Advisory Checkpoint Resolution is absent (no marker)', () => {
    const content = [
      '## Blocking Checkpoint Resolution',
      '- none',
      '',
      '## Final Disposition',
      '- accept',
    ].join('\n');
    const { ok, failures } = validateCheckpointDelta(content);
    expect(ok).toBe(false);
    expect(failures.some((f) => f.includes('Advisory Checkpoint Resolution'))).toBe(true);
  });

  it('fails when advisory checkpoint row has open status', () => {
    const content = makeCheckpointDelta({
      advisorySection: '- AC-1 | Not yet addressed | open',
    });
    const { ok, failures } = validateCheckpointDelta(content);
    expect(ok).toBe(false);
    expect(failures.some((f) => f.includes('non-terminal status: open'))).toBe(true);
  });

  it('passes when all advisory checkpoint rows have terminal statuses', () => {
    const content = makeCheckpointDelta({
      advisorySection: [
        '- AC-1 | Addressed in refactor | resolved',
        '- AC-2 | No action required; backend-only | acknowledged',
      ].join('\n'),
    });
    const { ok, failures } = validateCheckpointDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });

  it('passes when advisory checkpoint section has explicit none marker', () => {
    const content = makeCheckpointDelta({ advisorySection: '- none' });
    const { ok, failures } = validateCheckpointDelta(content);
    expect(ok, failures.join('\n')).toBe(true);
  });
});

// ─── latent double-error bug fix ──────────────────────────────────────────

describe('validateReviewDelta — latent double-error bug fix', () => {
  it('produces exactly one failure per blocking finding with a bad status', () => {
    const content = makeReviewDelta({
      advisorySection: '- none',
      blockingSection: '- BF-1 | scenario-001 | Missing error gate | Prevents test | partially_resolved',
    });
    const { failures } = validateReviewDelta(content);
    const blockingFailures = failures.filter((f) => f.includes('partially_resolved'));
    expect(blockingFailures).toHaveLength(1);
  });
});
