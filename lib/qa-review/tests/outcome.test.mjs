import { describe, expect, it } from 'vitest';
import {
  CLEARANCE_ATTRIBUTIONS,
  OUTCOME_EVENTS,
  attributionOf,
  clearanceSettles,
  isHandVerdict,
  validateOutcome,
} from '../outcome.mjs';

const RUN_1 = 'reporteditor:2026-11-18';
const RUN_2 = 'reporteditor:2026-11-19';
const KEY = 'wdio-jenkins:Menubar:TC85654';
const CALL = `${RUN_1}:${KEY}`;
const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js';

const clearanceValue = (over = {}) => ({
  call: CALL,
  callClass: 'POSSIBLE PROD',
  failRun: RUN_1,
  passRun: RUN_2,
  failCommit: '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e',
  passCommit: '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e',
  specChanged: [SPEC],
  productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' },
  attribution: 'test-changed-only',
  ...over,
});

const outcome = (over = {}) => ({
  apiVersion: 'qa-review/v1',
  kind: 'Outcome',
  caseKey: KEY,
  settles: CALL,
  event: 'clearance',
  value: clearanceValue(),
  observedAt: '2026-11-19T05:00:00Z',
  source: { kind: 'review-run', ref: RUN_2 },
  ...over,
});

const hand = (value = {}, over = {}) => outcome({
  event: 'hand-verdict',
  value: { verdict: 'FAIL PRODUCT', when: '2026-11-18', ...value },
  source: { kind: 'person', ref: 'outcome add' },
  ...over,
});

describe('vocabularies', () => {
  it('names the five event kinds (jira-linked and fix-green reserved) and four attributions', () => {
    expect(OUTCOME_EVENTS).toEqual(['hand-verdict', 'jira-linked', 'clearance', 'known-promoted', 'fix-green']);
    expect(CLEARANCE_ATTRIBUTIONS).toEqual(['test-changed-only', 'product-changed-only', 'both', 'neither']);
  });

  it('isHandVerdict accepts the Test Bot verdicts only', () => {
    expect(['PASS', 'FAIL PRODUCT', 'FAIL SCRIPT', 'BLOCKED (owner stop)', 'INCONCLUSIVE (login)'].every(isHandVerdict)).toBe(true);
    expect(['pass', 'FAIL', 'BLOCKED', 'product', null].some(isHandVerdict)).toBe(false);
  });
});

describe('attributionOf (pure)', () => {
  const same = { from: '11.6.1', to: '11.6.1' };
  const moved = { from: '11.6.1', to: '11.6.2' };
  it.each([
    ['spec changed, product same', [SPEC], same, 'test-changed-only'],
    ['spec same, product changed', [], moved, 'product-changed-only'],
    ['both changed', [SPEC], moved, 'both'],
    ['neither changed', [], same, 'neither'],
    ['spec change unknown', null, same, null],
    ['product from unknown', [SPEC], { from: null, to: '11.6.1' }, null],
    ['product to unknown', [], { from: '11.6.1', to: null }, null],
    ['no product versions', [], null, null],
  ])('%s', (_, specChanged, productVersion, expected) => {
    expect(attributionOf(specChanged, productVersion)).toBe(expected);
  });
});

describe('clearanceSettles (pure)', () => {
  it.each([
    ['test-changed-only', 'POSSIBLE PROD', 'false-prod-call'],
    ['test-changed-only', 'SCRIPT', 'correct-call'],
    ['test-changed-only', 'IMAGE', null],
    ['both', 'POSSIBLE PROD', null],
    ['product-changed-only', 'SCRIPT', null],
    ['neither', 'POSSIBLE PROD', null],
    [null, 'POSSIBLE PROD', null],
  ])('%s on %s → %s', (attribution, callClass, expected) => {
    expect(clearanceSettles(attribution, callClass)).toBe(expected);
  });
});

