# qa-summary: Feature Overview, Defect Count, and Title Fixes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix three bugs in `skills/qa-summary` so the Feature Overview table is populated from the QA plan header, the feature key is excluded from defect counts, and the Confluence page title becomes `<KEY>: <feature name>`.

**Architecture:** Three independent fixes wired through the existing phase 1 / phase 2 / phase 5 pipeline. (1) `buildFeatureOverviewTable` learns to read the plan's header block and maps `Conflunce Link` to SE Design. (2) The defect-summary LLM prompt is told to exclude the feature key, with a deterministic post-filter in phase 2 `--post` as the safety net. (3) Phase 1 caches a feature name parsed from the plan H1 when Jira returns null; phase 5 emits a colon-separated title.

**Tech Stack:** Node.js 22 ESM, vitest, native `fetch`, no new dependencies. Tests live under `skills/qa-summary/scripts/test/`.

**Spec:** `docs/superpowers/specs/2026-05-14-qa-summary-overview-and-title-fixes-design.md`

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs` | Modify | Add `extractPlanHeader`; extend `SUMMARY_KEY_ALIASES` with design aliases; capture `feature_name`; render Feature row with em-dash suffix; expose new `'planner_header'` source value. |
| `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs` | Modify | Add tests for header-source parsing, Conflunce Link → SE Design mapping, em-dash Feature row, source field. |
| `skills/qa-summary/scripts/lib/buildDefectSummary.mjs` | Modify | Filter feature key from `extractDefectsFromJira` and `extractPrsFromDefectSources`. |
| `skills/qa-summary/scripts/test/buildDefectSummary.test.mjs` | Create | New test file: feature-key exclusion. |
| `skills/qa-summary/scripts/lib/build_defect_summary_spawn_manifest.mjs` | Modify | Add prompt rule: exclude the feature key from `defects[]`. |
| `skills/qa-summary/scripts/lib/phase2.mjs` | Modify | In `--post`, deterministically strip feature key from `defect_summary.json` and recompute counts. |
| `skills/qa-summary/scripts/test/phase2_feature_key_filter.test.mjs` | Create | Test the deterministic post-filter. |
| `skills/qa-summary/scripts/lib/phase1.mjs` | Modify | If `fetchJiraFeatureMeta` returns `summary: null`, fall back to plan H1 (then to `**Feature:**` line) and cache into `jira_feature_meta.json`. |
| `skills/qa-summary/scripts/test/phase1.test.mjs` | Modify | Add test for the H1 fallback path. |
| `skills/qa-summary/scripts/lib/phase5.mjs` | Modify | Change title format from `${KEY} ${summary}` to `${KEY}: ${summary}` at line 356. |
| `skills/qa-summary/scripts/test/phase5_title_fallback.test.mjs` | Modify | Update asserted title from `FEAT-777 Live Jira Summary` to `FEAT-777: Live Jira Summary`. |
| `skills/qa-summary/SKILL.md` | Modify | Update title doc string: `<ISSUE_KEY> <Jira summary>` → `<ISSUE_KEY>: <Jira summary>`. |

---

## Conventions for every task

- Run from repo root: `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/eager-visvesvaraya-f32f20`.
- Tests use vitest. Run a single file: `npx vitest run skills/qa-summary/scripts/test/<file>.test.mjs`.
- All edits must respect the CLAUDE.md rules — `const` by default, no mutation of parameters, pure helpers separated from I/O.
- Commit after each task. Subject line uses the existing repo's `fix(qa-summary):` / `feat(qa-summary):` / `test(qa-summary):` prefix style.

---

## Task 1: Add `extractPlanHeader` helper

**Files:**
- Modify: `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`
- Modify: `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`

The plan header is the prose between the H1 and either the first `---` separator or the first `## ` section heading, whichever comes first. Both terminators must be supported because plan generators vary.

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs` (above the closing of the file, after the last `});` of the existing describe block, add a new describe block):

```js
import { extractPlanHeader } from '../lib/buildFeatureOverviewTable.mjs';

