import { afterEach, expect, it } from 'vitest';
import { parsePlan } from '../parsePlan.mjs';
import { featureFixture } from './helpers.mjs';

const cleanups = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map(cleanup => cleanup())); });

async function detailed() {
  const fixture = await featureFixture('detailed');
  cleanups.push(fixture.cleanup);
  return fixture;
}

it.each(['detailed', 'approved'])('requires a Test objects table for %s plans', async status => {
  const { text, filePath } = await detailed();
  const changed = text.replace('Status: detailed', `Status: ${status}`);
  const withoutSection = changed.replace(/## Test objects[\s\S]*?(?=## Environment)/, '');
  const withoutTable = changed.replace(/^\|.*\n/gm, '');
  for (const invalid of [withoutSection, withoutTable]) {
    expect(() => parsePlan({ text: invalid, filePath })).toThrow(filePath);
    expect(() => parsePlan({ text: invalid, filePath })).toThrow('missing Test objects table');
  }
});

it('keeps escaped pipes inside object recipes and supports optional table border pipes', async () => {
  const { text, filePath } = await detailed();
  const escaped = text.replace('Env var `QA_USER_AUTHOR`', 'Author \\| viewer account: Env var `QA_USER_AUTHOR`');
  const withoutBorders = escaped.replace(/^\| (.*) \|$/gm, '$1');
  for (const content of [escaped, withoutBorders]) {
    const plan = parsePlan({ text: content, filePath });
    expect(plan.testObjects).toHaveLength(7);
    expect(plan.testObjects[5]).toMatchObject({
      where: 'Author | viewer account: Env var `QA_USER_AUTHOR`; browse and filter rights', usedBy: 'most',
    });
    expect(plan.testObjects[4].status).toBe('to-create (unverified)');
  }
});
