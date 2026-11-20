import { afterEach, describe, expect, it } from 'vitest';
import { parsePlan } from '../parsePlan.mjs';
import { featureFixture, splitFiles } from './helpers.mjs';

const cleanups = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map(cleanup => cleanup())); });

async function fixture(name) {
  const loaded = await featureFixture(name);
  cleanups.push(loaded.cleanup);
  return loaded;
}

describe('plan documents', () => {
  it('reads the exact skeleton golden without renumbering its case tree', async () => {
    const { text, filePath } = await fixture('skeleton');
    const plan = parsePlan({ text, filePath });
    expect(plan.status).toBe('skeleton');
    expect(plan.header).toEqual({ owner: 'xuyin', release: '26.08', jira: 'BCIN-8171', design: '<link or "no design">' });
    expect(plan.cases.map(item => item.id)).toEqual([
      'TC-01', 'TC-02', 'TC-03', 'TC-04', 'TC-05', 'TC-06', 'TC-07',
      'TC-09', 'TC-10', 'TC-08', 'TC-12', 'TC-11', 'TC-13',
    ]);
    expect(plan.categories[0].subcategories[0]).toMatchObject({
      name: 'Object selection journey', cases: [{
        id: 'TC-01', priority: 'P0',
        title: 'Browse metadata, add an object, apply and run the report',
        surface: 'Library Report', mode: 'authoring', automate: { decision: 'yes', reason: null },
      }],
    });
    expect(plan.cases[1].automate).toEqual({ decision: 'no', reason: 'needs Developer' });
    expect(plan.cases[11].automate).toEqual({ decision: 'no', reason: 'needs ACL setup' });
    expect(plan.categories.find(item => item.name === 'Security')).toMatchObject({
      cases: [], subcategories: [], emptyReason: 'access rules are unchanged; TC-11 covers the access-denied path.',
    });
    expect(plan.testObjects).toEqual([]);
  });

  it('reads the detailed golden with prerequisites and step-associated expectations', async () => {
    const { text, filePath } = await fixture('detailed');
    const plan = parsePlan({ text, filePath });
    expect(plan.status).toBe('detailed');
    expect(plan.cases.map(item => item.id)).toEqual(['TC-01', 'TC-02', 'TC-03', 'TC-08', 'TC-12']);
    expect(plan.cases[0].pre).toBe('signed in as `usr_ob_author`; `RPT_OB_CORE` open in authoring.');
    expect(plan.cases[0].steps).toEqual([
      { number: 1, text: 'Open the object browser and go to `FLD_OB_MIXED`.', expected: ['The grid shows Type, Owner, Modified, Access for every row.'] },
      { number: 2, text: 'Sort by Modified, descending.', expected: ['The newest object is first; the sort arrow points down.'] },
      { number: 3, text: 'Add attribute `Category` to the report, click Apply, run.', expected: ['The report runs with `Category`. Its Type and Owner in the browser are the same as before the add.'] },
    ]);
    expect(plan.cases[0].rawBlock).toContain('   → The newest object is first; the sort arrow points down.');
    expect(plan.cases[1]).toMatchObject({ pre: null, steps: [], expected: [] });
    expect(plan.cases[2].steps[0].expected).toEqual([]);
    expect(plan.cases[4].expected).toEqual([
      "It runs without error; the filter keeps `2026-07-01 00:00`; only that day's rows show.", 'Same result.',
    ]);
  });

  it('retains all four object status spellings, descriptions, and free-form usage', async () => {
    const { text, filePath } = await fixture('detailed');
    const plan = parsePlan({ text, filePath });
    expect(plan.testObjects).toHaveLength(7);
    expect(plan.testObjects[0]).toEqual({
      object: 'RPT_OB_CORE', kind: 'report', status: 'existing',
      where: '`Shared Reports/QA/ObjectBrowser/RPT_OB_CORE` (inventory)',
      usedBy: 'TC-01, TC-03, TC-08, TC-10, TC-12',
    });
    expect(plan.testObjects.map(item => item.status)).toEqual([
      'existing', 'to-create', 'to-create', 'existing', 'to-create (unverified)', 'prerequisite', 'prerequisite',
    ]);
    expect(plan.testObjects[4].where).toContain('**The Python query report recipe is unverified.**');
    expect(plan.testObjects[5].usedBy).toBe('most');
    expect(plan.testObjects[5].where).toBe('Env var `QA_USER_AUTHOR`; browse and filter rights');
  });

  it.each(['skeleton', 'skeleton-approved', 'detailed', 'approved'])('recognizes status %s', async status => {
    const { text, filePath } = await fixture('detailed');
    expect(parsePlan({ text: text.replace('Status: detailed', `Status: ${status}`), filePath }).status).toBe(status);
  });

  it('reads a superseded plan and the folder that replaces it', async () => {
    const { text, filePath } = await fixture('detailed');
    const plan = parsePlan({ text: text.replace('Status: detailed', 'Status: superseded\nSuperseded by: BCIN-8171-web'), filePath });
    expect(plan.status).toBe('superseded');
    expect(plan.header['superseded by']).toBe('BCIN-8171-web');
  });

  it('rejects a superseded plan that does not name the folder replacing it', async () => {
    const { text, filePath } = await fixture('detailed');
    expect(() => parsePlan({ text: text.replace('Status: detailed', 'Status: superseded'), filePath }))
      .toThrow('superseded plan needs a "Superseded by: <folder>" line');
  });

  it('reads an abandoned plan', async () => {
    const { text, filePath } = await fixture('detailed');
    expect(parsePlan({ text: text.replace('Status: detailed', 'Status: abandoned'), filePath }).status).toBe('abandoned');
  });

  it.each(['abandoned', 'superseded\nSuperseded by: BCIN-8171-web'])('reads a closed plan that stopped before its Test objects table: %s', async status => {
    const { text, filePath } = await fixture('detailed');
    const closed = text.replace('Status: detailed', `Status: ${status}`).replace('## Test objects', '## Objects');
    expect(parsePlan({ text: closed, filePath }).testObjects).toEqual([]);
  });

  it.each([
    ['Status: skeleton', 'Status: ready', 'unknown status'],
    ['Status: skeleton', '', 'missing Status'],
    ['## Cases', '## Scenarios', 'missing Cases heading'],
  ])('rejects malformed documents with a file and problem: %s', async (before, after, problem) => {
    const { text, filePath } = await fixture('skeleton');
    expect(() => parsePlan({ text: text.replace(before, after), filePath })).toThrow(filePath);
    expect(() => parsePlan({ text: text.replace(before, after), filePath })).toThrow(problem);
  });

  it('reads Component on its own line or in the middle-dot header', async () => {
    const { text, filePath } = await fixture('skeleton');
    expect(parsePlan({ text: text.replace('\n## Context', 'Component: Library Reports\n\n## Context'), filePath }).header.component).toBe('Library Reports');
    expect(parsePlan({ text: text.replace(' · Release:', ' · Component: Report Editor · Release:'), filePath }).header.component).toBe('Report Editor');
  });

  it('reads split category contents with the same grammar, preserving global order and reasons', async () => {
    const { text, filePath } = await fixture('split');
    const caseFiles = Object.freeze(await splitFiles());
    const plan = parsePlan(Object.freeze({ text, filePath, caseFiles }));
    expect(plan.cases.map(item => item.id)).toEqual(['TC-09', 'TC-02', 'TC-12']);
    expect(plan.categories.map(item => item.name)).toEqual(['E2E', 'Functional', 'Security']);
    expect(plan.categories[1].subcategories[0].cases.map(item => item.id)).toEqual(['TC-02', 'TC-12']);
    expect(plan.cases[1].automate.reason).toBe('needs Developer: Windows VM');
    expect(plan.cases[1].pre).toBe('both clients use the same folder.');
    expect(plan.cases[1].steps[0].expected).toEqual(['The owner matches.']);
    expect(plan.cases[1].rawBlock).toContain('##### TC-02');
    expect(plan.cases[1].filePath).toBe(filePath.replace('test-plan.md', 'cases/functional.md'));
  });

  it.each(['*', '+', '  -'])('accepts Markdown %s list markers without losing cases or empty reasons', async marker => {
    const { text, filePath } = await fixture('skeleton');
    const changed = text.replaceAll('- TC-', `${marker} TC-`).replaceAll('- Not applicable:', `${marker} Not applicable:`);
    const plan = parsePlan({ text: changed, filePath });
    expect(plan.cases).toHaveLength(13);
    expect(plan.cases[0].id).toBe('TC-01');
    expect(plan.categories.find(item => item.name === 'Security').emptyReason).toContain('TC-11');
  });

  it('retains ordinary Markdown source links in detailed steps and split case files', async () => {
    const source = '[design](https://example.org/design.md)';
    const { text, filePath } = await fixture('detailed');
    const changed = text.replace('1. Sort by Owner, ascending.', `1. Consult ${source}. Sort by Owner, ascending.`);
    expect(parsePlan({ text: changed, filePath }).cases[2].steps[0].text).toContain(source);
    const split = await fixture('split');
    const caseFiles = { ...await splitFiles(), 'cases/e2e.md': `#### Browse and run\n##### TC-09 [P0] Run (Library / authoring; automate: yes)\n1. Consult ${source}.\n   → Results load.\n` };
    expect(parsePlan({ ...split, caseFiles }).cases[0].steps[0].text).toContain(source);
  });

  it('reports unsupported reference-style split inclusions rather than dropping cases', async () => {
    const { text, filePath } = await fixture('split');
    const changed = text.replace('[Functional cases](cases/functional.md)', '[Functional cases][functional]\n\n[functional]: cases/functional.md');
    const caseFiles = await splitFiles();
    expect(() => parsePlan({ text: changed, filePath, caseFiles })).toThrow(filePath);
    expect(() => parsePlan({ text: changed, filePath, caseFiles })).toThrow('reference-style case link');
  });
});
