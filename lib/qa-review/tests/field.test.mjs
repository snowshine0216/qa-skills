import { describe, expect, it } from 'vitest';
import {
  derived,
  display,
  isField,
  isResolved,
  isSecret,
  resolved,
  unresolved,
  validateField,
} from '../field.mjs';

describe('constructors and guards', () => {
  it('builds frozen resolved and unresolved fields', () => {
    const r = resolved('report-user', 'console:L12');
    const u = unresolved('need reportConstants.thresholdReport GUID');
    expect(r).toEqual({ value: 'report-user', source: 'console:L12' });
    expect(u).toEqual({ unresolved: 'need reportConstants.thresholdReport GUID' });
    expect(Object.isFrozen(r) && Object.isFrozen(u)).toBe(true);
  });

  it('treats a falsy value as resolved and a missing value as not', () => {
    expect(isResolved(resolved(0, 'jenkins-api'))).toBe(true);
    expect(isResolved(resolved(null, 'jenkins-api'))).toBe(true);
    expect(isResolved(unresolved('x'))).toBe(false);
    expect(isResolved(null)).toBe(false);
    expect(isResolved(undefined)).toBe(false);
  });

  it('displays the unresolved marker', () => {
    expect(display(resolved('abc', 'spectre'))).toBe('abc');
    expect(display(unresolved('need object GUID'))).toBe('UNRESOLVED — need object GUID');
  });
});

describe('secret flag', () => {
  it('marks either form secret when asked', () => {
    expect(resolved('pw', 'console:L3', { secret: true })).toEqual({ value: 'pw', source: 'console:L3', secret: true });
    expect(unresolved('need password', { secret: true })).toEqual({ unresolved: 'need password', secret: true });
    expect(isSecret(resolved('pw', 'console:L3', { secret: true }))).toBe(true);
    expect(isSecret(resolved('pw', 'console:L3'))).toBe(false);
  });
});

describe('derived', () => {
  const base = resolved('https://lib.example.test/MicroStrategyLibrary', 'console:L40');
  const project = resolved('B7CA92F04B9FAE8D941C3E9B7E0CD754', 'constant:projects.tutorial');

  it('is resolved when every input is resolved', () => {
    const f = derived({ baseUrl: base, 'project.guid': project }, (v) => `${v.baseUrl}/app/${v['project.guid']}`);
    expect(f).toEqual({
      value: 'https://lib.example.test/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754',
      source: 'derived:baseUrl,project.guid',
    });
    expect(Object.isFrozen(f)).toBe(true);
  });

  it('is unresolved, naming the missing inputs, when any input is unresolved', () => {
    const compute = () => {
      throw new Error('must not compute');
    };
    const f = derived({ baseUrl: base, 'object.guid': unresolved('need dossier GUID') }, compute);
    expect(f).toEqual({ unresolved: 'need object.guid' });
  });
});

describe('validateField', () => {
  it.each([
    ['console', resolved('x', 'console:L1234')],
    ['spec with line', resolved('x', 'spec:tests/wdio/specs/a.spec.js@1a2b3c4d:L12')],
    ['spec without line', resolved('x', 'spec:tests/wdio/specs/a.spec.js@1a2b3c4d')],
    ['constant', resolved('x', 'constant:reportConstants.thresholdReport')],
    ['jenkins-api', resolved('x', 'jenkins-api')],
    ['spectre', resolved('x', 'spectre')],
    ['derived', resolved('x', 'derived:baseUrl,project.guid')],
    ['library-home (F1h decision 3)', resolved('x', 'library-home (script opens "Dossier sanity_General" by name)')],
    ['library-home, staying there (F1h decision b)', resolved('x', 'library-home (script stays on the Library home)')],
    ['unresolved', unresolved('need GUID')],
    ['redacted', { redacted: true }],
  ])('accepts %s', (_, f) => {
    expect(validateField(f, 'p')).toEqual([]);
    expect(isField(f)).toBe(true);
  });

  it.each([
    ['null', null, 'p: must be a Field'],
    ['bare string', 'x', 'p: must be a Field'],
    ['both forms', { value: 1, source: 'spectre', unresolved: 'x' }, 'p: must be either resolved or unresolved'],
    ['no source', { value: 1 }, 'p.source: must be a string'],
    ['unknown source', { value: 1, source: 'guess' }, 'p.source: unknown source "guess"'],
    ['library-home without the name form', { value: 1, source: 'library-home' }, 'p.source: unknown source "library-home"'],
    ['spec without sha8', { value: 1, source: 'spec:a.js@main' }, 'p.source: unknown source "spec:a.js@main"'],
    ['empty reason', { unresolved: '' }, 'p.unresolved: must be a non-empty reason'],
  ])('rejects %s', (_, f, error) => {
    expect(validateField(f, 'p')).toEqual([error]);
  });
});
