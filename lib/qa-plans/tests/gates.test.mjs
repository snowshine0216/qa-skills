import { expect, it } from 'vitest';
import { isPlanApproved } from '../gates.mjs';

it.each([
  ['skeleton', false], ['skeleton-approved', false], ['detailed', false], ['approved', true],
  ['superseded', false], ['abandoned', false], ['APPROVED', false], ['approved with changes', false], [undefined, false],
])('opens the plan gate for exact approved status only: %s', (status, open) => {
  expect(isPlanApproved(Object.freeze({ status }))).toBe(open);
});
