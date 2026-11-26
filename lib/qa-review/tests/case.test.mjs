import { describe, expect, it } from 'vitest';
import { fieldsNotNeeded, validateCase } from '../case.mjs';
import { toPublic } from '../redact.mjs';
import { edited, loadCase, loadCases } from './fixtures/exampleRun.mjs';

const prod = loadCase('TC99187_04');
const script = loadCase('BCIN-152_01');
const jobLevel = loadCase('ReportEditor_WDIO#job');

const withTcId = (kase, tcId) =>
  edited(kase, (c) => {
    c.tcId = tcId;
    c.caseKey = `wdio-jenkins:${c.job}:${tcId}`;
    c.caseId = `afternoon:2026-11-20:${c.caseKey}`;
  });

describe('validateCase: optional view and pipeline (SPEC D1)', () => {
  it('accepts a case without them (runs before the pipeline profiles) and with them', () => {
    expect(validateCase(edited(prod, (c) => { delete c.view; delete c.pipeline; })).errors).toEqual([]);
    expect(validateCase(edited(prod, (c) => { c.view = 'Grid'; c.pipeline = 'grid'; })).errors).toEqual([]);
  });

  it.each([['view', ''], ['view', 7], ['pipeline', ''], ['pipeline', null]])('rejects %s = %j', (key, value) => {
    expect(validateCase(edited(prod, (c) => { c[key] = value; })).errors.join('\n')).toContain(`${key}: must be a non-empty string when present`);
  });
});

describe('validateCase: valid examples', () => {
  it.each(loadCases().map(({ name, kase }) => [name, kase]))('accepts example case %s', (_, kase) => {
    expect(validateCase(kase)).toEqual({ ok: true, errors: [] });
  });

  it.each(loadCases().map(({ name, kase }) => [name, kase]))('accepts the public form of %s', (_, kase) => {
    expect(validateCase(toPublic(kase))).toEqual({ ok: true, errors: [] });
  });

  // T10b review: a Field whose source is a console line is quoted console text, not a produced value.
  it('accepts angle-bracket text in a console-sourced Field (quoted failure message)', () => {
    const kase = edited(prod, (c) => { c.actual = { value: "Can't call $ at UserContext.<anonymous>", source: 'console:L127' }; });
    expect(validateCase(kase)).toEqual({ ok: true, errors: [] });
  });

  it('still rejects a placeholder in a Field the review produced (non-console source)', () => {
    const kase = edited(prod, (c) => { c.actual = { value: 'opens <threshold-report>', source: 'spec:tests/wdio/specs/a.spec.js@1a2b3c4d:L9' }; });
    const res = validateCase(kase);
    expect(res.ok).toBe(false);
    expect(res.errors).toEqual(['actual.value: contains an angle-bracket placeholder "<threshold-report>"']);
  });

  it('accepts an ENV job-level case (a pipeline failure on the job)', () => {
    const kase = edited(jobLevel, (c) => { c.decision.class = 'ENV'; });
    expect(validateCase(kase)).toEqual({ ok: true, errors: [] });
  });

  it('accepts a lowercase GUID (case-insensitive)', () => {
    const kase = edited(prod, (c) => {
      c.project.guid.value = c.project.guid.value.toLowerCase();
      c.openUrl.value = c.openUrl.value.replace(prod.project.guid.value, c.project.guid.value);
      c.prose.steps[0] = c.prose.steps[0].replace(prod.project.guid.value, c.project.guid.value);
    });
    expect(validateCase(kase).errors).toEqual([]);
  });

  it('accepts a create-new path recorded as spec: with no object', () => {
    const kase = edited(script, (c) => {
      c.openUrl = { value: 'https://library.example.test/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/create', source: 'spec:tests/wdio/specs/authoring/derivedElements.spec.js@7c8d9e0f:L9' };
    });
    expect(validateCase(kase).errors).toEqual([]);
  });

  it('accepts a custom app path (app/config/<GUID>, spec:) with object.guid and no project (SPEC-hand-check F1)', () => {
    const kase = edited(script, (c) => {
      c.project = { name: { unresolved: 'custom app' }, guid: { unresolved: 'custom app' } };
      c.object.guid = { value: '2B5D3B2BE7BB447BBD4D76FF9482E700', source: 'spec:tests/wdio/specs/c.spec.js@7c8d9e0f:L6' };
      c.openUrl = { value: 'https://library.example.test/MicroStrategyLibrary/app/config/2B5D3B2BE7BB447BBD4D76FF9482E700', source: 'spec:tests/wdio/specs/c.spec.js@7c8d9e0f:L24' };
    });
    expect(validateCase(kase).errors).toEqual([]);
  });

  // SPEC-hand-check F1h, coordinator decision 3: the script opens the object by name from the Library home.
  it('accepts a library-home open path (baseUrl + "app") with project and object left unresolved', () => {
    const kase = edited(script, (c) => {
      c.project = { name: { unresolved: 'candidate' }, guid: { unresolved: 'candidate' } };
      c.object = { name: { unresolved: 'candidate' }, guid: { unresolved: 'candidate' } };
      c.openUrl = { value: `${c.baseUrl.value}app`, source: 'library-home (script opens "Dossier sanity_General" by name)' };
    });
    expect(validateCase(kase).errors).toEqual([]);
  });

  // Coordinator decision (b): a script that stays on the Library home opens no object.
  const staysHome = (c) => {
    c.project = { name: { unresolved: 'not needed' }, guid: { unresolved: 'not needed' } };
    c.object = { name: { unresolved: 'not needed' }, guid: { unresolved: 'not needed' } };
    c.openUrl = { value: `${c.baseUrl.value}app`, source: 'library-home (script stays on the Library home)' };
  };

  it('accepts a script that stays on the Library home (baseUrl + "app"), project and object not needed', () => {
    const kase = edited(script, staysHome);
    expect(validateCase(kase).errors).toEqual([]);
    expect(fieldsNotNeeded(kase)).toEqual(['project.name', 'project.guid', 'object.name', 'object.guid']);
  });

  it('fieldsNotNeeded is empty for any other open path', () => {
    expect(fieldsNotNeeded(script)).toEqual([]);
    expect(fieldsNotNeeded(edited(script, (c) => { c.openUrl = { value: `${c.baseUrl.value}app`, source: 'library-home (script opens "X" by name)' }; }))).toEqual([]);
  });

  it('returns a frozen result and never throws on junk', () => {
    expect(Object.isFrozen(validateCase(prod))).toBe(true);
    expect(validateCase(undefined)).toEqual({ ok: false, errors: ['case: must be an object'] });
    expect(validateCase([]).ok).toBe(false);
  });

  it('does not mutate the case', () => {
    const before = structuredClone(prod);
    validateCase(prod);
    expect(prod).toEqual(before);
  });
});

