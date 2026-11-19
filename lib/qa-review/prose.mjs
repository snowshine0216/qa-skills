// Prose checks (agent- or rule-authored text the renderer places). Pure.
import { display } from './field.mjs';
import { check, isObject, join } from './validate.mjs';

export const AUTHORED_BY_PATTERN = /^(?:llm|rule):\S+$/;

// The spec says "some step must start with `Expect `" but its own example is
// "2. Expect …", so an optional "<n>. " prefix is accepted.
export const EXPECT_STEP_PATTERN = /^(?:\d+\.\s+)?Expect /;

const shapeErrors = (prose, p) => [
  ...check(typeof prose.notes === 'string', join(p, 'notes'), 'must be a string'),
  ...check(Array.isArray(prose.steps) && prose.steps.every((s) => typeof s === 'string'),
    join(p, 'steps'), 'must be an array of strings'),
  ...check(typeof prose.expect === 'string', join(p, 'expect'), 'must be a string'),
  ...check(typeof prose.actual === 'string', join(p, 'actual'), 'must be a string'),
  ...check(AUTHORED_BY_PATTERN.test(prose.authoredBy ?? ''), join(p, 'authoredBy'),
    'must be llm:<cluster> or rule:<id>'),
];

// POSSIBLE PROD prose is a Jira STR: opens the open URL, then has an Expect step.
const strErrors = (steps, openUrl, p) => {
  if (!Array.isArray(steps) || !isObject(openUrl)) return [];
  const opener = `Open ${display(openUrl)}`;
  return [
    ...check(typeof steps[0] === 'string' && steps[0].startsWith(opener), `${join(p, 'steps')}[0]`,
      `must start with "${opener}"`),
    ...check(steps.some((s) => EXPECT_STEP_PATTERN.test(s)), join(p, 'steps'),
      'a POSSIBLE PROD STR needs an "Expect " step'),
  ];
};

export const proseErrors = (prose, kase, p = 'prose') => {
  if (!isObject(prose)) return [`${p}: must be an object or null`];
  const isProd = kase?.decision?.class === 'POSSIBLE PROD';
  return [...shapeErrors(prose, p), ...(isProd ? strErrors(prose.steps, kase.openUrl, p) : [])];
};
