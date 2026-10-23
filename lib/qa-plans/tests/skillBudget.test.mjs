import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPlanApproved } from '../gates.mjs';
import { parsePlan } from '../parsePlan.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skill = resolve(root, 'skills/qa-test-plan');

describe('qa-test-plan skill budget', () => {
  it('is discoverable through the repository skill link and has required metadata', async () => {
    expect(await realpath(resolve(root, '.agents/skills/qa-test-plan'))).toBe(skill);
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    const frontmatter = text.match(/^---\n([\s\S]*?)\n---/m)?.[1] ?? '';
    expect(frontmatter).toMatch(/^name: qa-test-plan$/m);
    expect(frontmatter).toMatch(/^description: .+$/m);
    expect(frontmatter).toMatch(/^version: 0\.1\.0$/m);
    expect(frontmatter).toMatch(/^command: .+$/m);
    expect(frontmatter).toMatch(/^disable-model-invocation: true$/m);
    expect(text.trim().split('\n').length).toBeLessThanOrEqual(150);
    const supportFiles = [...text.matchAll(/\]\(((?:templates|references)\/[^)]+)\)/g)].map(([, path]) => path);
    expect(new Set(supportFiles).size).toBe(3);
  });

  it('keeps the plan template free of pipeline machinery vocabulary', async () => {
    const template = await readFile(resolve(skill, 'templates/test-plan.md'), 'utf8');
    expect(template).not.toMatch(/evidence[- ]IDs?|sidecars?|manifests?|hash(?:es)?/i);
  });

  it('keeps detailed-stage entry separate from final plan approval', async () => {
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    expect(text).toMatch(/only when[^\n]*skeleton-approved/i);
    expect(text).toMatch(/owner alone opens the detailed stage/i);
    expect(text).toMatch(/explicitly saying so in chat/i);
    expect(text).toMatch(/Status: detailed/i);
    expect(isPlanApproved({ status: 'skeleton-approved' })).toBe(false);
    expect(isPlanApproved({ status: 'detailed' })).toBe(false);
    expect(isPlanApproved({ status: 'approved' })).toBe(true);
  });

  it('accepts explicit synthetic skeleton approval as detailed-stage input while execution stays closed', () => {
    const unauthorized = parsePlan(planDocument(`### Functional\n#### Checks\n${detailedCase(1)}`, 'skeleton'));
    expect(isPlanApproved(unauthorized)).toBe(false);

    const source = planDocument(`### Functional\n#### Checks\n${detailedCase(1)}`, 'skeleton-approved');
    const approvedSkeleton = parsePlan(source);
    expect(approvedSkeleton.status).toBe('skeleton-approved');
    expect(isPlanApproved(approvedSkeleton)).toBe(false);

    const staged = parsePlan({ ...source, text: source.text.replace('Status: skeleton-approved', 'Status: detailed') });
    expect(staged.cases.map(item => item.id)).toEqual(approvedSkeleton.cases.map(item => item.id));
    expect(isPlanApproved(staged)).toBe(false);
    expect(isPlanApproved({ status: 'approved' })).toBe(true);
  });

  it('states complete detailed object, environment, case, regression, and exit contracts', async () => {
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    const template = await readFile(resolve(skill, 'templates/test-plan.md'), 'utf8');
    const objects = await readFile(resolve(skill, 'references/surfaces-and-objects.md'), 'utf8');
    expect(text).toMatch(/strategy-object-inventory[^\n]*(?:query|inventory)/i);
    expect(text).toMatch(/name-only[^\n]*existence[^\n]*capability/i);
    expect(text).toMatch(/to-create \(unverified\)/i);
    expect(text).toMatch(/Pre:[^\n]*numbered steps/i);
    expect(text).toMatch(/Repeat with/i);
    expect(text).toMatch(/40 cases[^\n]*600 lines/i);
    expect(template).toMatch(/## Test objects/);
    expect(template).toMatch(/## Environment and data/);
    expect(template).toMatch(/## Regression/);
    expect(template).toMatch(/## Exit criteria/);
    expect(template).toMatch(/Leave the detailed-stage sections below untouched until the owner approves the skeleton/i);
    expect(objects).toMatch(/environment-variable name/i);
  });

  it.each([40, 41])('keeps %i detailed cases parseable in the shared reader', async count => {
    const blocks = Array.from({ length: count }, (_, index) => detailedCase(index + 1)).join('\n');
    const caseTree = count === 40
      ? `### Functional\n#### Checks\n${blocks}`
      : '### Functional\n[Functional cases](cases/functional.md)';
    const { text, filePath } = planDocument(caseTree);
    const caseFiles = count === 41 ? { 'cases/functional.md': `### Functional\n#### Checks\n${blocks}` } : {};
    const plan = parsePlan({ text, filePath, caseFiles });
    expect(plan.cases).toHaveLength(count);
    expect(plan.cases.every(item => item.pre && item.steps.length === 1 && item.steps[0].expected.length === 1)).toBe(true);
    expect(count === 41 ? plan.cases[40].id : plan.cases[39].id).toBe(`TC-${String(count).padStart(2, '0')}`);
  });

  it('reads all four object statuses and their case usage from the detailed table', () => {
    const { text, filePath } = planDocument(`### Functional\n#### Checks\n${detailedCase(1)}`);
    const plan = parsePlan({ text, filePath });
    expect(plan.testObjects.map(object => object.status)).toEqual([
      'existing', 'to-create', 'to-create (unverified)', 'prerequisite',
    ]);
    expect(plan.testObjects.every(object => object.usedBy === 'TC-01')).toBe(true);
    expect(plan.testObjects[0].where).toContain('existence, not capability');
    expect(plan.testObjects[3].where).toBe('Env var QA_USER; read access.');
  });

  it('reads linked case files after a 601-line detail body while retaining plan index sections', () => {
    const longCase = `${detailedCase(1, 298)}\n   Additional expected detail.`;
    const { text, filePath } = planDocument('### Functional\n[cases](cases/functional.md)');
    const caseFiles = { 'cases/functional.md': `### Functional\n#### Checks\n${longCase}` };
    const plan = parsePlan({ text, filePath, caseFiles });
    expect(caseFiles['cases/functional.md'].split('\n')).toHaveLength(601);
    expect(plan.cases).toHaveLength(1);
    expect(plan.cases[0].steps).toHaveLength(298);
    expect(text).toMatch(/## Context[\s\S]*## Open questions[\s\S]*## Assumptions[\s\S]*## Scope[\s\S]*## Risks[\s\S]*## Coverage[\s\S]*## Test objects[\s\S]*## Environment and data[\s\S]*## Cases[\s\S]*## Regression[\s\S]*## Exit criteria/);
  });
});

function detailedCase(number, stepCount = 1) {
  const id = `TC-${String(number).padStart(2, '0')}`;
  const steps = Array.from({ length: stepCount }, (_, index) => `${index + 1}. Perform check ${index + 1}.\n   → Expected result ${index + 1}.`).join('\n');
  return `##### ${id} [P1] Check ${number} (Library Report / consumption; automate: yes)\nPre: the report is open.\n${steps}`;
}

function planDocument(caseTree, status = 'detailed') {
  return {
    filePath: '/tmp/qa-plan-fixture/test-plan.md',
    text: `# Synthetic test plan\n\nStatus: ${status}\nOwner: synthetic acceptance fixture · Release: test · Jira: DEMO-1083 · Design: no design\n\n## Context\n- Synthetic input.\n\n## Open questions\n- None.\n\n## Assumptions\n- None.\n\n## Scope\n- In: reader acceptance.\n- Out: production behavior.\n\n## Risks\n| Risk | Impact | Likelihood | Covered by |\n| --- | --- | --- | --- |\n| None | None | None | TC-01 |\n\n## Coverage\n| Source | Requirement / risk | Cases |\n| --- | --- | --- |\n| Synthetic | Detailed reader contract | TC-01 |\n\n## Test objects\n| Object | Kind | Status | Where / how to create | Used by |\n| --- | --- | --- | --- | --- |\n| QA_SAMPLE | report | existing | Inventory name-only match proves existence, not capability. | TC-01 |\n| QA_NEW | folder | to-create | Verified recipe. | TC-01 |\n| QA_UNKNOWN | report | to-create (unverified) | Recipe is unverified. | TC-01 |\n| QA_USER | account | prerequisite | Env var QA_USER; read access. | TC-01 |\n\n## Environment and data\n- Env: QA_ENV_URL; build: test; browser: current Chrome; data: synthetic.\n\n## Cases\n${caseTree}\n\n## Regression\n- Re-run adjacent report browser and filter suites.\n\n## Exit criteria\n- All P0 pass; P1 results recorded; blockers resolved or waived.\n`,
  };
}