const JASMINE_FRAMES = [
  '[0-0] Error: element not interactable',
  '        at <Jasmine>',
  '        at UserContext.<anonymous> (file:///tests/wdio/specs/a.spec.js:160:18)',
].join('\n');

describe('validateCase: raw console text may contain angle brackets', () => {
  it('accepts console frames in excerpt, attempt messages and signal evidence', () => {
    const kase = edited(prod, (c) => {
      c.excerpt = JASMINE_FRAMES;
      c.attempts[0].message = 'element not interactable at <Jasmine>';
      c.attempts[1].message = 'at UserContext.<anonymous> (a.spec.js:160:18)';
      c.signals[0].evidence = 'console:L112 at <Jasmine>';
    });
    expect(validateCase(kase).errors).toEqual([]);
  });

  it('accepts frames carried on an attempt', () => {
    const kase = edited(prod, (c) => { c.attempts[0].frames = ['at <Jasmine>', 'at UserContext.<anonymous> (a.js:1:1)']; });
    expect(validateCase(kase).errors).toEqual([]);
  });
});

describe('validateCase: produced values still reject placeholders', () => {
  const known = loadCase('BCIN-7840_10');
  it.each([
    ['a prose step', edited(prod, (c) => { c.prose.steps[2] = '2. Open <threshold-report>.'; }), 'prose.steps[2]: contains an angle-bracket placeholder "<threshold-report>"'],
    ['prose notes', edited(prod, (c) => { c.prose.notes = 'See <threshold-report>'; }), 'prose.notes: contains'],
    ['the openUrl value', edited(known, (c) => { c.openUrl.value = 'https://library.example.test/app/<threshold-report>'; }), 'openUrl.value: contains an angle-bracket placeholder "<threshold-report>"'],
    ['an object name', edited(known, (c) => { c.object.name.value = '<threshold-report>'; }), 'object.name.value: contains'],
    ['the title', edited(prod, (c) => { c.title = { value: 'Open <threshold-report>', source: 'spec:tests/wdio/specs/libraryHome/favorites.spec.js@4f1d2c3b:L20' }; }), 'title.value: contains'],
    ['decision doubt', edited(prod, (c) => { c.decision.doubt = 'unsure about <threshold-report>'; }), 'decision.doubt: contains'],
    ['llm rationale', edited(prod, (c) => { c.decision.llm.rationale = 'the <threshold-report> broke'; }), 'decision.llm.rationale: contains'],
    ['an evidence url', edited(prod, (c) => { c.evidence[0].url = 'https://ci.example.test/<threshold-report>'; }), 'evidence[0].url: contains'],
  ])('rejects a placeholder in %s', (_, kase, expected) => {
    const res = validateCase(kase);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain(expected);
  });
});

