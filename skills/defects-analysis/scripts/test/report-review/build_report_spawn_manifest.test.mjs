import { it, describe, expect } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

import {
  buildRawDefectFacts,
  buildRawPrFacts,
  buildSubagentPrompt,
  buildManifest,
  resolveRepoRoot,
} from '../../lib/report-review/build_report_spawn_manifest.mjs';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const SECTION_HEADINGS = [
  '## 1. Report Header',
  '## 2. Executive Summary',
  '## 3. Defect Breakdown by Status',
  '## 4. Risk Analysis by Functional Area',
  '## 5. Defect Analysis by Priority',
  '## 6. Code Change Analysis',
  '## 7. Residual Risk Assessment',
  '## 8. Recommended QA Focus Areas',
  '## 9. Test Environment Recommendations',
  '## 10. Verification Checklist for Release',
  '## 11. Conclusion',
  '## 12. Appendix: Defect Reference List',
];

const SAMPLE_JIRA_RAW = {
  issues: [
    {
      key: 'BCIN-7669',
      fields: {
        summary: 'Save fails on translated prompts',
        status: { name: 'Open' },
        priority: { name: 'High' },
        assignee: { displayName: 'Ada' },
        resolutiondate: null,
        comment: { comments: [] },
      },
    },
    {
      key: 'BCIN-7727',
      fields: {
        summary: 'Save-as loses library metadata',
        status: { name: 'In Progress' },
        priority: { name: 'Critical' },
        assignee: { displayName: 'Lin' },
        resolutiondate: null,
        comment: { comments: [] },
      },
    },
    {
      key: 'BCIN-8001',
      fields: {
        summary: 'Localized button label overflows',
        status: { name: 'Resolved' },
        priority: { name: 'Medium' },
        assignee: { displayName: 'Sam' },
        resolutiondate: '2026-03-10T12:00:00.000+0000',
        comment: { comments: [] },
      },
    },
  ],
};

const SAMPLE_PR_IMPACT_SUMMARY = {
  pr_count: 2,
  repos_changed: ['web-dossier', 'workstation-report-editor'],
  top_risky_prs: [
    {
      number: 12,
      repository: 'workstation-report-editor',
      risk_level: 'HIGH',
      summary: 'Touches prompt serialization and save flow',
      url: 'https://github.com/org/workstation-report-editor/pull/12',
      title: 'Fix prompt save retry logic',
    },
    {
      number: 44,
      repository: 'web-dossier',
      risk_level: 'MEDIUM',
      summary: 'Updates library metadata sync',
      url: 'https://github.com/org/web-dossier/pull/44',
      title: 'Sync library metadata on save-as',
    },
  ],
};

it('buildRawDefectFacts extracts key, url, title, priority, status, summary from jira_raw', () => {
  const facts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  expect(facts.length).toBe(3);

  const first = facts[0];
  expect(first.key).toBe('BCIN-7669');
  expect(first.url).toBe('https://jira.example.com/browse/BCIN-7669');
  expect(first.title).toBe('Save fails on translated prompts');
  expect(first.priority).toBe('High');
  expect(first.status).toBe('Open');
  expect(first.summary).toBe('Save fails on translated prompts');
});

it('buildRawDefectFacts handles missing assignee and resolutiondate gracefully', () => {
  const raw = {
    issues: [
      {
        key: 'X-1',
        fields: {
          summary: 'Test issue',
          status: { name: 'Open' },
          priority: { name: 'Low' },
          assignee: null,
          resolutiondate: null,
          comment: { comments: [] },
        },
      },
    ],
  };
  const facts = buildRawDefectFacts(raw, 'https://jira.example.com');
  expect(facts[0].key).toBe('X-1');
  expect(facts[0].status).toBe('Open');
});

it('buildRawPrFacts extracts number, url, title, repo, risk_level, summary', () => {
  const facts = buildRawPrFacts(SAMPLE_PR_IMPACT_SUMMARY);
  expect(facts.length).toBe(2);

  const first = facts[0];
  expect(first.number).toBe(12);
  expect(first.url).toBe('https://github.com/org/workstation-report-editor/pull/12');
  expect(first.title).toBe('Fix prompt save retry logic');
  expect(first.repo).toBe('workstation-report-editor');
  expect(first.risk_level).toBe('HIGH');
  expect(first.summary).toBe('Touches prompt serialization and save flow');
});

it('buildRawPrFacts returns empty array when no top_risky_prs', () => {
  const facts = buildRawPrFacts({ pr_count: 0 });
  expect(facts).toEqual([]);
});

