import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { resolveJiraBaseUrl } from './resolve_jira_base_url.mjs';
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Repo root is two directories above the skill root (skills/defects-analysis →
// skills → repo). An earlier version climbed three, landing one level above the
// repo, so loadJiraBaseUrl's .env candidates never resolved and the JIRA base URL
// silently fell back to its placeholder.
export function resolveRepoRoot() {
  return join(SKILL_ROOT, '..', '..');
}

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

export function buildRawDefectFacts(jiraRaw, jiraBaseUrl, featureKey) {
  // The feature/parent ticket (run key) is kept in jira_raw/defect_index for title
  // extraction and PR-link harvesting, but it is NOT a defect and must never be
  // counted or reported as one.
  const isFeatureKey = (key) => featureKey != null && key === featureKey;
  // defect_index.json format: { defects: [{ key, priority, status, summary, ... }] }
  if (Array.isArray(jiraRaw.defects)) {
    return jiraRaw.defects
      .filter((d) => !isFeatureKey(d.key))
      .map((d) => ({
        key: d.key,
        url: `${jiraBaseUrl}/browse/${d.key}`,
        title: d.summary ?? '',
        priority: d.priority ?? 'Unknown',
        status: d.status ?? 'Unknown',
        summary: d.summary ?? '',
      }));
  }
  // jira_raw.json format: { issues: [{ key, fields: { priority, status, summary } }] }
  return (jiraRaw.issues || [])
    .filter((issue) => !isFeatureKey(issue.key))
    .map((issue) => ({
      key: issue.key,
      url: `${jiraBaseUrl}/browse/${issue.key}`,
      title: issue.fields?.summary ?? '',
      priority: issue.fields?.priority?.name ?? 'Unknown',
      status: issue.fields?.status?.name ?? 'Unknown',
      summary: issue.fields?.summary ?? '',
    }));
}

export function buildRawPrFacts(prImpactSummary) {
  return (prImpactSummary?.top_risky_prs || []).map((pr) => ({
    number: pr.number,
    url: pr.url ?? '',
    title: pr.title ?? '',
    repo: pr.repository ?? '',
    risk_level: pr.risk_level ?? 'MEDIUM',
    summary: pr.summary ?? '',
  }));
}

export function buildSubagentPrompt(facts, rubricPaths, reviewNotesPath, round) {
  const { defects, prs, routeKind, runKey, runDir } = facts;
  const isRelease = routeKind === 'reporter_scope_release';

  const defectTable = [
    '| Key | URL | Title | Priority | Status |',
    '|-----|-----|-------|----------|--------|',
    ...defects.map((d) => `| ${d.key} | ${d.url} | ${d.title} | ${d.priority} | ${d.status} |`),
  ].join('\n');

  const prTable =
    prs.length > 0
      ? [
          '| # | URL | Title | Repo | Risk Level | Summary |',
          '|---|-----|-------|------|------------|---------|',
          ...prs.map((p) => `| ${p.number} | ${p.url} | ${p.title} | ${p.repo} | ${p.risk_level} | ${p.summary} |`),
        ].join('\n')
      : '_No PRs provided._';

  const priorReviewBlock =
    round > 1 && reviewNotesPath
      ? `\n## Prior Review Notes (Round ${round - 1})\n\nRead the prior review notes at: \`${reviewNotesPath}\`\nAddress every failing criterion before writing the new draft.\n`
      : '';

  const reportType = isRelease ? 'release' : 'feature';
  const sectionList = SECTION_HEADINGS.map((h) => `- \`${h}\``).join('\n');

  return `# Report Generation + Self-Review Task (Round ${round})

## Role
You are a QA risk analyst generating a ${reportType} defect analysis report. You must also self-review the report you produce.

## Required References (read before writing)

1. Report generation rules: \`${rubricPaths.generationRubric}\`
2. Review criteria: \`${rubricPaths.reviewRubric}\`
${priorReviewBlock}
## Run Context

- Run key: \`${runKey}\`
- Run directory: \`${runDir}\`
- Report type: ${reportType}

## Raw Facts (use only this data — do not fabricate)

### Defects
${defectTable}

### Pull Requests
${prTable}

## Required Output Files

Write exactly these three files:

1. \`${runDir}/${runKey}_REPORT_DRAFT.md\` — the complete report
2. \`${runDir}/context/report_review_notes.md\` — per-criterion self-review (see review rubric)
3. \`${runDir}/context/report_review_delta.md\` — blocking findings + terminal verdict

## Report Structure

The report must contain all 12 sections with exact headings:
${sectionList}

Follow the generation rubric for what each section must contain.

## Self-Review Instructions

After writing the draft:
1. Read \`${rubricPaths.reviewRubric}\` and evaluate each criterion against the draft
2. Write \`${runDir}/context/report_review_notes.md\` with per-criterion verdicts (pass/fail)
3. Write \`${runDir}/context/report_review_delta.md\` with blocking findings and one terminal verdict:
   - \`- accept\` if all criteria pass
   - \`- return phase5\` if any criterion fails

Do not mark as \`accept\` if any criterion fails. Be strict.
`;
}

// No agentName: this prompt asks the dispatched agent to both write the report
// draft AND self-review it, which is incompatible with qa-reviewer's report-only
// contract (shared with qa-plan-orchestrator 5a/5b and qa-summary phase 4). Leaving
// agentName unset dispatches an unrestricted general-purpose agent instead.
export function buildManifest(prompt) {
  return {
    version: 1,
    source_kind: 'defects-analysis-report',
    count: 1,
    requests: [
      buildDispatchRequest({
        args: {
          task: prompt,
          mode: 'run',
          runtime: 'subagent',
        },
      }),
    ],
  };
}

// Accepts JIRA_SERVER and JIRA_BASE_URL, from the environment or any candidate env
// file. Shared with phase5.sh so the two resolvers cannot drift apart — accepting only
// JIRA_SERVER, and only under workspace-reporter/, silently pointed every generated
// issue link at the https://jira.example.com placeholder.
function loadJiraBaseUrl(repoRoot) {
  return resolveJiraBaseUrl({
    envFilePaths: [
      join(repoRoot, 'skills', 'jira-cli', '.env'),
      join(repoRoot, '.env'),
      join(repoRoot, 'workspace-reporter', '.env'),
    ],
  });
}

async function main() {
  const [runDir, runKey] = process.argv.slice(2);
  if (!runDir || !runKey) {
    process.stderr.write('Usage: build_report_spawn_manifest.mjs <run-dir> <run-key>\n');
    process.exit(1);
  }

  const taskRaw = await readFile(join(runDir, 'task.json'), 'utf8');
  const task = JSON.parse(taskRaw);
  const routeKind = task.route_kind ?? '';
  const round = (task.phase5_round ?? 0) + 1;

  const repoRoot = resolveRepoRoot();
  const jiraBaseUrl = loadJiraBaseUrl(repoRoot);

  const jiraRaw = await (async () => {
    const indexPath = join(runDir, 'context', 'defect_index.json');
    try {
      return JSON.parse(await readFile(indexPath, 'utf8'));
    } catch {
      return JSON.parse(await readFile(join(runDir, 'context', 'jira_raw.json'), 'utf8'));
    }
  })();

  const prImpactSummary = await (async () => {
    try {
      return JSON.parse(await readFile(join(runDir, 'context', 'pr_impact_summary.json'), 'utf8'));
    } catch {
      return {};
    }
  })();

  const featureKey = await (async () => {
    try {
      const meta = JSON.parse(await readFile(join(runDir, 'context', 'feature_metadata.json'), 'utf8'));
      return meta.feature_key ?? runKey;
    } catch {
      return runKey;
    }
  })();

  const defects = buildRawDefectFacts(jiraRaw, jiraBaseUrl, featureKey);
  const prs = buildRawPrFacts(prImpactSummary);

  const rubricPaths = {
    generationRubric: join(SKILL_ROOT, 'references', 'report-generation-rubric.md'),
    reviewRubric: join(SKILL_ROOT, 'references', 'report-review-rubric.md'),
  };

  const reviewNotesPath =
    round > 1 ? join(runDir, 'context', 'report_review_notes.md') : null;

  const prompt = buildSubagentPrompt(
    { defects, prs, routeKind, runKey, runDir },
    rubricPaths,
    reviewNotesPath,
    round,
  );
  const manifest = buildManifest(prompt);

  const manifestPath = join(runDir, 'phase5_spawn_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`);
}

const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })();
if (process.argv[1] && fileURLToPath(import.meta.url) === _realArgv1) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  });
}