const bigExcerpt = 'x'.repeat(4097);

describe('validateCase: one failing example per rule', () => {
  it.each([
    ['wrong apiVersion', edited(prod, (c) => { c.apiVersion = 'qa-review/v0'; }), 'apiVersion: must be "qa-review/v1"'],
    ['wrong kind', edited(prod, (c) => { c.kind = 'Failure'; }), 'kind: must be "Case"'],
    ['missing required Field', edited(prod, (c) => { delete c.title; }), 'title: must be a Field'],
    ['null dressed as a value', edited(prod, (c) => { c.spec = null; }), 'spec: must be a Field'],
    ['missing build link', edited(prod, (c) => { delete c.build.consoleTextUrl; }), 'build.consoleTextUrl: must be a non-empty string'],
    ['non-ISO build timestamp', edited(prod, (c) => { c.build.timestamp = 1763602330000; }), 'build.timestamp: must be ISO-8601 UTC'],
    ['shorthand tcId (slash)', withTcId(prod, 'TC99187_04/_05'), 'tcId: must be a full TC id'],
    ['shorthand tcId (star)', withTcId(prod, 'TC99187_*'), 'tcId: must be a full TC id'],
    ['shorthand tcId (range)', withTcId(prod, 'BCIN-152_01-06'), 'tcId: must be a full TC id'],
    ['caseKey not adapter:job:tcId', edited(prod, (c) => { c.caseKey = 'wdio-jenkins:OtherJob:TC99187_04'; c.caseId = `afternoon:2026-11-20:${c.caseKey}`; }), 'caseKey: must be'],
    ['caseId without a valid runId', edited(prod, (c) => { c.caseId = `Afternoon:${c.caseKey}`; }), 'caseId: must be'],
    ['placeholder in a produced field value', edited(prod, (c) => { c.actual = { value: 'Expected <selector> to exist', source: 'derived:attempts' }; }), 'actual.value: contains an angle-bracket placeholder "<selector>"'],
    ['placeholder in prose', edited(prod, (c) => { c.prose.steps[1] = '1. Click <button-name>.'; }), 'prose.steps[1]: contains an angle-bracket placeholder'],
    ['placeholder in an unresolved reason', edited(prod, (c) => { c.object.name = { unresolved: 'need <name>' }; }), 'object.name.unresolved: contains an angle-bracket placeholder'],
    ['malformed GUID', edited(prod, (c) => { c.project.guid.value = 'B7CA92F0-4B9F-AE8D-941C-3E9B7E0CD754'; }), 'project.guid: GUID must be 32 hex characters'],
    ['short GUID', edited(prod, (c) => { c.object.guid.value = '3A6C1E2F'; }), 'object.guid: GUID must be 32 hex characters'],
    ['openUrl resolved while object.guid unresolved', edited(prod, (c) => { c.object.guid = { unresolved: 'need GUID' }; }), 'openUrl: resolved only when baseUrl, project.guid and object.guid are resolved'],
    ['custom app path without object.guid', edited(script, (c) => { c.object.guid = { unresolved: 'runtime id' }; c.openUrl = { value: 'https://x.test/app/config/2B5D3B2BE7BB447BBD4D76FF9482E700', source: 'spec:a.spec.js@7c8d9e0f:L9' }; }), 'openUrl: a custom app path needs baseUrl and object.guid resolved'],
    ['create path without a base URL', edited(script, (c) => { c.baseUrl = { unresolved: 'need base' }; c.openUrl = { value: 'https://x.test/create', source: 'spec:a.spec.js@7c8d9e0f:L9' }; }), 'openUrl: a create-new path needs baseUrl and project.guid resolved'],
    ['library-home source on another URL', edited(script, (c) => { c.openUrl = { value: `${c.baseUrl.value}app/B7CA92F04B9FAE8D941C3E9B7E0CD754`, source: 'library-home (script opens "X" by name)' }; }), 'openUrl: a library-home open URL must be baseUrl + "app"'],
    ['library-home source without a base URL', edited(script, (c) => { c.baseUrl = { unresolved: 'need base' }; c.openUrl = { value: 'https://x.test/app', source: 'library-home (script opens "X" by name)' }; }), 'openUrl: a library-home open URL must be baseUrl + "app"'],
    ['stays-home source on another URL', edited(script, (c) => { c.openUrl = { value: `${c.baseUrl.value}app/x`, source: 'library-home (script stays on the Library home)' }; }), 'openUrl: a library-home open URL must be baseUrl + "app"'],
    ['openUrl from a non-derived source', edited(prod, (c) => { c.openUrl.source = 'console:L1'; }), 'openUrl.source: must be derived: or spec:'],
    ['password not marked secret', edited(prod, (c) => { delete c.account.password.secret; }), 'account.password: must be marked secret: true'],
    ['bad Field source', edited(prod, (c) => { c.title.source = 'guess'; }), 'title.source: unknown source "guess"'],
    ['absolute evidence path', edited(prod, (c) => { c.evidence[0].path = '/tmp/console.txt'; }), 'evidence[0].path: must be relative without ..'],
    ['evidence path with ..', edited(prod, (c) => { c.evidence[0].path = 'evidence/../../secrets.txt'; }), 'evidence[0].path: must be relative without ..'],
    ['windows evidence path', edited(prod, (c) => { c.evidence[0].path = 'C:\\runs\\console.txt'; }), 'evidence[0].path: must be relative without ..'],
    ['unknown evidence kind', edited(prod, (c) => { c.evidence[0].kind = 'video'; }), 'evidence[0].kind: must be one of'],
    ['bad evidence sha256', edited(prod, (c) => { c.evidence[0].sha256 = 'abc'; }), 'evidence[0].sha256: must be a sha256'],
    ['excerpt over 4 KB', edited(prod, (c) => { c.excerpt = bigExcerpt; }), 'excerpt: must be a string of at most 4096 bytes'],
    ['attempt message over 500 chars', edited(prod, (c) => { c.attempts[0].message = 'm'.repeat(501); }), 'attempts[0].message: must be a string of at most 500 characters'],
    ['attempt outcome outside enum', edited(prod, (c) => { c.attempts[0].outcome = 'skipped'; }), 'attempts[0].outcome: must be one of'],
    ['signal without id', edited(prod, (c) => { c.signals[0].id = ''; }), 'signals[0].id: must be a non-empty string'],
    ['signature not sha8', edited(prod, (c) => { c.signature = 'nothex!!'; c.cluster = 'LibraryHomePage_WDIO#812:nothex!!'; }), 'signature: must be a sha8'],
    ['cluster not job#build:signature', edited(prod, (c) => { c.cluster = 'LibraryHomePage_WDIO#811:9f3c2a1b'; }), 'cluster: must be "LibraryHomePage_WDIO#812:9f3c2a1b"'],
    ['invalid decision', edited(prod, (c) => { c.decision.handTo = 'fix'; }), 'decision.handTo: fix requires class SCRIPT'],
    ['PROD STR not opening the open URL', edited(prod, (c) => { c.prose.steps[0] = 'Go to Library home'; }), 'prose.steps[0]: must start with "Open https://library.example.test'],
    ['PROD STR with no Expect step', edited(prod, (c) => { c.prose.steps = c.prose.steps.slice(0, 3); }), 'prose.steps: a POSSIBLE PROD STR needs an "Expect " step'],
    ['prose authoredBy outside families', edited(prod, (c) => { c.prose.authoredBy = 'me'; }), 'prose.authoredBy: must be llm:<cluster> or rule:<id>'],
    ['job-level case neither NOT ASSESSED nor ENV', edited(jobLevel, (c) => { c.decision.class = 'SCRIPT'; }), 'decision.class: a job-level case must be NOT ASSESSED or ENV'],
    ['hand not an object', edited(prod, (c) => { c.hand = 'pass'; }), 'hand: must be an object or null'],
  ])('rejects %s', (_, kase, expected) => {
    const res = validateCase(kase);
    expect(res.ok).toBe(false);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain(expected);
  });
});