describe('extractPlanHeader', () => {
  it('returns text from H1 up to the first --- separator', () => {
    const plan = [
      '# Feature QA Plan — BCIN-7624: Browse Attributes',
      '',
      '**Feature:** Browse Attributes/Elements inside a User Hierarchy',
      '**Release:** 26.06 (2026-06-18)',
      '**Conflunce Link:** https://example.atlassian.net/wiki/spaces/X/pages/1',
      '',
      '---',
      '',
      '- EndToEnd',
      '    - some scenario',
    ].join('\n');
    const header = extractPlanHeader(plan);
    expect(header).toContain('# Feature QA Plan — BCIN-7624');
    expect(header).toContain('**Feature:** Browse Attributes/Elements inside a User Hierarchy');
    expect(header).toContain('**Release:** 26.06 (2026-06-18)');
    expect(header).toContain('**Conflunce Link:**');
    expect(header).not.toContain('- EndToEnd');
  });

  it('returns text from H1 up to the first ## section when no --- separator exists', () => {
    const plan = [
      '# Feature QA Plan — FEAT-1: Some feature',
      '**Feature:** Some feature',
      '**Release:** v1',
      '',
      '## Scenarios',
      '',
      '- scenario one',
    ].join('\n');
    const header = extractPlanHeader(plan);
    expect(header).toContain('**Feature:** Some feature');
    expect(header).toContain('**Release:** v1');
    expect(header).not.toContain('## Scenarios');
    expect(header).not.toContain('scenario one');
  });

  it('returns empty string for empty or null input', () => {
    expect(extractPlanHeader('')).toBe('');
    expect(extractPlanHeader(null)).toBe('');
    expect(extractPlanHeader(undefined)).toBe('');
  });

  it('returns the whole document if there is no separator and no ## heading', () => {
    const plan = [
      '# Title',
      '**Feature:** Only',
    ].join('\n');
    expect(extractPlanHeader(plan)).toBe(plan);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`
Expected: 4 failures with `extractPlanHeader is not a function` (or similar import error).

- [ ] **Step 3: Add the helper and export it**

Open `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`. After the `extractHeadingSection` function (around line 51), insert this new helper:

```js
export function extractPlanHeader(markdown) {
  if (!markdown) return '';
  const lines = String(markdown).split('\n');
  const collected = [];
  for (const line of lines) {
    if (line.trim() === '---') break;
    if (/^##\s/.test(line)) break;
    collected.push(line);
  }
  return collected.join('\n');
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`
Expected: All previously failing tests pass; existing tests still pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs \
        skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs
git commit -m "feat(qa-summary): add extractPlanHeader helper for plan header parsing"
```

---

## Task 2: Extend `SUMMARY_KEY_ALIASES` with design-link aliases

**Files:**
- Modify: `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`
- Modify: `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`

Map the planner's `**Conflunce Link:**` (typo), plus normalized variants, to the `se_design` row. UX Design alias is added preemptively so a future plan can populate it explicitly.

- [ ] **Step 1: Write the failing tests**

Add this describe block to `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`:

```js
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('buildFeatureOverviewTable — design-link aliases', () => {
  it('maps **Conflunce Link:** to SE Design row when plan header has it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — BCIN-7624: Browse',
        '**Feature:** Browse Attributes/Elements inside a User Hierarchy',
        '**Release:** 26.06',
        '**Conflunce Link:** https://example.atlassian.net/wiki/spaces/X/pages/1',
        '',
        '---',
        '',
        '## Scenarios',
        '- something',
      ].join('\n'), 'utf8');

      const result = await buildFeatureOverviewTable({
        featureKey: 'BCIN-7624',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
        jiraBaseUrl: null,
      });
      expect(result.markdown).toContain('| SE Design | https://example.atlassian.net/wiki/spaces/X/pages/1 |');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('maps correctly-spelled **Confluence Link:** to SE Design row', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — FEAT-1: Foo',
        '**Confluence Link:** https://example.atlassian.net/wiki/x',
        '',
        '---',
      ].join('\n'), 'utf8');

      const result = await buildFeatureOverviewTable({
        featureKey: 'FEAT-1',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
      });
      expect(result.markdown).toContain('| SE Design | https://example.atlassian.net/wiki/x |');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`
Expected: Two new failures asserting the SE Design row content. (Task 1 helper exists but `buildFeatureOverviewTable` doesn't read the plan header yet.)

- [ ] **Step 3: Extend `SUMMARY_KEY_ALIASES` and add `planMarkdown` read path**

In `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`, replace the `SUMMARY_KEY_ALIASES` constant with the extended version:

```js
const SUMMARY_KEY_ALIASES = {
  feature: 'feature',
  feature_id: 'feature',
  release: 'release',
  release_version: 'release',
  qa_owner: 'qa_owner',
  se_design: 'se_design',
  ux_design: 'ux_design',
  confluence_link: 'se_design',
  conflunce_link: 'se_design',
  design_link: 'se_design',
  design: 'se_design',
};
```

Then update `normalizeFeatureOverviewRows` to consult plan-header rows. Change the function signature to accept `planHeaderMarkdown` and add the lookup. Replace the function body so the precedence is `plan section → plan header → summary metadata → jira meta → pending`:

```js
function normalizeFeatureOverviewRows({ featureKey, parsedRows, planHeaderMarkdown, summaryMarkdown, jiraMetadata, jiraBaseUrl }) {
  const baseUrl = jiraBaseUrl ? jiraBaseUrl.replace(/\/+$/, '') : null;
  const planRowsByKey = buildRowLookup(parsedRows);
  const planHeaderRowsByKey = buildRowLookup(parseSummaryMetadataRows(planHeaderMarkdown));
  const summaryRowsByKey = buildRowLookup(parseSummaryMetadataRows(summaryMarkdown));
  const result = [];
  for (const { label, key } of REQUIRED_ROWS) {
    if (key === 'feature') {
      const featureValue = baseUrl
        ? `[${featureKey}](${baseUrl}/browse/${featureKey})`
        : featureKey;
      result.push({ label, value: featureValue, usedPending: false });
      continue;
    }
    const existing = planRowsByKey[key] ?? planHeaderRowsByKey[key] ?? summaryRowsByKey[key];
    const jiraValue = jiraMetadata?.[key] ?? null;
    if (existing && existing.value && !existing.value.includes('[PENDING]')) {
      result.push({ ...existing, usedPending: false });
    } else if (jiraValue) {
      result.push({ label, value: String(jiraValue), usedPending: false });
    } else {
      const pendingMsg = key === 'se_design' || key === 'ux_design'
        ? '[PENDING — No SE Design or UX Design available.]'
        : `[PENDING — ${label} not provided in planner artifact.]`;
      result.push({ label, value: pendingMsg, usedPending: true });
    }
  }
  const featureFallbackValue = baseUrl
    ? `[${featureKey}](${baseUrl}/browse/${featureKey})`
    : featureKey;
  if (result.length === 0) {
    result.push({ label: 'Feature', value: featureFallbackValue, usedPending: false });
  }
  const first = result[0];
  if (!first || first.label !== 'Feature') {
    const featRow = result.find((r) => r.label === 'Feature') ?? { label: 'Feature', value: featureFallbackValue, usedPending: false };
    const others = result.filter((r) => r.label !== 'Feature');
    return [featRow, ...others];
  }
  return result;
}
```

Then update the main `buildFeatureOverviewTable` function to extract the plan header and pass it in. Replace lines that compute the source enum and call `normalizeFeatureOverviewRows`:

```js
  const section = extractHeadingSection(planMarkdown, '### 1. Feature Overview');
  const parsedRows = section ? parseFeatureOverviewTable(section) : null;
  const planHeaderMarkdown = extractPlanHeader(planMarkdown);
  const planHeaderRows = parseSummaryMetadataRows(planHeaderMarkdown);
  const metadataRows = parseSummaryMetadataRows(summaryMarkdown);
  const normalizedRows = normalizeFeatureOverviewRows({
    featureKey,
    parsedRows,
    planHeaderMarkdown,
    summaryMarkdown,
    jiraMetadata,
    jiraBaseUrl,
  });

  const source = section
    ? 'planner_section'
    : planHeaderRows.length > 0
      ? 'planner_header'
      : metadataRows.length > 0
        ? 'planner_metadata'
        : 'fallback_default';

  return {
    markdown: renderFeatureOverviewSection(normalizedRows),
    metadata: {
      source,
      table_path: `runs/${featureKey}/context/feature_overview_table.md`,
      fallback_used: source === 'fallback_default',
      missing_fields: normalizedRows.filter((r) => r.usedPending).map((r) => r.label),
      updated_at: new Date().toISOString(),
    },
  };
```

Note: `fallback_used` flips from the prior `!section` form to `source === 'fallback_default'` so it stays accurate when plan-header parsing succeeds.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`
Expected: All tests pass — the two new ones for design-link aliases, plus all existing tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs \
        skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs
git commit -m "feat(qa-summary): parse plan header for Feature Overview metadata"
```

---

## Task 3: Capture `feature_name` and render Feature row with em-dash suffix

**Files:**
- Modify: `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`
- Modify: `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`

The `**Feature:**` line in the plan header carries the descriptive name. Capture it and append to the Feature row so users see `[BCIN-7624](url) — Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)`.

- [ ] **Step 1: Write the failing tests**

Add a new describe block to `skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`:

```js
describe('buildFeatureOverviewTable — feature_name extraction', () => {
  it('renders Feature row with em-dash suffix from the first **Feature:** line', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — BCIN-7624: Browse Attributes',
        '**Feature:** Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)',
        '**Release:** 26.06',
        '**Feature:** BCIN-7624',
        '',
        '---',
      ].join('\n'), 'utf8');

      const result = await buildFeatureOverviewTable({
        featureKey: 'BCIN-7624',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
        jiraBaseUrl: 'https://example.atlassian.net',
      });
      expect(result.markdown).toContain(
        '| Feature | [BCIN-7624](https://example.atlassian.net/browse/BCIN-7624) — Browse Attributes/Elements inside a User Hierarchy (Library Report Editor) |'
      );
      expect(result.featureName).toBe(
        'Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)'
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('renders Feature row as bare hyperlink when no descriptive **Feature:** line exists', async () => {
    const result = await buildFeatureOverviewTable({
      featureKey: 'FEAT-1',
      planPath: null,
      summaryPath: null,
      jiraMetadata: null,
      jiraBaseUrl: 'https://example.atlassian.net',
    });
    expect(result.markdown).toContain('| Feature | [FEAT-1](https://example.atlassian.net/browse/FEAT-1) |');
    expect(result.markdown).not.toContain(' — ');
    expect(result.featureName).toBe(null);
  });

  it('ignores **Feature:** value when it equals the feature key', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-overview-'));
    try {
      const planPath = join(root, 'qa_plan_final.md');
      await writeFile(planPath, [
        '# Feature QA Plan — FEAT-2: Foo',
        '**Feature:** FEAT-2',
        '',
        '---',
      ].join('\n'), 'utf8');
      const result = await buildFeatureOverviewTable({
        featureKey: 'FEAT-2',
        planPath,
        summaryPath: null,
        jiraMetadata: null,
        jiraBaseUrl: 'https://example.atlassian.net',
      });
      expect(result.markdown).toContain('| Feature | [FEAT-2](https://example.atlassian.net/browse/FEAT-2) |');
      expect(result.markdown).not.toContain(' — ');
      expect(result.featureName).toBe(null);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`
Expected: Three new failures — feature row missing em-dash, `result.featureName` undefined.

- [ ] **Step 3: Add `extractFeatureName` and thread it through**

In `skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs`, add a helper near the top (after `SUMMARY_KEY_ALIASES`):

```js
function extractFeatureName(planHeaderMarkdown, featureKey) {
  if (!planHeaderMarkdown) return null;
  for (const line of planHeaderMarkdown.split('\n')) {
    const match = line.trim().match(/^\*\*Feature:\*\*\s*(.+?)\s*$/);
    if (!match) continue;
    const value = match[1].trim();
    if (!value || value === featureKey) continue;
    return value;
  }
  return null;
}
```

Update `normalizeFeatureOverviewRows` to accept a `featureName` and emit the suffix on the Feature row. Find the `if (key === 'feature')` block and replace it:

```js
    if (key === 'feature') {
      const linked = baseUrl
        ? `[${featureKey}](${baseUrl}/browse/${featureKey})`
        : featureKey;
      const value = featureName ? `${linked} — ${featureName}` : linked;
      result.push({ label, value, usedPending: false });
      continue;
    }
```

Update the function signature: add `featureName` to the destructured arg. Update both fallback constructions of `featureFallbackValue` to also append the suffix when present:

```js
function normalizeFeatureOverviewRows({ featureKey, featureName, parsedRows, planHeaderMarkdown, summaryMarkdown, jiraMetadata, jiraBaseUrl }) {
  // ... (existing body, with the Feature-row branch as shown above)
  const linkedFallback = baseUrl
    ? `[${featureKey}](${baseUrl}/browse/${featureKey})`
    : featureKey;
  const featureFallbackValue = featureName ? `${linkedFallback} — ${featureName}` : linkedFallback;
  // ... rest unchanged
}
```

Update the main `buildFeatureOverviewTable` function: compute `featureName` once and pass it down. After the `planHeaderMarkdown` extraction:

```js
  const featureName = extractFeatureName(planHeaderMarkdown, featureKey);
  const normalizedRows = normalizeFeatureOverviewRows({
    featureKey,
    featureName,
    parsedRows,
    planHeaderMarkdown,
    summaryMarkdown,
    jiraMetadata,
    jiraBaseUrl,
  });
```

And include `featureName` in the returned object:

```js
  return {
    markdown: renderFeatureOverviewSection(normalizedRows),
    featureName,
    metadata: {
      source,
      // ... unchanged
    },
  };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/buildFeatureOverviewTable.mjs \
        skills/qa-summary/scripts/test/buildFeatureOverviewTable.test.mjs
git commit -m "feat(qa-summary): surface feature name in Feature Overview row"
```

---

## Task 4: Filter feature key from `buildDefectSummary` helper

**Files:**
- Modify: `skills/qa-summary/scripts/lib/buildDefectSummary.mjs`
- Create: `skills/qa-summary/scripts/test/buildDefectSummary.test.mjs`

The helper is the canonical deterministic implementation. Even though phase 2 spawns an LLM, this helper documents the shape of the truth.

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-summary/scripts/test/buildDefectSummary.test.mjs`:

```js
import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildDefectSummary } from '../lib/buildDefectSummary.mjs';

async function makeDefectsRunDir(root, featureKey, jiraRaw) {
  const dir = join(root, 'output', 'defects-analysis', featureKey);
  await mkdir(join(dir, 'context'), { recursive: true });
  await writeFile(join(dir, 'context', 'jira_raw.json'), JSON.stringify(jiraRaw), 'utf8');
  await writeFile(join(dir, `${featureKey}_REPORT_FINAL.md`), '# Report\n', 'utf8');
  return dir;
}

describe('buildDefectSummary — feature key exclusion', () => {
  it('excludes the feature key itself from defects and counts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'defect-summary-'));
    try {
      const featureKey = 'BCIN-7624';
      const defectsRunDir = await makeDefectsRunDir(root, featureKey, {
        issues: [
          { key: featureKey, fields: { summary: 'Feature', status: { name: 'In Progress' }, priority: { name: 'Critical' } } },
          { key: 'BCIN-8235', fields: { summary: 'Real defect 1', status: { name: 'To Do' }, priority: { name: 'High' } } },
          { key: 'BCIN-8241', fields: { summary: 'Real defect 2', status: { name: 'To Do' }, priority: { name: 'Low' } } },
        ],
      });
      const result = await buildDefectSummary({ featureKey, defectsRunDir });
      expect(result.totalDefects).toBe(2);
      expect(result.openDefects).toBe(2);
      expect(result.defects.map((d) => d.key)).toEqual(['BCIN-8235', 'BCIN-8241']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns noDefectsFound=true when only the feature key is present', async () => {
    const root = await mkdtemp(join(tmpdir(), 'defect-summary-'));
    try {
      const featureKey = 'FEAT-1';
      const defectsRunDir = await makeDefectsRunDir(root, featureKey, {
        issues: [
          { key: featureKey, fields: { summary: 'Feature', status: { name: 'To Do' }, priority: { name: 'Medium' } } },
        ],
      });
      const result = await buildDefectSummary({ featureKey, defectsRunDir });
      expect(result.totalDefects).toBe(0);
      expect(result.noDefectsFound).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-summary/scripts/test/buildDefectSummary.test.mjs`
Expected: Both tests fail. The first because `totalDefects` returns 3, the second because `noDefectsFound` is false.

- [ ] **Step 3: Add the feature-key filter**

In `skills/qa-summary/scripts/lib/buildDefectSummary.mjs`, update both extractor functions to accept and filter on `featureKey`. Replace `extractDefectsFromJira`:

```js
function extractDefectsFromJira(jiraRaw, featureKey) {
  if (!jiraRaw?.issues) return [];
  return jiraRaw.issues
    .filter((issue) => issue.key !== featureKey)
    .map((issue) => ({
      key: issue.key,
      summary: issue.fields?.summary ?? '',
      priority: issue.fields?.priority?.name ?? 'P2',
      status: issue.fields?.status?.name ?? '',
      resolution: issue.fields?.resolution?.name ?? '',
      url: buildIssueBrowseUrl(issue, jiraRaw),
      linkedPrs: [],
    }));
}
```

Replace `extractPrsFromDefectSources`:

```js
function extractPrsFromDefectSources(jiraRaw, featureKey) {
  if (!jiraRaw?.issues) return [];
  return jiraRaw.issues
    .filter((issue) => issue.key !== featureKey)
    .flatMap((issue) => {
      const fields = issue.fields ?? {};
      const texts = [
        textFromField(fields.description),
        ...(fields.comment?.comments ?? []).map((comment) => textFromField(comment.body)),
      ];
      return texts.flatMap((text) =>
        extractGithubPrUrls(text)
          .map((url) =>
            createPrEntry({
              url,
              sourceKind: 'defect_fix',
              extractionSource: 'defect_comments',
              linkedDefectKeys: [issue.key],
              riskLevel: 'MEDIUM',
              notes: '',
            })
          )
          .filter(Boolean)
      );
    });
}
```

Update both call sites in `buildDefectSummary`:

```js
  const defects = extractDefectsFromJira(jiraRaw, featureKey);
  const defectCommentPrs = extractPrsFromDefectSources(jiraRaw, featureKey);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-summary/scripts/test/buildDefectSummary.test.mjs`
Expected: Both tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/buildDefectSummary.mjs \
        skills/qa-summary/scripts/test/buildDefectSummary.test.mjs
git commit -m "fix(qa-summary): exclude feature key from defect summary counts"
```

---

## Task 5: Tell the defect-summary subagent to exclude the feature key

**Files:**
- Modify: `skills/qa-summary/scripts/lib/build_defect_summary_spawn_manifest.mjs`

The LLM produces `defect_summary.json` in production. The prompt is the primary lever for correctness; Task 6 adds a deterministic safety net.

- [ ] **Step 1: Write the failing test**

Open `skills/qa-summary/scripts/test/build_summary_review_spawn_manifest.test.mjs` to see how the existing manifest tests are structured. Then create a sibling test file at `skills/qa-summary/scripts/test/build_defect_summary_spawn_manifest.test.mjs`:

```js
import { describe, it, expect } from 'vitest';
import { buildSubagentPrompt } from '../lib/build_defect_summary_spawn_manifest.mjs';

describe('build_defect_summary_spawn_manifest — feature key exclusion', () => {
  it('instructs the subagent to exclude the feature key from defects[]', () => {
    const prompt = buildSubagentPrompt({
      featureKey: 'BCIN-7624',
      runDir: '/tmp/run',
      defectsRunDir: '/tmp/defects',
      schemaRefPath: '/tmp/schema.md',
      featurePrsPath: null,
    });
    expect(prompt).toMatch(/BCIN-7624/);
    expect(prompt.toLowerCase()).toContain('exclude');
    expect(prompt).toMatch(/feature key.*defects/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-summary/scripts/test/build_defect_summary_spawn_manifest.test.mjs`
Expected: One failure — the prompt doesn't mention exclusion and `buildSubagentPrompt` doesn't accept `featureKey`.

- [ ] **Step 3: Update the prompt builder**

In `skills/qa-summary/scripts/lib/build_defect_summary_spawn_manifest.mjs`, add `featureKey` to `buildSubagentPrompt`'s args and insert a new rule under "Hard Constraints":

```js
export function buildSubagentPrompt({ featureKey, runDir, defectsRunDir, schemaRefPath, featurePrsPath }) {
  const featurePrsSection = featurePrsPath
    ? `\n## Feature Implementation PRs (phase 1 context)\n\nA list of feature implementation PRs was collected during phase 1. Read: \`${featurePrsPath}\`\n\nMerge every entry as \`"sourceKind": "feature_change"\` into the \`prs\` array. Skip if file is missing or empty.\n`
    : '';

  return `# Defect Summary Generation Task

## Role
You are a QA data analyst. Your task is to read raw defect-analysis artifacts and produce a normalized \`defect_summary.json\` (or \`no_defects.json\` when no defects exist) for use in QA Summary generation.

## Feature Under Analysis

The feature key is \`${featureKey}\`. The feature ticket itself is NOT a defect — it is the parent ticket that the defects relate to. You MUST exclude any issue whose key equals \`${featureKey}\` from the \`defects[]\` array and from all counts.

## Schema Reference (read before writing)

Read the schema and rules at: \`${schemaRefPath}\`

Focus on the \`defect_summary.json\` and \`no_defects.json\` schema sections, the \`prs\` array rules, and the \`sourceKind\`/\`extractionSource\` field rules.

## Raw Source Artifacts

Read from the defects-analysis run directory: \`${defectsRunDir}\`

Priority order for defect data:
1. \`${defectsRunDir}/context/defect_index.json\` (if present)
2. \`${defectsRunDir}/context/jira_raw.json\` (fallback)

For PR data, read:
- \`${defectsRunDir}/context/pr_impact_summary.json\` (feature-level PRs, optional)
- Any \`${defectsRunDir}/context/prs/\` subdirectory files (optional)
- Defect issue comment fields for defect-fix PR URLs
${featurePrsSection}
## Required Output

Write exactly one of:

- \`${runDir}/context/defect_summary.json\` — when any defects exist (totalDefects > 0)
- \`${runDir}/context/no_defects.json\` — when zero defects exist

The output must match the schema defined in the reference file exactly. Key rules:

- \`prs\` must include both \`defect_fix\` PRs (extracted from defect comments) and \`feature_change\` PRs (from pr_impact_summary.json or planner context).
- \`riskLevel\` values must be differentiated — do not uniformly assign \`MEDIUM\`.
- \`linkedDefectKeys\` on each PR must name the actual defect keys that PR fixes.
- Defect \`priority\` must be normalized: map Jira \`Critical\` → \`P0\`, \`High\` → \`P1\`, \`Medium\` → \`P2\`, \`Low\` → \`P3\`. If already in Px format, keep as-is.
- \`status\` must be the Jira status name as-is (e.g. "Open", "In Progress", "Resolved").
- \`resolution\` is the Jira resolution field or \`null\` when unresolved.

## Hard Constraints

- Do not fabricate defect keys, PR numbers, or counts not present in the source artifacts.
- Do not include the feature key \`${featureKey}\` itself in the \`defects[]\` array or in any defect count.
- Do not write both files — write only the appropriate one based on defect count.
- The output file must be valid JSON parseable by \`JSON.parse\`.
`;
}
```

Now update the call site in `phase2.mjs` `emitDefectSummarySpawn` to pass `featureKey`. Find the `buildSubagentPrompt({` call (around line 125) and add `featureKey,` to the args:

```js
  const prompt = buildSubagentPrompt({
    featureKey,
    runDir,
    defectsRunDir: defectSummaryRunDir,
    schemaRefPath,
    featurePrsPath,
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-summary/scripts/test/build_defect_summary_spawn_manifest.test.mjs`
Expected: The new test passes.

Then run the full qa-summary test suite to confirm no regressions:

Run: `npx vitest run skills/qa-summary/scripts/test/`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/build_defect_summary_spawn_manifest.mjs \
        skills/qa-summary/scripts/lib/phase2.mjs \
        skills/qa-summary/scripts/test/build_defect_summary_spawn_manifest.test.mjs
git commit -m "fix(qa-summary): instruct defect-summary subagent to exclude feature key"
```

---

## Task 6: Deterministic post-filter for `defect_summary.json` in phase 2

**Files:**
- Modify: `skills/qa-summary/scripts/lib/phase2.mjs`
- Create: `skills/qa-summary/scripts/test/phase2_feature_key_filter.test.mjs`

Belt-and-suspenders: even if the LLM ignores the prompt rule, phase 2 `--post` strips the feature key and recomputes counts before signalling `PHASE2_DONE`.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-summary/scripts/test/phase2_feature_key_filter.test.mjs`:

```js
import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase2 } = await import('../lib/phase2.mjs');

function captureConsole() {
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(' '));
  console.error = (...args) => errors.push(args.join(' '));
  return {
    restore() { console.log = origLog; console.error = origError; },
    logs,
    errors,
  };
}

async function makeRunDir(root, featureKey) {
  const runDir = join(root, 'output', 'qa-summary', featureKey);
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await mkdir(join(runDir, 'archive'), { recursive: true });
  return runDir;
}

describe('phase2 --post — feature key filter', () => {
  it('strips the feature key from defect_summary.json and recomputes counts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase2-filter-'));
    const featureKey = 'BCIN-7624';
    const runDir = await makeRunDir(root, featureKey);

    // Simulate the LLM having included the feature key (the bug we are guarding against)
    await writeFile(
      join(runDir, 'context', 'defect_summary.json'),
      JSON.stringify({
        totalDefects: 3,
        openDefects: 3,
        resolvedDefects: 0,
        noDefectsFound: false,
        defects: [
          { key: featureKey, summary: 'Feature', priority: 'P0', status: 'In Progress' },
          { key: 'BCIN-8235', summary: 'Real 1', priority: 'P1', status: 'To Do' },
          { key: 'BCIN-8241', summary: 'Real 2', priority: 'P3', status: 'To Do' },
        ],
        prs: [],
      }, null, 2),
      'utf8'
    );
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({
        phase2_step: 'defect_summary_spawned',
        defects_run_root: '/tmp/does-not-matter',
      }),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

    const cap = captureConsole();
    try {
      const code = await runPhase2(featureKey, runDir, '--post');
      expect(code).toBe(0);
      const filtered = JSON.parse(
        await readFile(join(runDir, 'context', 'defect_summary.json'), 'utf8')
      );
      expect(filtered.totalDefects).toBe(2);
      expect(filtered.openDefects).toBe(2);
      expect(filtered.defects.map((d) => d.key)).toEqual(['BCIN-8235', 'BCIN-8241']);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('promotes defect_summary.json → no_defects.json when only the feature key remains', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase2-filter-'));
    const featureKey = 'FEAT-1';
    const runDir = await makeRunDir(root, featureKey);

    await writeFile(
      join(runDir, 'context', 'defect_summary.json'),
      JSON.stringify({
        totalDefects: 1,
        openDefects: 1,
        resolvedDefects: 0,
        noDefectsFound: false,
        defects: [
          { key: featureKey, summary: 'Feature', priority: 'P0', status: 'In Progress' },
        ],
        prs: [],
      }, null, 2),
      'utf8'
    );
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({
        phase2_step: 'defect_summary_spawned',
        defects_run_root: '/tmp/does-not-matter',
      }),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}), 'utf8');

    const cap = captureConsole();
    try {
      const code = await runPhase2(featureKey, runDir, '--post');
      expect(code).toBe(0);

      const { existsSync } = await import('node:fs');
      expect(existsSync(join(runDir, 'context', 'no_defects.json'))).toBe(true);
      expect(existsSync(join(runDir, 'context', 'defect_summary.json'))).toBe(false);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-summary/scripts/test/phase2_feature_key_filter.test.mjs`
Expected: Both tests fail — phase 2 `--post` does not currently filter.

- [ ] **Step 3: Add the post-filter step in phase 2**

In `skills/qa-summary/scripts/lib/phase2.mjs`, in the `--post` branch (`mode === '--post' && task.phase2_step === 'defect_summary_spawned'`), insert a filter step BEFORE the existing `existsSync` check that signals success. Replace the block that runs right after the `--post` guard:

```js
  // --post after defect-summary LLM spawn: validate output and finalize
  if (mode === '--post' && task.phase2_step === 'defect_summary_spawned') {
    const { existsSync } = await import('node:fs');
    const { unlink } = await import('node:fs/promises');
    const defectSummaryPath = join(runDir, 'context', 'defect_summary.json');
    const noDefectsPath = join(runDir, 'context', 'no_defects.json');

    if (existsSync(defectSummaryPath)) {
      try {
        const raw = await readFile(defectSummaryPath, 'utf8');
        const summary = JSON.parse(raw);
        if (Array.isArray(summary.defects)) {
          const filtered = filterFeatureKeyFromSummary(summary, featureKey);
          if (filtered.defects.length === 0) {
            await writeFile(
              noDefectsPath,
              `${JSON.stringify({ noDefectsFound: true, totalDefects: 0, prs: filtered.prs ?? [] }, null, 2)}\n`,
              'utf8'
            );
            await unlink(defectSummaryPath);
          } else if (
            filtered.totalDefects !== summary.totalDefects ||
            filtered.openDefects !== summary.openDefects ||
            filtered.resolvedDefects !== summary.resolvedDefects ||
            filtered.defects.length !== summary.defects.length
          ) {
            await writeFile(defectSummaryPath, `${JSON.stringify(filtered, null, 2)}\n`, 'utf8');
          }
        }
      } catch {
        /* if defect_summary.json is unparseable, fall through to the existsSync check below to BLOCK */
      }
    }

    if (!existsSync(defectSummaryPath) && !existsSync(noDefectsPath)) {
      console.error(
        'BLOCKED: Defect summary subagent did not produce defect_summary.json or no_defects.json.'
      );
      return 2;
    }

    const ts = new Date().toISOString();
    task.current_phase = 'phase2';
    task.phase2_step = 'done';
    task.updated_at = ts;
    await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');

    const runPath = join(runDir, 'run.json');
    let run = {};
    try {
      const raw = await readFile(runPath, 'utf8');
      run = JSON.parse(raw);
    } catch {
      /* ignore */
    }
    run.defect_context_resolved_at = ts;
    run.subtask_timestamps = run.subtask_timestamps || {};
    run.subtask_timestamps.defects_analysis = ts;
    run.updated_at = ts;
    await writeFile(runPath, `${JSON.stringify(run, null, 2)}\n`, 'utf8');

    console.log('PHASE2_DONE');
    return 0;
  }
```

Define `filterFeatureKeyFromSummary` as a pure helper at the module level (near the top of `phase2.mjs`, before `runPhase2`):

```js
const OPEN_STATUSES = new Set(['Open', 'In Progress', 'To Do', 'In Review']);
const RESOLVED_STATUSES = new Set(['Resolved', 'Closed', 'Done']);

export function filterFeatureKeyFromSummary(summary, featureKey) {
  const defects = (summary?.defects ?? []).filter((d) => d.key !== featureKey);
  const openDefects = defects.filter((d) => OPEN_STATUSES.has(d.status)).length;
  const resolvedDefects = defects.filter((d) => RESOLVED_STATUSES.has(d.status)).length;
  return {
    ...summary,
    totalDefects: defects.length,
    openDefects,
    resolvedDefects,
    noDefectsFound: defects.length === 0,
    defects,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-summary/scripts/test/phase2_feature_key_filter.test.mjs`
Expected: Both tests pass.

Run the full suite to confirm no regressions: `npx vitest run skills/qa-summary/scripts/test/`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/phase2.mjs \
        skills/qa-summary/scripts/test/phase2_feature_key_filter.test.mjs
git commit -m "fix(qa-summary): post-filter feature key from defect_summary.json"
```

---

## Task 7: Phase 1 — parse plan H1 when Jira returns null summary

**Files:**
- Modify: `skills/qa-summary/scripts/lib/phase1.mjs`
- Modify: `skills/qa-summary/scripts/test/phase1.test.mjs`

Cache the parsed feature name so phase 5 has a single source of truth.

- [ ] **Step 1: Write the failing test**

Add a new `it` block to `skills/qa-summary/scripts/test/phase1.test.mjs` inside the existing `describe('phase1', ...)`. Replace `makePlannerArtifacts` and add a new test:

```js
async function makePlannerArtifactsWithHeader(root, featureKey, headline) {
  const plannerDir = join(root, 'output', 'qa-plan-orchestrator', featureKey);
  await mkdir(plannerDir, { recursive: true });
  await writeFile(
    join(plannerDir, 'qa_plan_final.md'),
    [
      `# Feature QA Plan — ${featureKey}: ${headline}`,
      `**Feature:** ${headline}`,
      '',
      '---',
      '',
      '- Some scenario',
    ].join('\n'),
    'utf8'
  );
}

async function makeJiraStubReturningNullSummary(binDir) {
  const jiraPath = join(binDir, 'jira');
  const jiraScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    'if [[ "${1:-}" == "issue" && "${2:-}" == "view" && "${4:-}" == "--output" && "${5:-}" == "json" ]]; then',
    "  echo '{\"fields\":{\"summary\":null,\"fixVersions\":[]}}'",
    '  exit 0',
    'fi',
    "echo ''",
  ].join('\n');
  await writeFile(jiraPath, jiraScript, 'utf8');
  await chmod(jiraPath, 0o755);
}

it('falls back to QA plan H1 when Jira returns null summary, caches into jira_feature_meta.json', async () => {
  const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase1-h1-'));
  const featureKey = 'BCIN-7624';
  const headline = 'Browse Attributes and Elements inside a User Hierarchy';
  const runDir = await makeRunDir(root, featureKey);
  const binDir = join(root, 'bin');
  await mkdir(binDir, { recursive: true });
  await makePlannerArtifactsWithHeader(root, featureKey, headline);
  await makeJiraStubReturningNullSummary(binDir);

  const originalPath = process.env.PATH || '';
  process.env.PATH = `${binDir}:${originalPath}`;
  const cap = captureConsole();
  try {
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({ planner_run_root: 'output/qa-plan-orchestrator' }, null, 2),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');

    const code = await runPhase1(featureKey, runDir);
    expect(code).toBe(0);

    const meta = JSON.parse(
      await readFile(join(runDir, 'context', 'jira_feature_meta.json'), 'utf8')
    );
    expect(meta.summary).toBe(headline);
  } finally {
    process.env.PATH = originalPath;
    cap.restore();
    await rm(root, { recursive: true, force: true });
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-summary/scripts/test/phase1.test.mjs`
Expected: New test fails — `meta.summary` is `null`.

- [ ] **Step 3: Add a plan-H1 fallback in phase1**

In `skills/qa-summary/scripts/lib/phase1.mjs`, add a helper near the top of the file (after the imports):

```js
function parseFeatureNameFromPlanH1(planMarkdown, featureKey) {
  if (!planMarkdown) return null;
  const lines = String(planMarkdown).split('\n');
  for (const line of lines) {
    const match = line.match(/^#\s+(?:Feature QA Plan\s*[—-]\s*)?([A-Z]+-\d+)\s*:\s*(.+?)\s*$/);
    if (match && match[1] === featureKey) {
      return match[2];
    }
  }
  return null;
}
```

Then, in `runPhase1` (main mode), after `const jiraMeta = await fetchJiraFeatureMeta(featureKey);` and before the `writeFile(... 'jira_feature_meta.json' ...)` call, add a fallback that resolves a feature name from the plan when Jira returned null:

```js
  const planMarkdownForFallback = resolved.planPath
    ? await readFile(resolved.planPath, 'utf8').catch(() => '')
    : '';

  let resolvedSummary = jiraMeta?.summary ?? null;
  if (!resolvedSummary) {
    resolvedSummary = parseFeatureNameFromPlanH1(planMarkdownForFallback, featureKey);
  }

  const metaToWrite = {
    summary: resolvedSummary,
    release: jiraMeta?.release ?? null,
    qa_owner: jiraMeta?.qa_owner ?? null,
    se_design: jiraMeta?.se_design ?? null,
    ux_design: jiraMeta?.ux_design ?? null,
    subtasks: jiraMeta?.subtasks ?? [],
  };
```

Replace the existing `jira_feature_meta.json` write with one that uses `metaToWrite`, but defer it until after `buildFeatureOverviewTable`. Move the write to after `featureOverview` is computed, and use the descriptive `**Feature:**` value as a third fallback. Replace the relevant block:

```js
  const featureOverview = await buildFeatureOverviewTable({
    featureKey,
    planPath: resolved.planPath,
    summaryPath: resolved.summaryPath,
    jiraMetadata: jiraMeta,
    jiraBaseUrl: process.env.JIRA_BASE_URL,
  });

  if (!metaToWrite.summary && featureOverview.featureName) {
    metaToWrite.summary = featureOverview.featureName;
  }

  await writeFile(
    join(runDir, 'context', 'jira_feature_meta.json'),
    `${JSON.stringify(metaToWrite, null, 2)}\n`,
    'utf8'
  );
```

Remove the previous `jira_feature_meta.json` write that happened immediately after `fetchJiraFeatureMeta`. Net result: one write, after both fallbacks have been computed.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-summary/scripts/test/phase1.test.mjs`
Expected: New test passes; existing phase1 tests still pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/phase1.mjs \
        skills/qa-summary/scripts/test/phase1.test.mjs
git commit -m "fix(qa-summary): cache plan H1 feature name when Jira summary is null"
```

---

## Task 8: Phase 5 — colon-separated title format

**Files:**
- Modify: `skills/qa-summary/scripts/lib/phase5.mjs`
- Modify: `skills/qa-summary/scripts/test/phase5_title_fallback.test.mjs`

The single-line behavior change.

- [ ] **Step 1: Update the failing test assertion**

In `skills/qa-summary/scripts/test/phase5_title_fallback.test.mjs`, change the asserted title on line 77 from:

```js
      expect(capturedTitle).toBe('FEAT-777 Live Jira Summary');
```

to:

```js
      expect(capturedTitle).toBe('FEAT-777: Live Jira Summary');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-summary/scripts/test/phase5_title_fallback.test.mjs`
Expected: First test fails with `Expected: 'FEAT-777: Live Jira Summary', Received: 'FEAT-777 Live Jira Summary'`.

- [ ] **Step 3: Change the title format**

In `skills/qa-summary/scripts/lib/phase5.mjs:356`, replace:

```js
  const resolvedTitle = featureSummary ? `${featureKey} ${featureSummary}` : `QA Summary — ${featureKey}`;
```

with:

```js
  const resolvedTitle = featureSummary ? `${featureKey}: ${featureSummary}` : `QA Summary — ${featureKey}`;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-summary/scripts/test/phase5_title_fallback.test.mjs`
Expected: All tests pass.

Run the full suite as a final regression check: `npx vitest run skills/qa-summary/scripts/test/`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-summary/scripts/lib/phase5.mjs \
        skills/qa-summary/scripts/test/phase5_title_fallback.test.mjs
git commit -m "fix(qa-summary): use colon separator in Confluence page title"
```

---

## Task 9: Update SKILL.md doc string

**Files:**
- Modify: `skills/qa-summary/SKILL.md`

- [ ] **Step 1: Edit the title doc note**

In `skills/qa-summary/SKILL.md` around line 91, replace:

```
> **Confluence page title:** Always set to `<ISSUE_KEY> <Jira summary>` (e.g. `FEAT-123 Add dark mode support`), derived from the Jira issue. The title is resolved from the cached `context/jira_feature_meta.json` written by phase 1, with a live Jira fallback. Fallback if Jira is unreachable: `QA Summary — <ISSUE_KEY>`.
```

with:

```
> **Confluence page title:** Always set to `<ISSUE_KEY>: <Jira summary>` (e.g. `FEAT-123: Add dark mode support`), derived from the Jira issue. The title is resolved from the cached `context/jira_feature_meta.json` written by phase 1, with a live Jira fallback. When Jira returns no summary, phase 1 parses the QA plan's H1 heading and the descriptive `**Feature:**` line to populate the cache. Fallback if all sources fail: `QA Summary — <ISSUE_KEY>`.
```

- [ ] **Step 2: Commit**

```bash
git add skills/qa-summary/SKILL.md
git commit -m "docs(qa-summary): update Confluence title format note"
```

---

## Task 10: Manual verification on BCIN-7624

**Files:**
- Touch: `output/qa-summary/BCIN-7624/` (delete artifacts)

Re-run the skill end-to-end and verify all three fixes land in the generated artifacts.

- [ ] **Step 1: Clear the existing run**

Run:

```bash
rm -rf output/qa-summary/BCIN-7624/context output/qa-summary/BCIN-7624/drafts
rm -f  output/qa-summary/BCIN-7624/task.json output/qa-summary/BCIN-7624/run.json
rm -f  output/qa-summary/BCIN-7624/BCIN-7624_QA_SUMMARY_*.md
```

- [ ] **Step 2: Re-run the orchestrator**

Run:

```bash
SPAWN_BRIDGE=orchestrator bash skills/qa-summary/scripts/orchestrate.sh BCIN-7624
```

Wait for it to reach phase 5 BLOCKED state if a fresh Confluence target is needed; provide via env vars and re-run.

- [ ] **Step 3: Verify Feature Overview**

Run:

```bash
cat output/qa-summary/BCIN-7624/context/feature_overview_source.json
cat output/qa-summary/BCIN-7624/context/feature_overview_table.md
```

Expected:
- `feature_overview_source.json.source === "planner_header"`.
- `feature_overview_source.json.missing_fields` does not contain `Release` or `SE Design`.
- The Feature row reads `[BCIN-7624](https://strategyagile.atlassian.net/browse/BCIN-7624) — Browse Attributes/Elements inside a User Hierarchy (Library Report Editor)`.
- The SE Design row contains the Confluence URL from the plan.

- [ ] **Step 4: Verify Defect counts**

Run:

```bash
cat output/qa-summary/BCIN-7624/context/defect_summary.json | python3 -c 'import json,sys; d=json.load(sys.stdin); print("total:", d["totalDefects"]); print("keys:", [x["key"] for x in d["defects"]])'
```

Expected output:

```
total: 2
keys: ['BCIN-8235', 'BCIN-8241']
```

`BCIN-7624` MUST NOT appear in the `keys` list.

- [ ] **Step 5: Verify Confluence title**

Run:

```bash
cat output/qa-summary/BCIN-7624/context/jira_feature_meta.json
cat output/qa-summary/BCIN-7624/context/confluence_target.json
```

Expected:
- `jira_feature_meta.json.summary` is the feature name (either from Jira or from the plan H1 fallback), NOT `null`.
- `confluence_target.json.publishTitle === "BCIN-7624: <feature name>"` (colon separator, feature name present).

- [ ] **Step 6: Final draft sanity check**

Run:

```bash
head -50 output/qa-summary/BCIN-7624/drafts/BCIN-7624_QA_SUMMARY_DRAFT.md
```

Expected: Section 1 (Feature Overview) has Release and SE Design populated. Section 4 reports "2 defects found, 2 open, 0 resolved". The Open Defects table contains only BCIN-8235 and BCIN-8241.

- [ ] **Step 7: Done — do not commit the output/ changes**

The `output/` directory is regenerated state; commit only the source code from prior tasks. Nothing to add here.

---

## Plan Self-Review

**Spec coverage:**
- Spec Change 1 (`buildFeatureOverviewTable`): Tasks 1, 2, 3.
- Spec Change 2 (`buildDefectSummary`): Task 4 (deterministic helper); plus Tasks 5 and 6 covering the production LLM path that the spec did not explicitly call out but is required for the bug to actually go away in the BCIN-7624 run.
- Spec Change 3 (`phase1` H1 fallback): Task 7.
- Spec Change 4 (`phase5` colon format): Task 8.
- Spec Change 5 (`SKILL.md` doc): Task 9.
- Spec Verification section: Task 10.

**Placeholder scan:** No "TBD", "TODO", "implement later", or vague-error-handling instructions. Every code block contains complete code.

**Type / name consistency:**
- `extractPlanHeader` defined in Task 1, used in Task 2 and Task 3.
- `extractFeatureName` and `featureName` field defined in Task 3, consumed in Task 7.
- `filterFeatureKeyFromSummary` defined in Task 6 only.
- `parseFeatureNameFromPlanH1` defined in Task 7 only.
- `buildSubagentPrompt` signature gains `featureKey` in Task 5; the only call site (`phase2.mjs:125`) is updated in the same task.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-14-qa-summary-overview-and-title-fixes.md`. Two execution options:

1. **Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

Which approach?
