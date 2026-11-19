import { describe, expect, it } from 'vitest';
import { proseErrors } from '../prose.mjs';

const url = 'https://library.example.test/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/3A6C1E2F4B8D4C9A9E7F0D1B2C3A4B5C';
const prodCase = (openUrl = { value: url, source: 'derived:baseUrl,project.guid,object.guid' }) => ({
  decision: { class: 'POSSIBLE PROD' },
  openUrl,
});
const prose = (steps) => ({ notes: '', steps, expect: '', actual: '', authoredBy: 'llm:J#1:9f3c2a1b' });

describe('proseErrors: POSSIBLE PROD STR', () => {
  it.each([
    ['bare Expect step', [`Open ${url} as report-user`, 'Expect the grid to load.']],
    ['numbered Expect step (spec example "2. Expect …")', [`Open ${url} as report-user`, '1. Click.', '2. Expect the grid to load.']],
  ])('accepts a %s', (_, steps) => {
    expect(proseErrors(prose(steps), prodCase())).toEqual([]);
  });

  it('accepts the unresolved marker as the opener', () => {
    const steps = ['Open UNRESOLVED — need object.guid as report-user', 'Expect x.'];
    expect(proseErrors(prose(steps), prodCase({ unresolved: 'need object.guid' }))).toEqual([]);
  });

  it('rejects an expectation buried mid-sentence', () => {
    expect(proseErrors(prose([`Open ${url}`, '1. Then we Expect x.']), prodCase())).toEqual([
      'prose.steps: a POSSIBLE PROD STR needs an "Expect " step',
    ]);
  });

  it('does not apply the STR shape to other classes', () => {
    expect(proseErrors(prose([]), { decision: { class: 'SCRIPT' }, openUrl: { unresolved: 'x' } })).toEqual([]);
  });

  it('rejects non-object prose', () => {
    expect(proseErrors('text', prodCase())).toEqual(['prose: must be an object or null']);
  });
});
