import { describe, expect, it } from 'vitest';
import { validateDecision } from '../decision.mjs';

const ruleDecision = (over = {}) => ({
  class: 'ENV',
  knownRef: null,
  decidedBy: 'rule:R-ENV-TRIGGER',
  prior: null,
  rulesFired: ['R-ENV-TRIGGER'],
  llm: null,
  guardrails: [],
  handTo: null,
  couldBeProduct: false,
  doubt: null,
  versions: { pack: '1a2b3c4d', judge: null, synth: null, model: null },
  decidedAt: '2026-11-20T01:32:10Z',
  ...over,
});

const llmDecision = (over = {}) =>
  ruleDecision({
    class: 'POSSIBLE PROD',
    decidedBy: 'llm:LibraryHomePage_WDIO#812:9f3c2a1b',
    prior: 'POSSIBLE PROD',
    rulesFired: ['R-SERVER-ERR'],
    llm: { class: 'POSSIBLE PROD', confidence: 'high', rationale: 'error dialog on every attempt', productCorrect: null, scriptReason: null },
    handTo: 'qa-test',
    couldBeProduct: true,
    versions: { pack: '1a2b3c4d', judge: '5e6f7a8b', synth: '9c0d1e2f', model: 'claude-opus' },
    ...over,
  });

describe('validateDecision: valid examples', () => {
  it.each([
    ['rule', ruleDecision()],
    ['llm', llmDecision()],
    ['KNOWN', ruleDecision({ class: 'KNOWN', knownRef: 'K-0007', decidedBy: 'rule:R-KNOWN', rulesFired: ['R-KNOWN'] })],
    ['guardrail', llmDecision({ decidedBy: 'guardrail:G2', guardrails: [{ id: 'G2', from: 'IMAGE', to: 'POSSIBLE PROD', reason: 'error dialog' }] })],
    ['owner carry-forward', ruleDecision({ class: 'SCRIPT', decidedBy: 'owner', rulesFired: ['R-CARRY'], handTo: 'fix' })],
  ])('accepts a %s decision', (_, d) => {
    expect(validateDecision(d)).toEqual({ ok: true, errors: [] });
  });

  it('returns a frozen result and never throws on junk', () => {
    expect(Object.isFrozen(validateDecision(ruleDecision()))).toBe(true);
    expect(validateDecision(null)).toEqual({ ok: false, errors: ['decision: must be an object'] });
    expect(validateDecision('x').ok).toBe(false);
  });
});

describe('validateDecision: one failing example per rule', () => {
  it.each([
    ['unknown class', ruleDecision({ class: 'Possible prod failure' }), 'class: must be one of'],
    ['KNOWN without ref', ruleDecision({ class: 'KNOWN' }), 'knownRef: KNOWN requires'],
    ['KNOWN with a malformed ref', ruleDecision({ class: 'KNOWN', knownRef: 'K-7' }), 'knownRef: KNOWN requires'],
    ['ref on a non-KNOWN class', ruleDecision({ knownRef: 'BCIN-10526' }), 'knownRef: must be null unless'],
    ['decidedBy outside the families', ruleDecision({ decidedBy: 'human' }), 'decidedBy: family must be'],
    ['decidedBy family without id', ruleDecision({ decidedBy: 'rule:' }), 'decidedBy: family must be'],
    ['owner without R-CARRY', ruleDecision({ decidedBy: 'owner', rulesFired: [] }), 'rulesFired: an owner decision'],
    ['rulesFired not an array', ruleDecision({ rulesFired: 'R-X' }), 'rulesFired: must be an array'],
    ['bad prior', ruleDecision({ prior: 'ENV' }), 'prior: must be one of'],
    ['llm decision without llm block', llmDecision({ llm: null }), 'llm: required when decidedBy is llm:'],
    ['llm block with bad confidence', llmDecision({ llm: { ...llmDecision().llm, confidence: 'sure' } }), 'llm.confidence: must be one of'],
    ['llm block with bad scriptReason', llmDecision({ llm: { ...llmDecision().llm, scriptReason: 'vibes' } }), 'llm.scriptReason: must be one of'],
    ['guardrail without its entry', llmDecision({ decidedBy: 'guardrail:G2' }), 'guardrails: decidedBy guardrail:G2'],
    ['guardrail entry with bad class', ruleDecision({ guardrails: [{ id: 'G1', from: 'IMG', to: 'ENV', reason: 'r' }] }), 'guardrails[0].from: must be one of'],
    ['handTo fix on non-SCRIPT', ruleDecision({ handTo: 'fix' }), 'handTo: fix requires class SCRIPT'],
    ['handTo qa-test on non-PROD', ruleDecision({ class: 'SCRIPT', handTo: 'qa-test' }), 'handTo: qa-test requires class POSSIBLE PROD'],
    ['handTo outside enum', ruleDecision({ handTo: 'jira' }), 'handTo: must be one of'],
    ['couldBeProduct not boolean', ruleDecision({ couldBeProduct: 'no' }), 'couldBeProduct: must be a boolean'],
    ['doubt not string', ruleDecision({ doubt: 3 }), 'doubt: must be a string or null'],
    ['missing versions', ruleDecision({ versions: undefined }), 'versions: must be an object'],
    ['missing versions.pack', ruleDecision({ versions: { pack: null, judge: null, synth: null, model: null } }), 'versions.pack: must be a sha8'],
    ['llm without versions.judge', llmDecision({ versions: { ...llmDecision().versions, judge: null } }), 'versions.judge: required for llm:/guardrail:'],
    ['guardrail without versions.model', llmDecision({ decidedBy: 'guardrail:G2', guardrails: [{ id: 'G2', from: 'IMAGE', to: 'POSSIBLE PROD', reason: 'r' }], versions: { ...llmDecision().versions, model: null } }), 'versions.model: required for llm:/guardrail:'],
    ['malformed versions.synth', ruleDecision({ versions: { pack: '1a2b3c4d', judge: null, synth: 'abc', model: null } }), 'versions.synth: must be a sha8 or null'],
    ['decidedAt not ISO UTC', ruleDecision({ decidedAt: '2026-11-20 01:32' }), 'decidedAt: must be ISO-8601 UTC'],
  ])('rejects %s', (_, d, expected) => {
    const res = validateDecision(d);
    expect(res.ok).toBe(false);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain(expected);
  });

  it('prefixes paths when nested', () => {
    expect(validateDecision(ruleDecision({ handTo: 'fix' }), 'decision').errors).toEqual([
      'decision.handTo: fix requires class SCRIPT',
    ]);
  });
});