describe('validateOutcome: valid examples', () => {
  it.each([
    ['clearance on an areview call', outcome()],
    ['clearance with unknown commits (attribution null)', outcome({ value: clearanceValue({ failCommit: null, specChanged: null, attribution: null }) })],
    ['clearance on a Grok call (settles null)', outcome({ settles: null, value: clearanceValue({ call: 'pipeline-tc:2026-11-17:Menubar:TC85654', failRun: 'grok:2026-11-17' }) })],
    ['hand verdict by a person', hand({ jira: 'BCIN-10526', note: 'reproduced on the dev env' })],
    ['hand verdict, settles null', hand({}, { settles: null })],
    ['hand verdict qualified', hand({ verdict: 'BLOCKED (owner stop)' })],
    ['known promoted', outcome({ event: 'known-promoted', value: { ref: 'K-0007', reason: 'acceptable' }, source: { kind: 'known-add', ref: 'K-0007' } })],
    ['jira-linked (reserved, shape only)', outcome({ event: 'jira-linked', value: { jira: 'BCIN-10526' } })],
    ['fix-green (reserved, shape only)', outcome({ event: 'fix-green', value: { pr: 'web-dossier#1' } })],
  ])('%s', (_, o) => {
    expect(validateOutcome(o).errors).toEqual([]);
  });
});

describe('validateOutcome: one failing example per rule', () => {
  it.each([
    ['not an object', null, /outcome: must be an object/],
    ['wrong apiVersion', outcome({ apiVersion: 'qa-review/v0' }), /^apiVersion/],
    ['wrong kind', outcome({ kind: 'Case' }), /^kind/],
    ['bad caseKey', outcome({ caseKey: 'Menubar:TC85654' }), /^caseKey/],
    ['unknown event', outcome({ event: 'owner-answer' }), /^event/],
    ['settles not a caseId', outcome({ settles: 'TC85654' }), /^settles/],
    ['settles another TC', outcome({ settles: `${RUN_1}:wdio-jenkins:Menubar:TC1` }), /^settles: must be a call on wdio-jenkins:Menubar:TC85654/],
    ['observedAt not UTC', outcome({ observedAt: '2026-11-19 05:00' }), /^observedAt/],
    ['source missing ref', outcome({ source: { kind: 'review-run' } }), /^source\.ref/],
    ['value not an object', outcome({ event: 'fix-green', value: null }), /^value: must be an object/],
    ['secret field', hand({ note: { value: 'pw', secret: true } }), /secret/],
    ['hand verdict outside the vocabulary', hand({ verdict: 'looks fine' }), /^value\.verdict/],
    ['hand when not a date', hand({ when: '18/11/2026' }), /^value\.when/],
    ['hand jira not a key', hand({ jira: 'see ticket' }), /^value\.jira/],
    ['hand note empty', hand({ note: '  ' }), /^value\.note/],
    ['known-promoted without a ref', outcome({ event: 'known-promoted', value: { reason: 'acceptable' } }), /^value\.ref/],
    ['jira-linked without a key', outcome({ event: 'jira-linked', value: { jira: 'x' } }), /^value\.jira/],
    ['clearance passRun not a runId', outcome({ value: clearanceValue({ passRun: 'today' }) }), /^value\.passRun/],
    ['clearance failRun empty', outcome({ value: clearanceValue({ failRun: '' }) }), /^value\.failRun/],
    ['clearance commit not a sha', outcome({ value: clearanceValue({ passCommit: 'HEAD' }) }), /^value\.passCommit/],
    ['clearance specChanged not a list', outcome({ value: clearanceValue({ specChanged: SPEC }) }), /^value\.specChanged/],
    ['clearance productVersion missing', outcome({ value: clearanceValue({ productVersion: undefined, attribution: null }) }), /^value\.productVersion/],
    ['clearance attribution outside the enum', outcome({ value: clearanceValue({ attribution: 'spec-only' }) }), /^value\.attribution: must be one of/],
    ['clearance attribution disagreeing with its inputs', outcome({ value: clearanceValue({ attribution: 'both' }) }), /^value\.attribution: disagrees with specChanged and productVersion \(they give test-changed-only\)/],
    ['clearance without the call it is about', outcome({ value: clearanceValue({ call: undefined }) }), /^value\.call/],
    ['clearance call differs from settles', outcome({ value: clearanceValue({ call: `${RUN_2}:${KEY}` }) }), /^value\.call: must equal settles/],
    ['clearance callClass not a class', outcome({ value: clearanceValue({ callClass: 'prod' }) }), /^value\.callClass/],
  ])('%s', (_, o, pattern) => {
    const r = validateOutcome(o);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => pattern.test(e)), r.errors.join(' | ')).toBe(true);
  });
});