it('buildSubagentPrompt contains all defect keys', () => {
  const defectFacts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  const prFacts = buildRawPrFacts(SAMPLE_PR_IMPACT_SUMMARY);
  const prompt = buildSubagentPrompt(
    { defects: defectFacts, prs: prFacts, routeKind: 'reporter_scope_single_key', runKey: 'BCIN-7289', runDir: '/tmp/run' },
    { generationRubric: '/skill/references/report-generation-rubric.md', reviewRubric: '/skill/references/report-review-rubric.md' },
    null,
    1,
  );
  expect(prompt).toMatch(/BCIN-7669/);
  expect(prompt).toMatch(/BCIN-7727/);
  expect(prompt).toMatch(/BCIN-8001/);
});

it('buildSubagentPrompt contains both rubric file paths', () => {
  const defectFacts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  const prFacts = buildRawPrFacts(SAMPLE_PR_IMPACT_SUMMARY);
  const prompt = buildSubagentPrompt(
    { defects: defectFacts, prs: prFacts, routeKind: 'reporter_scope_single_key', runKey: 'BCIN-7289', runDir: '/tmp/run' },
    { generationRubric: '/skill/references/report-generation-rubric.md', reviewRubric: '/skill/references/report-review-rubric.md' },
    null,
    1,
  );
  expect(prompt).toMatch(/report-generation-rubric\.md/);
  expect(prompt).toMatch(/report-review-rubric\.md/);
});

