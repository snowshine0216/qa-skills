import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPlanApproved } from '../gates.mjs';
import { parsePlan } from '../parsePlan.mjs';
import { readRun } from '../readRun.mjs';
import { MODEL_TABLE_HEADING } from '../../../skills/qa-test-plan/scripts/lib/briefing/modelTable.mjs';
import { readPlan } from '../readPlan.mjs';
import { mkdtemp, readFile as readFileFs, rm, writeFile, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skill = resolve(root, 'skills/qa-test-plan');

describe('qa-test-plan skill budget', () => {
  it('is discoverable through the repository skill link and has required metadata', async () => {
    expect(await realpath(resolve(root, '.agents/skills/qa-test-plan'))).toBe(skill);
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    const frontmatter = text.match(/^---\n([\s\S]*?)\n---/m)?.[1] ?? '';
    expect(frontmatter).toMatch(/^name: qa-test-plan$/m);
    expect(frontmatter).toMatch(/^description: .+$/m);
    expect(frontmatter).toMatch(/^version: 0\.2\.1$/m);
    expect(frontmatter).toMatch(/^command: .+$/m);
    expect(frontmatter).toMatch(/^disable-model-invocation: true$/m);
    expect(text.trim().split('\n').length).toBeLessThanOrEqual(150);
    const supportFiles = [...text.matchAll(/\]\(((?:templates|references)\/[^)]+)\)/g)].map(([, path]) => path);
    expect([...new Set(supportFiles)].sort()).toEqual([
      'references/behavior-model.md',
      'references/coverage.md',
      'references/surfaces-and-objects.md',
      'references/variants-and-oracles.md',
      'templates/briefing.md',
      'templates/test-plan.md',
    ]);
  });

  it('routes a stateful report feature to the behavior model in one skeleton step, one Coverage row, the briefing and the freeze', async () => {
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    const skeleton = text.slice(text.indexOf('## Skeleton stage'), text.indexOf('## Detailed stage'));
    const modelSteps = skeleton.split('\n').filter(line => /^\d+\. /.test(line) && line.includes('](references/behavior-model.md)'));
    expect(modelSteps).toHaveLength(1);
    expect(modelSteps[0]).toMatch(/stateful Library report feature/i);
    expect(modelSteps[0]).toContain('check-model-coverage.mjs');
    expect(skeleton).toMatch(/freeze-draft\.mjs[^\n]*model\//);
    const planTemplate = await readFile(resolve(skill, 'templates/test-plan.md'), 'utf8');
    const coverage = planTemplate.slice(planTemplate.indexOf('## Coverage'), planTemplate.indexOf('## Cases'));
    expect(coverage.split('\n').filter(line => line.includes('](model/coverage.md)'))).toHaveLength(1);
    const briefing = await readFile(resolve(skill, 'templates/briefing.md'), 'utf8');
    expect(briefing).toContain(`${MODEL_TABLE_HEADING}\n`);
    expect(briefing).toContain('](model/coverage.md)');
    expect(briefing).toContain('| From | Step | To | Covered by |');
    expect(text).toMatch(/check-briefing\.mjs[^\n]*model\/coverage\.md/);
  });

  it('always pairs the plan with an owner briefing that highlights must-knows, dev alignment, and risks', async () => {
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    const planTemplate = await readFile(resolve(skill, 'templates/test-plan.md'), 'utf8');
    const briefing = await readFile(resolve(skill, 'templates/briefing.md'), 'utf8');
    expect(text).toMatch(/\]\(templates\/briefing\.md\)/);
    expect(text).toMatch(/always[^\n]*briefing\.md/i);
    expect(planTemplate).toMatch(/\]\(briefing\.md\)/);
    for (const heading of [
      '## The feature in 2 minutes', '## ★ Must-know', '## Align with developers',
      '## ⚠ Risks to watch', '## Objects to provide',
    ]) expect(briefing, heading).toContain(heading);
    expect(briefing).not.toMatch(/evidence[- ]IDs?|sidecars?|manifests?|hash(?:es)?/i);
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

  it('says when to close a plan as superseded or abandoned and never deletes its folder', async () => {
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    expect(text).toMatch(/`Status: superseded`[^\n]*`Superseded by: <folder>`[^\n]*platform folders[^\n]*new folder/i);
    expect(text).toMatch(/`Status: abandoned`[^\n]*owner stops/i);
    expect(text).toMatch(/never delete[^\n]*folder/i);
    expect(isPlanApproved({ status: 'superseded' })).toBe(false);
    expect(isPlanApproved({ status: 'abandoned' })).toBe(false);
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

describe('qa-test-run execution skill', () => {
  const runSkill = resolve(root, 'skills/qa-test-run');

  it('is linked, stays within its document budget, and routes detail to its four references', async () => {
    expect(await realpath(resolve(root, '.agents/skills/qa-test-run'))).toBe(runSkill);
    const text = await readFile(resolve(runSkill, 'SKILL.md'), 'utf8');
    const frontmatter = text.match(/^---\n([\s\S]*?)\n---/m)?.[1] ?? '';
    expect(frontmatter).toMatch(/^name: qa-test-run$/m);
    expect(frontmatter).toMatch(/^description: .+$/m);
    expect(frontmatter).toMatch(/^version: 0\.2\.0$/m);
    expect(frontmatter).toMatch(/^command: .+$/m);
    expect(frontmatter).toMatch(/^disable-model-invocation: true$/m);
    expect(text.trim().split('\n').length).toBeLessThanOrEqual(150);
    const refs = [...text.matchAll(/\]\((references\/[^)]+)\)/g)].map(([, path]) => path);
    expect([...new Set(refs)].sort()).toEqual([
      'references/api-execution.md',
      'references/execution-rules.md',
      'references/finding-template.md',
      'references/results-template.md',
    ]);
    await Promise.all([...new Set(refs)].map(path => readFile(resolve(runSkill, path), 'utf8')));
    expect((await lstat(resolve(root, '.agents/skills/qa-test-run'))).isSymbolicLink()).toBe(true);
  });

  it('keeps execution closed until the shared reader approves the plan', async () => {
    const text = await readFile(resolve(runSkill, 'SKILL.md'), 'utf8');
    expect(text).toMatch(/readPlan[\s\S]*isPlanApproved/);
    expect(text).toMatch(/status is exactly `approved`/);
    expect(text).toMatch(/before[\s\S]{0,70}(?:browser|UI|object)/i);
  });

  it.each(['initial', 'midrun', 'paused', 'finished'])(
    'keeps the %s live index readable by the shared run reader', async state => {
      const source = resolve(runSkill, `scripts/test/execution/fixtures/${state}.md`);
      const temp = await mkdtemp(resolve(tmpdir(), 'qa-test-run-'));
      try {
        await writeFile(resolve(temp, 'test-results.md'), await readFileFs(source, 'utf8'));
        const run = await readRun(temp);
        expect(run.runState.status).toBe(state === 'initial' || state === 'midrun' ? 'running' : state);
        expect(run.results).toHaveLength(2);
        expect(run.results.some(row => row.result === 'blocked')).toBe(state === 'paused');
        expect(run.findings.some(row => row.finding.includes('session blocker'))).toBe(state === 'paused');
        expect(run.findings.some(row => row.kind === 'tool')).toBe(state === 'midrun' || state === 'finished');
        expect(run.defectCandidates).toHaveLength(0);
        expect(run.automationCandidates).toHaveLength(0);
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    },
  );

  it('keeps finding examples self-contained at the point of failure', async () => {
    const example = await readFile(resolve(runSkill, 'scripts/test/execution/fixtures/finding-example.md'), 'utf8');
    for (const field of ['Environment', 'Build', 'Project', 'Browser', 'User env var', 'Role', 'URL', 'Object paths', 'Prerequisites', 'Steps', 'Expected', 'Actual', 'Attempts', 'Limits', 'Next action', 'Stopped cases']) {
      expect(example, field).toContain(field);
    }
    expect(example).toMatch(/20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  });

  it('keeps the rendered initial results template parseable by the shared reader', async () => {
    const source = await readFile(resolve(runSkill, 'references/results-template.md'), 'utf8');
    const template = source.match(/```markdown\n([\s\S]*?)\n```/)?.[1];
    expect(template).toBeTruthy();
    const values = {
      '<KEY>': 'DEMO-1086', '<feature>': 'Counter fixture', '<timestamp>': '2026-10-23 09:30',
      '<URL>': 'http://127.0.0.1:4173', '<build>': 'local fixture', '<project>': 'Synthetic',
      '<browser>': 'Chromium', '<ENV_VAR>': 'QA_FIXTURE_USER', '<role>': 'anonymous fixture',
      '<runtime>': 'code-engine', '<actual model or unavailable>': 'test fixture', '<name>': 'QA test runner',
      '<explanation>': 'Synthetic checkpoint.', '<group>': 'Counter', '<reason>': 'Awaiting TC-01.',
      '<suggested plan fix or lesson>': 'Synthetic fixture; no product claim.',
    };
    const rendered = Object.entries(values).reduce((text, [placeholder, value]) => text.replaceAll(placeholder, value), template);
    const temp = await mkdtemp(resolve(tmpdir(), 'qa-test-run-template-'));
    try {
      await writeFile(resolve(temp, 'test-results.md'), rendered);
      const run = await readRun(temp);
      expect(run.runState).toMatchObject({ status: 'running', currentCase: 'TC-01' });
      expect(run.results.map(row => row.result)).toEqual(['running', 'not run']);
      expect(run.summary.find(row => row.priority === 'P0')).toMatchObject({ notRun: 1, total: 2 });
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });

  it('provides a local browser fixture with persistent counter state and no external dependencies', async () => {
    const html = await readFile(resolve(runSkill, 'scripts/test/live/fixtures/index.html'), 'utf8');
    const js = await readFile(resolve(runSkill, 'scripts/test/live/fixtures/counter.js'), 'utf8');
    expect(html).toMatch(/<button[^>]*>Increase<\/button>/);
    expect(html).toMatch(/<button[^>]*>Reset<\/button>/);
    expect(html).toContain('visibleCount');
    expect(js).toMatch(/localStorage/);
    expect(js).toMatch(/#increase/);
    expect(js).toMatch(/#reset/);
    expect(`${html}\n${js}`).not.toMatch(/https?:\/\//i);
  });

  it('provides a synthetic two-case approved plan through the shared plan reader', async () => {
    const plan = await readPlan(resolve(runSkill, 'scripts/test/live/fixtures/approved-plan'));
    expect(plan.status).toBe('approved');
    expect(plan.cases.map(testCase => testCase.id)).toEqual(['TC-01', 'TC-02']);
    expect(plan.cases.map(testCase => testCase.expected)).toEqual([
      ['Count displays 1.', 'Count still displays 1.'],
      ['Count displays 0.', 'Count still displays 0.'],
    ]);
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