it('buildSubagentPrompt contains all 12 required section headings', () => {
  const defectFacts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  const prFacts = buildRawPrFacts(SAMPLE_PR_IMPACT_SUMMARY);
  const prompt = buildSubagentPrompt(
    { defects: defectFacts, prs: prFacts, routeKind: 'reporter_scope_single_key', runKey: 'BCIN-7289', runDir: '/tmp/run' },
    { generationRubric: '/skill/references/report-generation-rubric.md', reviewRubric: '/skill/references/report-review-rubric.md' },
    null,
    1,
  );
  for (const heading of SECTION_HEADINGS) {
    expect(prompt).toMatch(new RegExp(heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

it('buildSubagentPrompt includes review notes path on round > 1', () => {
  const defectFacts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  const prFacts = buildRawPrFacts(SAMPLE_PR_IMPACT_SUMMARY);
  const prompt = buildSubagentPrompt(
    { defects: defectFacts, prs: prFacts, routeKind: 'reporter_scope_single_key', runKey: 'BCIN-7289', runDir: '/tmp/run' },
    { generationRubric: '/skill/references/report-generation-rubric.md', reviewRubric: '/skill/references/report-review-rubric.md' },
    '/tmp/run/context/report_review_notes.md',
    2,
  );
  expect(prompt).toMatch(/report_review_notes\.md/);
});

it('buildSubagentPrompt does not include prior review instruction on round 1', () => {
  const defectFacts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  const prFacts = buildRawPrFacts(SAMPLE_PR_IMPACT_SUMMARY);
  const prompt = buildSubagentPrompt(
    { defects: defectFacts, prs: prFacts, routeKind: 'reporter_scope_single_key', runKey: 'BCIN-7289', runDir: '/tmp/run' },
    { generationRubric: '/skill/references/report-generation-rubric.md', reviewRubric: '/skill/references/report-review-rubric.md' },
    null,
    1,
  );
  expect(prompt).not.toMatch(/Prior Review Notes/);
});

it('buildSubagentPrompt specifies output file paths for draft and review artifacts', () => {
  const defectFacts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  const prFacts = buildRawPrFacts(SAMPLE_PR_IMPACT_SUMMARY);
  const prompt = buildSubagentPrompt(
    { defects: defectFacts, prs: prFacts, routeKind: 'reporter_scope_single_key', runKey: 'BCIN-7289', runDir: '/tmp/run' },
    { generationRubric: '/skill/references/report-generation-rubric.md', reviewRubric: '/skill/references/report-review-rubric.md' },
    null,
    1,
  );
  expect(prompt).toMatch(/BCIN-7289_REPORT_DRAFT\.md/);
  expect(prompt).toMatch(/report_review_notes\.md/);
  expect(prompt).toMatch(/report_review_delta\.md/);
});

it('buildRawDefectFacts handles defect_index.json format with flat defects array', () => {
  const defectIndex = {
    defects: [
      { key: 'BCFR-3828', summary: 'Save report shows unknown error', priority: 'High', status: 'Done' },
      { key: 'BCIN-7795', summary: 'Cancel prompt nav broken', priority: 'High', status: 'To Do' },
    ],
  };
  const facts = buildRawDefectFacts(defectIndex, 'https://jira.example.com');
  expect(facts.length).toBe(2);
  expect(facts[0].key).toBe('BCFR-3828');
  expect(facts[0].url).toBe('https://jira.example.com/browse/BCFR-3828');
  expect(facts[0].title).toBe('Save report shows unknown error');
  expect(facts[0].priority).toBe('High');
  expect(facts[0].status).toBe('Done');
  expect(facts[1].key).toBe('BCIN-7795');
  expect(facts[1].priority).toBe('High');
  expect(facts[1].status).toBe('To Do');
});

it('buildRawDefectFacts returns empty array when neither issues nor defects property exists', () => {
  const facts = buildRawDefectFacts({}, 'https://jira.example.com');
  expect(facts).toEqual([]);
});

it('buildRawDefectFacts excludes the feature/parent key row when featureKey is provided (defect_index format)', () => {
  const defectIndex = {
    defects: [
      { key: 'BCIN-8099', summary: 'Feature: tree view', priority: 'Highest', status: 'Validation In Progress' },
      { key: 'BCIN-8836', summary: 'cannot D&D', priority: 'High', status: 'Done' },
      { key: 'BCIN-8863', summary: 'shortcut ACL', priority: 'Low', status: 'To Do' },
    ],
  };
  const facts = buildRawDefectFacts(defectIndex, 'https://jira.example.com', 'BCIN-8099');
  expect(facts.map((d) => d.key)).toEqual(['BCIN-8836', 'BCIN-8863']);
});

it('buildRawDefectFacts excludes the feature/parent key row when featureKey is provided (jira_raw format)', () => {
  const facts = buildRawDefectFacts(
    {
      issues: [
        ...SAMPLE_JIRA_RAW.issues,
        { key: 'BCIN-7000', fields: { summary: 'Feature parent', status: { name: 'Validation In Progress' }, priority: { name: 'Highest' } } },
      ],
    },
    'https://jira.example.com',
    'BCIN-7000',
  );
  expect(facts.map((d) => d.key)).not.toContain('BCIN-7000');
  expect(facts.length).toBe(3);
});

it('buildRawDefectFacts keeps all rows when featureKey is not provided (back-compat)', () => {
  const facts = buildRawDefectFacts(SAMPLE_JIRA_RAW, 'https://jira.example.com');
  expect(facts.length).toBe(3);
});

it('build_report_spawn_manifest.mjs CLI excludes the run-key feature row from the defect table', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-spawn-exclude-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({ run_key: 'BCIN-7000', route_kind: 'reporter_scope_single_key', phase5_round: 0 }),
    );
    await writeFile(
      join(runDir, 'context', 'defect_index.json'),
      JSON.stringify({
        defects: [
          { key: 'BCIN-7000', summary: 'Feature parent', priority: 'Highest', status: 'Validation In Progress' },
          { key: 'BCIN-7669', summary: 'Save fails', priority: 'High', status: 'Done' },
        ],
      }),
    );
    await writeFile(
      join(runDir, 'context', 'pr_impact_summary.json'),
      JSON.stringify(SAMPLE_PR_IMPACT_SUMMARY),
    );

    const { spawnSync } = await import('node:child_process');
    const scriptPath = new URL('../../lib/report-review/build_report_spawn_manifest.mjs', import.meta.url).pathname;
    const result = spawnSync(process.execPath, [scriptPath, runDir, 'BCIN-7000'], {
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
      env: { ...process.env, JIRA_SERVER: 'https://jira.example.com' },
    });
    expect(result.status).toBe(0);

    const manifest = JSON.parse(await readFile(join(runDir, 'phase5_spawn_manifest.json'), 'utf8'));
    const task = manifest.requests[0].dispatch.args.task;
    const defectTable = task.slice(task.indexOf('### Defects'), task.indexOf('### Pull Requests'));
    expect(defectTable).not.toMatch(/\| BCIN-7000 \|/);
    expect(defectTable).toMatch(/\| BCIN-7669 \|/);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

it('buildManifest produces valid JSON with count=1 and one request', () => {
  const manifest = buildManifest('Do the task');
  expect(manifest.version).toBe(1);
  expect(manifest.source_kind).toBe('defects-analysis-report');
  expect(manifest.count).toBe(1);
  expect(manifest.requests.length).toBe(1);
  expect(manifest.requests[0].dispatch).toBeTruthy();
  expect(manifest.requests[0].dispatch.args).toBeTruthy();
  expect(manifest.requests[0].dispatch.args.task).toMatch(/Do the task/);
});

describe('buildManifest — agentName contract', () => {
  it('does not set agentName (dispatches as an unrestricted general-purpose agent)', () => {
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].dispatch.agentName).toBeUndefined();
  });

  it('has no model field', () => {
    const manifest = buildManifest('test prompt');
    expect(manifest.requests[0].dispatch).not.toHaveProperty('model');
  });

  it('never targets a report-only-contracted agent while the prompt asks it to write the report draft', async () => {
    // Regression test for the BCIN-8337 bug: agentName: 'qa-reviewer' was once
    // bolted onto this combined generate+self-review prompt without ever making
    // the prompt report-only, so the dispatched agent refused to write the draft
    // it was also being asked to produce. qa-reviewer's contract is report-only
    // by design (shared with qa-plan-orchestrator 5a/5b and qa-summary phase 4),
    // so this manifest must never name it.
    const reviewerAgentPath = join(
      resolveRepoRoot(),
      '.claude',
      'agents',
      'qa-reviewer.agent.md',
    );
    const reviewerGithubMirrorPath = join(
      resolveRepoRoot(),
      '.github',
      'agents',
      'qa-reviewer.agent.md',
    );
    const reviewerContract = await readFile(reviewerAgentPath, 'utf8');
    // SUBAGENT_RUNTIME=copilot (the repo default) dispatches from .github/agents/,
    // not .claude/agents/ — both must carry the same report-only contract checked below.
    const reviewerGithubMirror = await readFile(reviewerGithubMirrorPath, 'utf8');
    expect(reviewerGithubMirror).toBe(reviewerContract);
    expect(reviewerContract).toMatch(/do not edit the draft file/i);

    const reviewerNameMatch = reviewerContract.match(/^name:\s*(\S+)/m);
    expect(reviewerNameMatch).toBeTruthy();
    const reviewerAgentName = reviewerNameMatch[1];

    const prompt = buildSubagentPrompt(
      {
        defects: [],
        prs: [],
        routeKind: 'issue_class',
        runKey: 'BCIN-0000',
        runDir: '/tmp/run',
      },
      { generationRubric: '/tmp/gen.md', reviewRubric: '/tmp/review.md' },
      null,
      1,
    );
    expect(prompt).toMatch(/_REPORT_DRAFT\.md/);

    const manifest = buildManifest(prompt);
    expect(manifest.requests[0].dispatch.agentName).not.toBe(reviewerAgentName);
  });
});

it('build_report_spawn_manifest.mjs CLI writes manifest file and prints SPAWN_MANIFEST', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-spawn-manifest-'));
  await mkdir(join(runDir, 'context'), { recursive: true });
  await writeFile(
    join(runDir, 'task.json'),
    JSON.stringify({
      run_key: 'BCIN-7289',
      route_kind: 'reporter_scope_single_key',
      phase5_round: 0,
    }),
  );
  await writeFile(join(runDir, 'context', 'jira_raw.json'), JSON.stringify(SAMPLE_JIRA_RAW));
  await writeFile(
    join(runDir, 'context', 'feature_metadata.json'),
    JSON.stringify({
      feature_key: 'BCIN-7289',
      feature_title: 'Embed Library Report Editor',
      release_version: '26.04',
    }),
  );
  await writeFile(
    join(runDir, 'context', 'pr_impact_summary.json'),
    JSON.stringify(SAMPLE_PR_IMPACT_SUMMARY),
  );

  const { spawnSync } = await import('node:child_process');
  const scriptPath = new URL('../../lib/report-review/build_report_spawn_manifest.mjs', import.meta.url).pathname;
  const result = spawnSync(process.execPath, [scriptPath, runDir, 'BCIN-7289'], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, JIRA_SERVER: 'https://jira.example.com' },
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/SPAWN_MANIFEST:/);

  const manifestPath = join(runDir, 'phase5_spawn_manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  expect(manifest.count).toBe(1);
  expect(manifest.requests[0].dispatch.args.task).toMatch(/BCIN-7669/);

  await rm(runDir, { recursive: true, force: true });
});

describe('resolveRepoRoot', () => {
  // This test file lives at scripts/test/report-review/, so the repo root is five
  // directories up: report-review → test → scripts → defects-analysis → skills →
  // repo-root. Computed independently so the assertion cannot drift with the module.
  const repoRootFromTest = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');

  it('resolves to the actual repo root, not one level above it', () => {
    // The prior bug climbed three levels from SKILL_ROOT (skills/defects-analysis),
    // landing one directory ABOVE the repo root. This pins the correct 2-climb value.
    expect(resolveRepoRoot()).toBe(repoRootFromTest);
  });

  it('resolves to a directory that actually contains the skill and jira-cli', () => {
    // Semantic guard: loadJiraBaseUrl looks for repoRoot/skills/jira-cli/.env. The
    // buggy root pointed above the repo, where these paths do not exist, so the
    // JIRA base URL silently fell back to its placeholder.
    const root = resolveRepoRoot();
    expect(existsSync(join(root, 'skills', 'jira-cli'))).toBe(true);
    expect(existsSync(join(root, 'skills', 'defects-analysis', 'scripts'))).toBe(true);
  });
});
