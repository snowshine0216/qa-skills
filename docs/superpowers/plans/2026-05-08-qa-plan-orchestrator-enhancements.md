# qa-plan-orchestrator Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close four gaps in qa-plan-orchestrator surfaced by the BCDA-9155 run: (1) the final QA plan has no metadata header (feature ID, design URL, UX URL); (2) it has no Pre-Requisites section when the feature needs pre-created test fixtures; (3) it does not emit an `objects_to_create.json` companion manifest; (4) the strategy-knowledge read path produces 0 matches because the query is just the Jira key, and the strategy-knowledge write path silently abandons the compile spawn manifest.

**Architecture:** All changes are scoped to `skills/qa-plan-orchestrator/`, plus one shared helper in `lib/jira/` for Jira summary lookup. Phase 0 is enriched to fetch Jira summary and Confluence page title before wiki retrieval (broadens query texts). Phase 7 grows three concerns: (a) prepend a deterministic metadata header to `qa_plan_final.md`; (b) handle the orchestrator-bridge pending-compile case from `injectKnowledge` by emitting `SPAWN_MANIFEST: <path>` so the outer loop dispatches qa-wiki-compiler; (c) invoke `qa-dep-classifier` to emit `objects_to_create.json` whenever the promoted plan has a non-trivial Pre-Requisites section. The plan template gains a Pre-Requisites slot, Phase 4a prompt is updated to populate it, and a warn-only validator checks for it.

**Tech Stack:** Node 22 ESM modules (`"type": "module"`), vitest, native `fetch`, no new dependencies. Functional style per `CLAUDE.md` (pure functions where possible, explicit data flow, immutable updates).

**Out of scope (explicitly per user direction 2026-05-08):**
- Worktree-aware `DEFAULT_REPO_ROOT` resolution in `knowledgeInjector.mjs` and `lib/wiki-retrieval.mjs` — current per-worktree behavior is acceptable; can be addressed in a separate PR.
- Seeding the wiki with pre-existing Personal-View / dashboard articles — separate manual exercise once the ingest path is fixed.

---

## Problems Being Solved

| # | Symptom | Root cause | Fix in this plan |
|---|---------|-----------|-----------------|
| 1 | `qa_plan_final.md` has no canonical place for feature ID, design doc URL, UX/Figma URL — operators have to read the prose intro to find them, and they sometimes are not present | [runPhase.mjs:418-488](../../../skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs) Phase 7 promotion is `copyFile(sourcePath, finalPath)` with no header injection | Task 5: deterministic header table prepended in Phase 7 from `task.json` + `run.json` + Phase 1 evidence |
| 2 | When a feature needs pre-created fixtures (dashboards, PVs, users, datasets), the plan never lists them — operator has to infer from scenario prose | Plan template has no Pre-Requisites slot; Phase 4a prompt does not require one; no validator checks | Tasks 6–8: template slot + prompt instruction + warn-only validator |
| 3 | No `objects_to_create.json` companion manifest is emitted alongside the plan, so the test-data engineer cannot consume the fixture inventory programmatically | `qa-dep-classifier` skill exists for this purpose but is never invoked from Phase 7 | Task 9: Phase 7 calls qa-dep-classifier and writes `objects_to_create.json` |
| 4a | Wiki retrieval returned 0 articles for BCDA-9155 (`run.json:6 wiki_knowledge_loaded_at: null`, `wiki_knowledge_article_count: 0`) | [wikiHelpers.mjs:11](../../../skills/qa-plan-orchestrator/scripts/lib/wikiHelpers.mjs) `buildWikiQueryTexts` returns `[featureId, ...deep_research_topics]`. With empty `deep_research_topics` the only query was the literal string `"BCDA-9155"` — articles are tagged by topic, not by Jira key | Tasks 2–4: extend task schema with `feature_summary` + `confluence_page_title`, add Phase 0 enrichers, broaden `buildWikiQueryTexts` |
| 4b | Wiki ingest silently produces no article: `knowledge/raw/qa-plan-orchestrator/BCDA-9155/spawn_manifest_compile.json` exists in the worktree but no `llm_compile_output.md`, no `knowledge/domain/*.md` entry | [runPhase.mjs:197-216](../../../skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs) Phase 7 calls `injectKnowledge` and only handles `result.compiled / result.reason / result.error` — the orchestrator-bridge return value `{ pending: true, manifestPath, llmOutputFile }` falls through every branch with no log line and no `SPAWN_MANIFEST` emit, so the outer loop never dispatches qa-wiki-compiler | Task 10: detect `result.pending` in Phase 7, emit `SPAWN_MANIFEST: <path>`, support `--resume` re-entry that calls `injectKnowledge` with `opts.llmOutputFile` set |

---

## File Structure

### New files

| File | Responsibility |
|---|---|
| `lib/jira/issueSummaryFetcher.mjs` | Pure-ish I/O helper. `fetchIssueSummary(featureId, env)` returns the Jira issue summary string, or `null` on any error. Uses native `fetch` against the Jira v3 REST API with Basic auth from env. Non-fatal — never throws. |
| `lib/tests/issueSummaryFetcher.test.mjs` | Tests for the fetcher: valid response, 404, network error, missing env. |
| `skills/qa-plan-orchestrator/scripts/lib/confluenceTitleFetcher.mjs` | I/O helper. `fetchConfluencePageTitle(url, env)` extracts the page ID from a Confluence URL and returns the page title string, or `null` on any error. Reuses confluence v2 REST endpoint. |
| `skills/qa-plan-orchestrator/scripts/test/confluenceTitleFetcher.test.mjs` | Tests: valid URL parse + fetch, malformed URL, 404, missing env. |
| `skills/qa-plan-orchestrator/scripts/lib/finalPlanHeader.mjs` | **Pure** module. `buildFinalPlanHeader({ featureId, task, run, jiraIssueArtifactBody, figmaArtifactBody })` returns the markdown header table string. No I/O. |
| `skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs` | Unit tests: full inputs, missing Confluence URL, missing Figma evidence, summary with pipe characters, non-default Jira base URL. |
| `skills/qa-plan-orchestrator/scripts/lib/preRequisitesValidator.mjs` | **Pure** module. `validatePreRequisites(planMarkdown)` returns `{ warnings: string[] }` covering: missing section, fixture name referenced in scenarios but not declared in section, fixture declared but never referenced. |
| `skills/qa-plan-orchestrator/scripts/test/preRequisitesValidator.test.mjs` | Unit tests for each warning case + the all-clear case. |
| `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs` | I/O. `emitObjectsManifest({ planPath, outputPath, featureId })` shells out to `bash skills/qa-dep-classifier/scripts/run.sh --plan <planPath> --out <outputPath>`. Returns `{ written: bool, reason?: string }`. Skip-write when the plan's Pre-Requisites section is the single-line "No additional fixtures required" form. |
| `skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.test.mjs` | Tests: skip when single-line, write when fixtures present, classifier failure → returns `{ written: false, reason }`. |
| `skills/qa-plan-orchestrator/scripts/lib/wikiHelpers.test.mjs` | Currently no test for `wikiHelpers.mjs`. Add tests that lock in the broader `buildWikiQueryTexts` contract before changing it. |

### Modified files (skill)

| File | Change |
|---|---|
| `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` | Extend the initial task schema to add `seed_figma_url`, `feature_summary`, `confluence_page_title`. Add a setter `applyFigmaUrlSeed(task, url)` mirroring the existing Confluence seeder. |
| `skills/qa-plan-orchestrator/scripts/run.sh` | Accept `--figma-url <url>` flag. Pass through to the JS layer the same way `--confluence-url` is passed. |
| `skills/qa-plan-orchestrator/scripts/lib/wikiHelpers.mjs` | `buildWikiQueryTexts(task, featureId)` now also reads `task.feature_summary` and `task.confluence_page_title` and includes them in the returned array. |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | (a) Phase 0: before `loadRelevantKnowledge`, call the two enrichers and persist their results onto `task` so `buildWikiQueryTexts` sees them. (b) Phase 7: after `copyFile`, call `buildFinalPlanHeader` and prepend; then call `emitObjectsManifest`; then in the existing `injectKnowledge` branch handle `result.pending` by emitting `SPAWN_MANIFEST: <path>` and exiting cleanly so the outer loop can dispatch + `--resume`. (c) The resume path calls `injectKnowledge` again with `opts.llmOutputFile` populated. |
| `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` | Phase 4a prompt: instruct the agent to emit a `## Pre-Requisites` section containing per-object-type subsections (with creation steps), or the single-line "no additional fixtures required" form. |
| `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` | Wire the new Pre-Requisites validator into the Phase 4a/4b validation pipeline as a warn-only check. |
| `skills/qa-plan-orchestrator/templates/qa-plan-template.md` | Add a Pre-Requisites slot with a brief contract comment. |
| `skills/qa-plan-orchestrator/SKILL.md` | Document `--figma-url` flag, the new `objects_to_create.json` artifact, the Pre-Requisites contract, and the wiki retrieval enrichment. |

---

## Tasks

Each task follows TDD: write the failing test, run it to confirm RED, write the minimum code to make it pass, run again to confirm GREEN, then commit.

Throughout the plan, `npm test` is run from the appropriate root:
- For `lib/tests/*.test.mjs`: from `/Users/xuyin/Documents/Repository/qa-skills/`
- For `skills/qa-plan-orchestrator/scripts/test/*.test.mjs`: from `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/`

To run a single test file: `npx vitest run path/to/file.test.mjs`. Add `--reporter=verbose` for one-line-per-test output.

---

### Task 1: Extend task schema with new fields

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs:135-145`
- Modify or create: `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs` (a test for `createInitialTaskState` exists; if not, create one)

- [ ] **Step 1: Read the existing initial-state factory**

```bash
sed -n '125,160p' skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs
```

Locate the function that returns the seed task object — currently includes `feature_id`, `primary_feature_id`, `seed_confluence_url: null`. The three new fields (`seed_figma_url`, `feature_summary`, `confluence_page_title`) get added next to `seed_confluence_url` so they ride the same lifecycle (initialised to `null`, persisted across `--resume` runs, surfaced in `task.json`).

- [ ] **Step 2: Write the failing test**

Append to `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { createInitialTaskState } from '../lib/workflowState.mjs'

describe('createInitialTaskState — new metadata fields', () => {
  it('initialises seed_figma_url, feature_summary, confluence_page_title to null', () => {
    const task = createInitialTaskState('BCDA-9155')
    expect(task.seed_figma_url).toBeNull()
    expect(task.feature_summary).toBeNull()
    expect(task.confluence_page_title).toBeNull()
  })
})
```

If `createInitialTaskState` is not the actual exported name, run `grep -n "^export" skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` and use whichever factory creates the seed task object. Adjust the import accordingly. Do NOT introduce a new factory.

- [ ] **Step 3: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/workflowState.test.mjs
```

Expected: failures with messages like `expected undefined to be null` for the three new fields.

- [ ] **Step 4: Add the three fields to the initial task object**

In `workflowState.mjs`, locate the existing block:

```javascript
{
  feature_id: featureId,
  primary_feature_id: featureId,
  seed_confluence_url: null,
  // ... rest unchanged
}
```

Insert the three new keys directly under `seed_confluence_url`:

```javascript
{
  feature_id: featureId,
  primary_feature_id: featureId,
  seed_confluence_url: null,
  seed_figma_url: null,
  feature_summary: null,
  confluence_page_title: null,
  // ... rest unchanged
}
```

- [ ] **Step 5: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/workflowState.test.mjs
```

Expected: PASS for all three assertions.

- [ ] **Step 6: Run the full suite to make sure nothing else broke**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs
git commit -m "feat(qa-plan-orchestrator): add seed_figma_url, feature_summary, confluence_page_title to task schema"
```

---

### Task 2: Add `--figma-url` CLI flag and seeder

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` (add `applyFigmaUrlSeed`)
- Modify or create: `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`

- [ ] **Step 1: Locate the existing `--confluence-url` plumbing**

```bash
grep -n "confluence-url\|seed_confluence_url\|applyConfluenceUrlSeed\|applyConfluenceSeed" skills/qa-plan-orchestrator/scripts/run.sh skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs
```

Note the function name that mutates `task.seed_confluence_url` (likely `applyConfluenceUrlSeed` or similar — use the actual name discovered). Identify how the URL is forwarded from `run.sh` to the JS entrypoint (env var or positional arg).

- [ ] **Step 2: Write the failing test for the JS seeder**

Add to `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`:

```javascript
import { applyFigmaUrlSeed, createInitialTaskState } from '../lib/workflowState.mjs'

describe('applyFigmaUrlSeed', () => {
  it('returns a new task object with seed_figma_url set when url is non-empty', () => {
    const task = createInitialTaskState('BCDA-9155')
    const result = applyFigmaUrlSeed(task, 'https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx')
    expect(result.seed_figma_url).toBe('https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx')
    expect(task.seed_figma_url).toBeNull() // immutability
  })

  it('returns input unchanged when url is empty or whitespace', () => {
    const task = createInitialTaskState('BCDA-9155')
    expect(applyFigmaUrlSeed(task, '').seed_figma_url).toBeNull()
    expect(applyFigmaUrlSeed(task, '   ').seed_figma_url).toBeNull()
  })

  it('does not overwrite an already-set seed_figma_url (idempotent on resume)', () => {
    const seeded = applyFigmaUrlSeed(createInitialTaskState('BCDA-9155'), 'https://www.figma.com/design/abc')
    const result = applyFigmaUrlSeed(seeded, 'https://www.figma.com/design/different')
    expect(result.seed_figma_url).toBe('https://www.figma.com/design/abc')
  })
})
```

- [ ] **Step 3: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/workflowState.test.mjs
```

Expected: `applyFigmaUrlSeed is not a function` errors on all three cases.

- [ ] **Step 4: Implement `applyFigmaUrlSeed`**

In `workflowState.mjs`, mirror the existing `applyConfluenceUrlSeed` (or whichever name was discovered in Step 1). Add this export:

```javascript
export function applyFigmaUrlSeed(task, figmaUrl) {
  const trimmed = String(figmaUrl ?? '').trim()
  if (!trimmed) return task
  if (task.seed_figma_url) return task // idempotent — preserve first-set value across resumes
  return { ...task, seed_figma_url: trimmed }
}
```

- [ ] **Step 5: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/workflowState.test.mjs
```

Expected: 3 new tests pass.

- [ ] **Step 6: Wire the CLI flag in `run.sh`**

Find the existing argparse block for `--confluence-url`. It will look something like:

```bash
while [[ $# -gt 0 ]]; do
  case "$1" in
    --confluence-url)
      SEED_CONFLUENCE_URL="$2"
      shift 2
      ;;
    # ...
  esac
done
```

Add a parallel `--figma-url` branch right under it:

```bash
    --figma-url)
      SEED_FIGMA_URL="$2"
      shift 2
      ;;
```

Then, where `SEED_CONFLUENCE_URL` is exported / forwarded to the JS layer, mirror it:

```bash
export SEED_CONFLUENCE_URL
export SEED_FIGMA_URL
```

In the JS entrypoint (likely `runPhase.mjs` or wherever `applyConfluenceUrlSeed` is called from), add a parallel call. Find the existing site:

```bash
grep -n "applyConfluenceUrlSeed\|SEED_CONFLUENCE_URL" skills/qa-plan-orchestrator/scripts/lib/*.mjs
```

Add the figma seeder call right after the confluence one, importing `applyFigmaUrlSeed`:

```javascript
import { applyConfluenceUrlSeed, applyFigmaUrlSeed } from './workflowState.mjs'
// ...
task = applyConfluenceUrlSeed(task, process.env.SEED_CONFLUENCE_URL)
task = applyFigmaUrlSeed(task, process.env.SEED_FIGMA_URL)
```

- [ ] **Step 7: End-to-end smoke test of the CLI flag**

Run the dry-run path with both flags and confirm `task.json` carries both fields. Use a throwaway issue key:

```bash
SPAWN_BRIDGE=stub bash skills/qa-plan-orchestrator/scripts/run.sh ZZZ-9999 \
  --confluence-url https://example.com/conf \
  --figma-url https://figma.com/design/zzz \
  --dry-run 2>/dev/null || true

cat output/qa-plan-orchestrator/ZZZ-9999/task.json | jq '{seed_confluence_url, seed_figma_url}'
```

Expected output:

```json
{
  "seed_confluence_url": "https://example.com/conf",
  "seed_figma_url": "https://figma.com/design/zzz"
}
```

Clean up the throwaway run dir afterward: `rm -rf output/qa-plan-orchestrator/ZZZ-9999`.

- [ ] **Step 8: Run the full skill suite**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green.

- [ ] **Step 9: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/run.sh \
        skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs \
        skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs \
        skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs
git commit -m "feat(qa-plan-orchestrator): accept --figma-url and persist seed_figma_url on task"
```

---

### Task 3: Jira issue summary fetcher (shared helper)

**Files:**
- Create: `lib/jira/issueSummaryFetcher.mjs`
- Create: `lib/tests/issueSummaryFetcher.test.mjs`

- [ ] **Step 1: Inspect how existing code reads Jira credentials**

```bash
grep -rn "JIRA_BASE_URL\|JIRA_API_TOKEN\|loadJiraEnv\|jira-cli" lib/ skills/jira-cli/scripts/ 2>/dev/null | head -20
```

Identify the canonical env loader (likely `lib/env.mjs` or `skills/jira-cli/scripts/lib/env.mjs`). The fetcher reuses that loader so credentials handling stays in one place.

- [ ] **Step 2: Write failing tests**

Create `lib/tests/issueSummaryFetcher.test.mjs`:

```javascript
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchIssueSummary } from '../jira/issueSummaryFetcher.mjs'

const ENV = {
  baseUrl: 'https://example.atlassian.net',
  email: 'tester@example.com',
  apiToken: 'token',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchIssueSummary', () => {
  it('returns the summary string for a 200 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ fields: { summary: 'Open Personal View in Library' } }),
    }))
    const result = await fetchIssueSummary('BCDA-9155', ENV)
    expect(result).toBe('Open Personal View in Library')
  })

  it('returns null on 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    const result = await fetchIssueSummary('BCDA-9999', ENV)
    expect(result).toBeNull()
  })

  it('returns null on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')))
    const result = await fetchIssueSummary('BCDA-9155', ENV)
    expect(result).toBeNull()
  })

  it('returns null when env is missing baseUrl', async () => {
    const result = await fetchIssueSummary('BCDA-9155', { email: 'x', apiToken: 'y' })
    expect(result).toBeNull()
  })

  it('returns null when env is missing apiToken', async () => {
    const result = await fetchIssueSummary('BCDA-9155', { baseUrl: 'x', email: 'y' })
    expect(result).toBeNull()
  })

  it('returns null when issue payload has no summary field', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ fields: {} }),
    }))
    const result = await fetchIssueSummary('BCDA-9155', ENV)
    expect(result).toBeNull()
  })
})
```

- [ ] **Step 3: Run the test to confirm RED**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run lib/tests/issueSummaryFetcher.test.mjs
```

Expected: import resolution failure (file doesn't exist).

- [ ] **Step 4: Implement the fetcher**

Create `lib/jira/issueSummaryFetcher.mjs`:

```javascript
/**
 * Fetch the Jira issue summary string. Non-fatal: returns null on any error.
 *
 * Used by the qa-plan-orchestrator Phase 0 wiki-retrieval enrichment so the
 * retrieval query is topic-rich rather than just the Jira key.
 *
 * @param {string} issueKey  e.g. "BCDA-9155"
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<string|null>}
 */
export async function fetchIssueSummary(issueKey, env) {
  if (!env?.baseUrl || !env?.email || !env?.apiToken) return null
  if (!issueKey || typeof issueKey !== 'string') return null

  const url = `${env.baseUrl.replace(/\/$/, '')}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary`
  const auth = Buffer.from(`${env.email}:${env.apiToken}`).toString('base64')

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
    })
    if (!res.ok) return null
    const body = await res.json()
    const summary = body?.fields?.summary
    return typeof summary === 'string' && summary.length > 0 ? summary : null
  } catch {
    return null
  }
}
```

- [ ] **Step 5: Run the test to confirm GREEN**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run lib/tests/issueSummaryFetcher.test.mjs
```

Expected: 6 tests pass.

- [ ] **Step 6: Commit**

```bash
git add lib/jira/issueSummaryFetcher.mjs lib/tests/issueSummaryFetcher.test.mjs
git commit -m "feat(lib/jira): add fetchIssueSummary helper for wiki query enrichment"
```

---

### Task 4: Confluence page-title fetcher (skill-local helper)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/confluenceTitleFetcher.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/confluenceTitleFetcher.test.mjs`

- [ ] **Step 1: Confirm Confluence env loader pattern**

```bash
grep -rn "CONFLUENCE_BASE_URL\|CONFLUENCE_API_TOKEN\|loadConfluenceEnv" lib/ skills/confluence/ 2>/dev/null | head -10
```

Reuse the same env loader pattern as Task 3.

- [ ] **Step 2: Write failing tests**

Create `skills/qa-plan-orchestrator/scripts/test/confluenceTitleFetcher.test.mjs`:

```javascript
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchConfluencePageTitle, extractPageId } from '../lib/confluenceTitleFetcher.mjs'

const ENV = {
  baseUrl: 'https://example.atlassian.net/wiki',
  email: 'tester@example.com',
  apiToken: 'token',
}

afterEach(() => vi.unstubAllGlobals())

describe('extractPageId', () => {
  it('parses standard /wiki/spaces/<space>/pages/<id>/<slug> URL', () => {
    expect(extractPageId(
      'https://microstrategy.atlassian.net/wiki/spaces/~645481260/pages/6121718363/Personal+View'
    )).toBe('6121718363')
  })

  it('parses tinyui form by returning null (caller falls back)', () => {
    expect(extractPageId('https://microstrategy.atlassian.net/wiki/x/WwLibAE')).toBeNull()
  })

  it('returns null for non-Confluence URLs', () => {
    expect(extractPageId('https://www.figma.com/design/abc')).toBeNull()
  })

  it('returns null for empty input', () => {
    expect(extractPageId('')).toBeNull()
    expect(extractPageId(null)).toBeNull()
  })
})

describe('fetchConfluencePageTitle', () => {
  it('returns the title for a 200 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ title: 'Personal View Subscription — Final Solution' }),
    }))
    const result = await fetchConfluencePageTitle(
      'https://example.atlassian.net/wiki/spaces/X/pages/123/Some+Title',
      ENV,
    )
    expect(result).toBe('Personal View Subscription — Final Solution')
  })

  it('returns null when URL has no parseable page id', async () => {
    const result = await fetchConfluencePageTitle('https://example.atlassian.net/wiki/x/abc', ENV)
    expect(result).toBeNull()
  })

  it('returns null on 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    const result = await fetchConfluencePageTitle(
      'https://example.atlassian.net/wiki/spaces/X/pages/123/Title',
      ENV,
    )
    expect(result).toBeNull()
  })

  it('returns null when env is missing', async () => {
    const result = await fetchConfluencePageTitle(
      'https://example.atlassian.net/wiki/spaces/X/pages/123/Title',
      {},
    )
    expect(result).toBeNull()
  })
})
```

- [ ] **Step 3: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/confluenceTitleFetcher.test.mjs
```

Expected: import-resolution failure.

- [ ] **Step 4: Implement the fetcher**

Create `skills/qa-plan-orchestrator/scripts/lib/confluenceTitleFetcher.mjs`:

```javascript
/**
 * Extract the numeric page id from a standard Confluence page URL of the form:
 *   https://<host>/wiki/spaces/<space>/pages/<id>/<slug>
 *
 * Returns null for tinyui (`/wiki/x/...`) and non-Confluence URLs. Non-fatal.
 */
export function extractPageId(url) {
  if (!url || typeof url !== 'string') return null
  const match = url.match(/\/wiki\/spaces\/[^/]+\/pages\/(\d+)(?:\/|$)/)
  return match ? match[1] : null
}

/**
 * Fetch the Confluence page title for a given page URL. Non-fatal — returns null on any error.
 *
 * @param {string} url
 * @param {{ baseUrl?: string, email?: string, apiToken?: string }} env
 * @returns {Promise<string|null>}
 */
export async function fetchConfluencePageTitle(url, env) {
  const pageId = extractPageId(url)
  if (!pageId) return null
  if (!env?.baseUrl || !env?.email || !env?.apiToken) return null

  const apiUrl = `${env.baseUrl.replace(/\/$/, '')}/api/v2/pages/${pageId}`
  const auth = Buffer.from(`${env.email}:${env.apiToken}`).toString('base64')

  try {
    const res = await fetch(apiUrl, {
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
    })
    if (!res.ok) return null
    const body = await res.json()
    return typeof body?.title === 'string' && body.title.length > 0 ? body.title : null
  } catch {
    return null
  }
}
```

- [ ] **Step 5: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/confluenceTitleFetcher.test.mjs
```

Expected: 8 tests pass.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/confluenceTitleFetcher.mjs skills/qa-plan-orchestrator/scripts/test/confluenceTitleFetcher.test.mjs
git commit -m "feat(qa-plan-orchestrator): add Confluence page-title fetcher for wiki query enrichment"
```

---

### Task 4b: Broaden buildWikiQueryTexts and wire enrichers into Phase 0

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/wikiHelpers.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/wikiHelpers.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:339-361` (the wiki retrieval block in Phase 0)

- [ ] **Step 1: Lock in current behavior with a baseline test**

Create `skills/qa-plan-orchestrator/scripts/test/wikiHelpers.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { buildWikiQueryTexts } from '../lib/wikiHelpers.mjs'

describe('buildWikiQueryTexts — baseline', () => {
  it('returns featureId when no other inputs are present', () => {
    const result = buildWikiQueryTexts({}, 'BCDA-9155')
    expect(result).toEqual(['BCDA-9155'])
  })

  it('appends deep_research_topics when present', () => {
    const task = { deep_research_topics: ['personal view', 'library subscription'] }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual(['BCDA-9155', 'personal view', 'library subscription'])
  })
})
```

- [ ] **Step 2: Run baseline tests to confirm current GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/wikiHelpers.test.mjs
```

Expected: 2 tests pass.

- [ ] **Step 3: Add failing tests for the new behavior**

Append to the same test file:

```javascript
describe('buildWikiQueryTexts — enriched', () => {
  it('includes feature_summary when populated', () => {
    const task = { feature_summary: 'Open Personal View dashboard subscriptions in Library' }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual([
      'BCDA-9155',
      'Open Personal View dashboard subscriptions in Library',
    ])
  })

  it('includes confluence_page_title when populated', () => {
    const task = { confluence_page_title: 'Personal View Subscription — Final Solution' }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual([
      'BCDA-9155',
      'Personal View Subscription — Final Solution',
    ])
  })

  it('combines featureId, summary, page title, and deep_research_topics in stable order', () => {
    const task = {
      feature_summary: 'Open Personal View',
      confluence_page_title: 'PV Final Solution',
      deep_research_topics: ['locale cache'],
    }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual([
      'BCDA-9155',
      'Open Personal View',
      'PV Final Solution',
      'locale cache',
    ])
  })

  it('drops null and empty-string entries', () => {
    const task = {
      feature_summary: null,
      confluence_page_title: '',
      deep_research_topics: ['', null, 'real topic'],
    }
    const result = buildWikiQueryTexts(task, 'BCDA-9155')
    expect(result).toEqual(['BCDA-9155', 'real topic'])
  })
})
```

- [ ] **Step 4: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/wikiHelpers.test.mjs
```

Expected: 4 new tests fail (existing 2 pass).

- [ ] **Step 5: Update `buildWikiQueryTexts`**

Replace the current body of the exported function in `wikiHelpers.mjs`:

```javascript
export function buildWikiQueryTexts(task, featureId) {
  return [
    featureId,
    task?.feature_summary,
    task?.confluence_page_title,
    ...(Array.isArray(task?.deep_research_topics) ? task.deep_research_topics : []),
  ]
    .map(v => (typeof v === 'string' ? v.trim() : v))
    .filter(v => typeof v === 'string' && v.length > 0)
}
```

- [ ] **Step 6: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/wikiHelpers.test.mjs
```

Expected: all 6 tests pass.

- [ ] **Step 7: Wire the enrichers into Phase 0**

Open `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` and locate the Phase 0 wiki retrieval block (around line 339). Currently:

```javascript
// Wiki knowledge retrieval (non-fatal)
try {
  const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
  const wikiKnowledge = await loadRelevantKnowledge({
    queryTexts: buildWikiQueryTexts(task, featureId),
    limit: 5,
  })
  // ...
}
```

Insert enrichment calls just BEFORE `loadRelevantKnowledge`:

```javascript
// Wiki knowledge retrieval (non-fatal)
try {
  // Enrich query texts (non-fatal). Both fetchers swallow errors and return null.
  if (!task.feature_summary) {
    const { fetchIssueSummary } = await import('../../../../lib/jira/issueSummaryFetcher.mjs')
    const { loadJiraEnv } = await import('../../../../lib/env.mjs') // adjust path if env helper is elsewhere
    const summary = await fetchIssueSummary(featureId, loadJiraEnv())
    if (summary) {
      task.feature_summary = summary
      console.log(`[wiki] Enriched query: jira summary loaded (${summary.length} chars)`)
    }
  }
  if (!task.confluence_page_title && task.seed_confluence_url) {
    const { fetchConfluencePageTitle } = await import('./confluenceTitleFetcher.mjs')
    const { loadConfluenceEnv } = await import('../../../../lib/env.mjs') // adjust path
    const title = await fetchConfluencePageTitle(task.seed_confluence_url, loadConfluenceEnv())
    if (title) {
      task.confluence_page_title = title
      console.log(`[wiki] Enriched query: confluence title loaded ("${title}")`)
    }
  }

  const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
  const wikiKnowledge = await loadRelevantKnowledge({
    queryTexts: buildWikiQueryTexts(task, featureId),
    limit: 5,
  })
  // ... rest unchanged
}
```

If `lib/env.mjs` does not export `loadJiraEnv`/`loadConfluenceEnv`, locate the actual env loader by running:

```bash
grep -rn "JIRA_BASE_URL\|JIRA_EMAIL\|JIRA_API_TOKEN" lib/ skills/jira-cli/scripts/lib/ 2>/dev/null | head -5
```

Use whichever loader returns `{ baseUrl, email, apiToken }` — adjust the import path accordingly. If no shared loader exists, read directly from `process.env`:

```javascript
const env = {
  baseUrl: process.env.JIRA_BASE_URL,
  email: process.env.JIRA_EMAIL,
  apiToken: process.env.JIRA_API_TOKEN,
}
```

- [ ] **Step 8: Persist enriched fields onto run.json for telemetry**

Right after the enrichment block, add:

```javascript
run.wiki_query_texts = buildWikiQueryTexts(task, featureId)
```

Find where `run.wiki_knowledge_loaded_at` is set (existing pattern) and add `run.wiki_query_texts` next to it. Operators can `cat run.json | jq .wiki_query_texts` to debug a 0-result retrieval.

- [ ] **Step 9: Run the full skill suite**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green. If any existing test mocks `loadRelevantKnowledge` or `buildWikiQueryTexts`, ensure mocks still match.

- [ ] **Step 10: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/wikiHelpers.mjs \
        skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs \
        skills/qa-plan-orchestrator/scripts/test/wikiHelpers.test.mjs
git commit -m "feat(qa-plan-orchestrator): broaden wiki query texts with jira summary + confluence title"
```

---

### Task 5: Final-plan metadata header injection

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/finalPlanHeader.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` Phase 7 around line 429 (after `copyFile`)

- [ ] **Step 1: Write failing tests for the header builder**

Create `skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { buildFinalPlanHeader } from '../lib/finalPlanHeader.mjs'

const FULL_INPUTS = {
  featureId: 'BCDA-9155',
  task: {
    feature_id: 'BCDA-9155',
    primary_feature_id: 'BCDA-9155',
    seed_confluence_url: 'https://microstrategy.atlassian.net/wiki/spaces/~645481260/pages/6121718363/PV+Final',
    seed_figma_url: 'https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx',
    feature_summary: 'Open dashboard Personal View subscriptions in Library',
    confluence_page_title: 'Personal View Subscription — Final Solution',
    latest_draft_path: '/abs/path/drafts/qa_plan_phase6_r3.md',
  },
  run: {
    finalized_at: '2026-05-08T07:36:05Z',
  },
  jiraBaseUrl: 'https://strategyagile.atlassian.net',
  jiraIssueArtifactBody: '| Fix Versions | 26.06 |\n| Summary | Open dashboard Personal View… |',
}

describe('buildFinalPlanHeader', () => {
  it('produces a markdown table with all metadata rows when full inputs are available', () => {
    const result = buildFinalPlanHeader(FULL_INPUTS)
    expect(result).toContain('# Feature QA Plan — BCDA-9155')
    expect(result).toContain('| Feature ID | BCDA-9155 |')
    expect(result).toContain('| Jira | https://strategyagile.atlassian.net/browse/BCDA-9155 |')
    expect(result).toContain('| Target Release | 26.06 |')
    expect(result).toContain('Personal View Subscription — Final Solution')
    expect(result).toContain('https://www.figma.com/design/QHYjo6l6ReA7HqAgkJYTyx')
    expect(result).toContain('| Plan Generated | 2026-05-08T07:36:05Z |')
    expect(result).toContain('drafts/qa_plan_phase6_r3.md')
  })

  it('omits the UX/Figma row entirely when no figma url is set', () => {
    const inputs = { ...FULL_INPUTS, task: { ...FULL_INPUTS.task, seed_figma_url: null } }
    const result = buildFinalPlanHeader(inputs)
    expect(result).not.toContain('UX / Figma')
    // other rows still present
    expect(result).toContain('| Feature ID | BCDA-9155 |')
  })

  it('omits the Design Document row when no confluence url is set', () => {
    const inputs = { ...FULL_INPUTS, task: { ...FULL_INPUTS.task, seed_confluence_url: null, confluence_page_title: null } }
    const result = buildFinalPlanHeader(inputs)
    expect(result).not.toContain('Design Document')
  })

  it('escapes pipe characters in summary so they do not break the table', () => {
    const inputs = {
      ...FULL_INPUTS,
      task: { ...FULL_INPUTS.task, feature_summary: 'A | B | C' },
    }
    const result = buildFinalPlanHeader(inputs)
    expect(result).toContain('A \\| B \\| C')
  })

  it('omits Target Release row when jira artifact body has no Fix Versions row', () => {
    const inputs = { ...FULL_INPUTS, jiraIssueArtifactBody: '| Status | In Progress |' }
    const result = buildFinalPlanHeader(inputs)
    expect(result).not.toContain('Target Release')
  })

  it('falls back to "(unknown)" for Plan Generated when run.finalized_at is missing', () => {
    const inputs = { ...FULL_INPUTS, run: {} }
    const result = buildFinalPlanHeader(inputs)
    expect(result).toContain('| Plan Generated | (unknown) |')
  })
})
```

- [ ] **Step 2: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/finalPlanHeader.test.mjs
```

Expected: import resolution failure.

- [ ] **Step 3: Implement the header builder**

Create `skills/qa-plan-orchestrator/scripts/lib/finalPlanHeader.mjs`:

```javascript
/**
 * Build the deterministic metadata header markdown that is prepended to qa_plan_final.md.
 *
 * Pure function. No I/O. Empty/null fields are omitted entirely (rather than rendered as
 * "N/A") so the header is always a valid markdown table without filler rows.
 *
 * @param {{
 *   featureId: string,
 *   task: object,
 *   run: object,
 *   jiraBaseUrl?: string,
 *   jiraIssueArtifactBody?: string,
 * }} inputs
 * @returns {string} Header markdown block, ending with a trailing blank line.
 */
export function buildFinalPlanHeader({ featureId, task, run, jiraBaseUrl, jiraIssueArtifactBody }) {
  const rows = []
  rows.push(['Feature ID', featureId])

  if (jiraBaseUrl) {
    const base = jiraBaseUrl.replace(/\/$/, '')
    rows.push(['Jira', `${base}/browse/${featureId}`])
  }

  const targetRelease = extractField(jiraIssueArtifactBody, 'Fix Versions')
  if (targetRelease) rows.push(['Target Release', targetRelease])

  if (task?.feature_summary) {
    rows.push(['Feature Summary', escapePipes(task.feature_summary)])
  }

  if (task?.seed_confluence_url) {
    const linkText = task.confluence_page_title || task.seed_confluence_url
    rows.push(['Design Document', `[${escapePipes(linkText)}](${task.seed_confluence_url})`])
  }

  if (task?.seed_figma_url) {
    rows.push(['UX / Figma', task.seed_figma_url])
  }

  rows.push(['Plan Generated', run?.finalized_at || '(unknown)'])

  if (task?.latest_draft_path) {
    const rel = task.latest_draft_path.split('/').slice(-2).join('/')
    rows.push(['Source Draft', rel])
  }

  const lines = [
    `# Feature QA Plan — ${featureId}`,
    '',
    '| Field | Value |',
    '| --- | --- |',
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    '',
  ]
  return lines.join('\n')
}

function escapePipes(value) {
  return String(value).replace(/\|/g, '\\|')
}

/**
 * Extract a value from a markdown table body of the form:
 *   | Field Name | Value |
 *
 * Returns the value string trimmed, or null if not found.
 */
function extractField(markdown, fieldName) {
  if (!markdown || typeof markdown !== 'string') return null
  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^\\|\\s*${escaped}\\s*\\|\\s*(.+?)\\s*\\|\\s*$`, 'mi')
  const match = markdown.match(re)
  return match ? match[1].trim() : null
}
```

- [ ] **Step 4: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/finalPlanHeader.test.mjs
```

Expected: 6 tests pass.

- [ ] **Step 5: Wire header injection into Phase 7**

Open `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`. Locate the existing Phase 7 promotion at lines 422-429:

```javascript
const sourcePath = await selectPromotionSource(runDir, state.task)
const finalPath = join(runDir, 'qa_plan_final.md')
const archiveTimestamp = nowCompactTimestamp()
if (await fileExists(finalPath)) {
  const archiveName = `qa_plan_final_${archiveTimestamp}.md`
  await rename(finalPath, join(runDir, archiveName))
}

await copyFile(sourcePath, finalPath)
```

Insert immediately after `copyFile`:

```javascript
// Prepend deterministic metadata header (Task 5 of plan 2026-05-08)
const { buildFinalPlanHeader } = await import('./finalPlanHeader.mjs')
const jiraIssueArtifactPath = join(runDir, 'context', `jira_issue_${featureId}.md`)
const jiraIssueArtifactBody = (await fileExists(jiraIssueArtifactPath))
  ? await readFile(jiraIssueArtifactPath, 'utf8')
  : ''
const header = buildFinalPlanHeader({
  featureId,
  task: state.task,
  run: state.run,
  jiraBaseUrl: process.env.JIRA_BASE_URL,
  jiraIssueArtifactBody,
})
const existingBody = await readFile(finalPath, 'utf8')
// Strip the LLM-generated leading H1 if present so the deterministic header is canonical.
const bodyWithoutLeadingH1 = existingBody.replace(/^#\s+[^\n]*\n+/, '')
await writeFile(finalPath, header + bodyWithoutLeadingH1, 'utf8')
```

If `readFile` and `writeFile` are not already imported in `runPhase.mjs`, add them to the existing `import { ... } from 'node:fs/promises'` line.

- [ ] **Step 6: Smoke test the header injection on the existing BCDA-9155 fixture**

```bash
# Re-run Phase 7 only on the existing run dir
cd /Users/xuyin/Documents/Repository/qa-skills
SPAWN_BRIDGE=stub bash skills/qa-plan-orchestrator/scripts/run.sh BCDA-9155 --resume --dry-run 2>&1 | tail -20
head -25 output/qa-plan-orchestrator/BCDA-9155/qa_plan_final.md
```

Expected: the first ~12 lines of the file are the new metadata header table; the existing intro paragraphs follow.

If the existing run was completed before this change shipped, `--resume` will be a no-op for Phase 7 (already in `phase_7_finalization`). Either delete `output/qa-plan-orchestrator/BCDA-9155/run.json` finalized_at field manually, or run on a separate fresh issue key. Document the expected behavior in commit message.

- [ ] **Step 7: Run the full skill suite**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/finalPlanHeader.mjs \
        skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs \
        skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs
git commit -m "feat(qa-plan-orchestrator): prepend deterministic metadata header to qa_plan_final.md"
```

---

### Task 6: Pre-Requisites slot in plan template

**Files:**
- Modify: `skills/qa-plan-orchestrator/templates/qa-plan-template.md`

- [ ] **Step 1: Read the current template**

```bash
cat skills/qa-plan-orchestrator/templates/qa-plan-template.md
```

- [ ] **Step 2: Insert the Pre-Requisites slot**

Replace the file with this content (preserving the existing example blocks; just inserting the slot at the top):

```markdown
Feature QA Plan (<FEATURE_ID>)

## Pre-Requisites

(Required when scenarios reference test fixtures that must be created before execution. Use one of the two forms below — never leave the section out.)

**Form A — fixtures required:**

### Test <Object-Type-A>
| Name | Shape | Purpose |
| --- | --- | --- |
| <fixture name> | <minimal shape description> | <purpose tag> |

### Test <Object-Type-B>
...

### Test Users (when applicable)
| Name | Profile |
| --- | --- |
| <user fixture> | <profile description> |

**Form B — no fixtures required:**

> No additional fixtures required — the feature exercises existing project objects.

- EndToEnd
    * Subcategory Name <P1>
        - Scenario description in short form
            - Atomic user-visible action
                - Optional deeper atomic action
                    - Observable outcome
                    - Observable outcome
            <!--- Verification note (optional) -->

- Functional
    * Another Subcategory <P2>
        - Scenario description in short form
            - Atomic user-visible action
                - Observable outcome

- XFunc
    * Optional exploratory area <P3>
        - Scenario description in short form
            - Atomic user-visible action
                - Observable outcome

<!-- Traceability note:
Inline HTML comments are the preferred location for source traceability or reviewer-only notes. -->

<!-- Priority note:
Priority behavior is unchanged in this pass. Do not rewrite priority placement as part of the coverage-preservation update. -->
```

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/templates/qa-plan-template.md
git commit -m "feat(qa-plan-orchestrator): add Pre-Requisites slot to plan template"
```

---

### Task 7: Phase 4a prompt instructs the LLM to populate Pre-Requisites

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs:69-184` (the Phase 4a prompt builder — exact line range may differ; locate the function by name)

- [ ] **Step 1: Locate the Phase 4a prompt builder**

```bash
grep -n "phase4a\|Phase 4a\|build.*Phase4a" skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs | head -10
```

The Phase 4a prompt is the agent that produces the subcategory-level scenario draft. The new instruction goes inside the agent task prompt — the prompt may be a template literal or a `[...].join('\n')`.

- [ ] **Step 2: Add a regression test that the prompt mentions Pre-Requisites**

`skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs` already exists (see file listing). Add a new test:

```javascript
import { describe, it, expect } from 'vitest'
import { buildPhase4aPrompt /* or actual exported name */ } from '../lib/promptBuilders.mjs'

describe('buildPhase4aPrompt — pre-requisites instruction', () => {
  it('instructs the agent to emit a ## Pre-Requisites section', () => {
    const prompt = buildPhase4aPrompt({
      featureId: 'BCDA-9155',
      // pass in whatever inputs the existing builder requires; copy from the
      // adjacent existing test in promptBuilders.test.mjs
    })
    expect(prompt).toMatch(/##\s*Pre-Requisites/)
    expect(prompt).toMatch(/no additional fixtures required/i)
    expect(prompt).toMatch(/save as personal view|do not save the dashboard|enter authoring mode/i) // creation invariant phrasing for relevant features
  })
})
```

(Adjust the import name to match the actual exported function — likely `buildPhase4aPrompt` or `buildSubcategoryDraftPrompt` or similar. The existing tests in `promptBuilders.test.mjs` will show the right name.)

- [ ] **Step 3: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/lib/promptBuilders.test.mjs
```

Expected: the new test fails because the prompt does not yet mention Pre-Requisites.

- [ ] **Step 4: Add the instruction block to the Phase 4a prompt**

In `promptBuilders.mjs`, inside the Phase 4a prompt body, insert this paragraph at the position where the agent is given output-format instructions (usually after "produce a markdown plan with the following structure"):

```
## Required: Pre-Requisites section

You MUST emit a `## Pre-Requisites` section as the first section AFTER the H1 metadata header
and BEFORE the first canonical top-category bullet. Two acceptable forms:

**Form A — fixtures required.** When the evidence indicates the feature needs pre-created test
data (specific dashboards, dossiers, datasets, prompts, users, permission profiles,
saved Personal Views or other reusable objects), enumerate them in subsections like
`### Test Dashboards`, `### Test Personal Views`, `### Test Users`, etc. Use stable
descriptive fixture names that scenarios will reference verbatim (e.g., `DSH_BasicGrid`,
`PV_RemoveControl_Single`, `USR_Owner`). Do NOT include real MicroStrategy object IDs
unless explicitly provided in the evidence — fixture creation is downstream and IDs are
assigned at creation time.

For each fixture, include in the table the fixture name, a minimal shape description,
and (for Personal Views or other captured-state objects) the captured manipulations.
For object types where creation is non-trivial (e.g., saving a Personal View on Strategy Web),
state the creation invariant inline (e.g., "enter authoring mode → make changes →
File menu → Save as Personal View → close without saving the dashboard").

**Form B — no fixtures required.** When the feature exercises only existing project objects
(a UI tweak, a backend regression with no test-data dependency), emit a single line:

> No additional fixtures required — the feature exercises existing project objects.

Pick exactly one form. Do not omit the section.
```

- [ ] **Step 5: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/lib/promptBuilders.test.mjs
```

Expected: PASS.

- [ ] **Step 6: Run the full skill suite**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green. Watch for any snapshot test that captures the Phase 4a prompt verbatim — if one fails, update the snapshot intentionally and commit it together.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs \
        skills/qa-plan-orchestrator/scripts/lib/promptBuilders.test.mjs \
        skills/qa-plan-orchestrator/scripts/test/__snapshots__/promptBuilders.test.mjs.snap 2>/dev/null || true
git commit -m "feat(qa-plan-orchestrator): require Phase 4a draft to populate ## Pre-Requisites section"
```

---

### Task 8: Pre-Requisites validator (warn-only)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/preRequisitesValidator.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/preRequisitesValidator.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` (wire as warn-only check)

- [ ] **Step 1: Write failing tests**

Create `skills/qa-plan-orchestrator/scripts/test/preRequisitesValidator.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { validatePreRequisites } from '../lib/preRequisitesValidator.mjs'

describe('validatePreRequisites', () => {
  it('returns no warnings when section is present in form A and all fixture refs resolve', () => {
    const md = `
# Feature QA Plan — X

## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid + 4 selectors | tests |

- EndToEnd
    * Foo
        - Open DSH_BasicGrid
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings).toEqual([])
  })

  it('returns no warnings when section is present in form B', () => {
    const md = `
# Feature QA Plan — X

## Pre-Requisites

> No additional fixtures required — the feature exercises existing project objects.

- EndToEnd
    * Foo
        - Open the dashboard
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings).toEqual([])
  })

  it('warns when section is missing entirely', () => {
    const md = `
# Feature QA Plan — X

- EndToEnd
    * Foo
        - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings.length).toBeGreaterThan(0)
    expect(warnings[0]).toMatch(/Pre-Requisites/i)
  })

  it('warns when scenarios reference a fixture not declared in the section', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |

- EndToEnd
    * Foo
        - Open DSH_NotDefined
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings.some(w => /DSH_NotDefined/.test(w))).toBe(true)
  })

  it('warns when a fixture is declared but never referenced (dead fixture)', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |
| DSH_Unused | grid | dead |

- EndToEnd
    * Foo
        - Open DSH_BasicGrid
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings.some(w => /DSH_Unused.*never referenced|dead fixture/i.test(w))).toBe(true)
  })
})
```

- [ ] **Step 2: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/preRequisitesValidator.test.mjs
```

Expected: import resolution failure.

- [ ] **Step 3: Implement the validator**

Create `skills/qa-plan-orchestrator/scripts/lib/preRequisitesValidator.mjs`:

```javascript
/**
 * Warn-only validator that checks the Pre-Requisites section.
 *
 * Pure function. No I/O. Returns { warnings: string[] }.
 *
 *  - WARN if `## Pre-Requisites` heading is missing entirely.
 *  - WARN per fixture-style identifier referenced in scenarios but not declared in the section.
 *  - WARN per fixture declared in the section that is never referenced by any scenario.
 *
 * Fixture-style identifier is matched as `[A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+` (e.g. DSH_BasicGrid, PV_RemoveViz, USR_Owner).
 */
export function validatePreRequisites(markdown) {
  const warnings = []
  if (typeof markdown !== 'string' || markdown.length === 0) {
    return { warnings: ['Plan markdown is empty — Pre-Requisites validator skipped'] }
  }

  const sectionMatch = markdown.match(/(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/)
  if (!sectionMatch) {
    warnings.push('Plan is missing the `## Pre-Requisites` section. Add Form A (fixture tables) or Form B ("No additional fixtures required").')
    return { warnings }
  }

  const sectionBody = sectionMatch[2]
  const planBody = markdown.slice(sectionMatch.index + sectionMatch[0].length)

  // Form B = single-line "No additional fixtures required" — skip cross-ref checks.
  if (/no additional fixtures required/i.test(sectionBody)) {
    return { warnings }
  }

  // Form A: collect declared fixture names from table rows.
  const declared = new Set()
  for (const line of sectionBody.split('\n')) {
    const m = line.match(/^\|\s*([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\s*\|/)
    if (m) declared.add(m[1])
  }

  // Collect referenced fixture-style identifiers from the rest of the plan.
  const referenced = new Set()
  const fixtureRefRe = /\b([A-Z][A-Za-z0-9]+_[A-Za-z0-9_]+)\b/g
  let m
  while ((m = fixtureRefRe.exec(planBody)) !== null) {
    referenced.add(m[1])
  }

  // Scenarios reference a fixture not in the section.
  for (const ref of referenced) {
    if (!declared.has(ref)) {
      warnings.push(`Scenario references fixture \`${ref}\` but it is not declared in the Pre-Requisites section.`)
    }
  }

  // Section declares a fixture but no scenario references it.
  for (const dec of declared) {
    if (!referenced.has(dec)) {
      warnings.push(`Pre-Requisites declares fixture \`${dec}\` but it is never referenced by any scenario (dead fixture).`)
    }
  }

  return { warnings }
}
```

- [ ] **Step 4: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/preRequisitesValidator.test.mjs
```

Expected: 5 tests pass.

- [ ] **Step 5: Wire into the validation pipeline as warn-only**

Open `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` and locate the function that runs all validators against a draft (look for an array of validator names or a `runValidators` function). Add a call to `validatePreRequisites` whose warnings are pushed to the existing `advisory_findings` / `warnings` collection rather than the blocking `errors` collection.

If the validator pipeline takes a `(markdown) => { errors, warnings }` shape:

```javascript
import { validatePreRequisites } from './preRequisitesValidator.mjs'

// Inside the aggregator, alongside the existing validators:
const preReq = validatePreRequisites(markdown)
warnings.push(...preReq.warnings)
```

If the existing pipeline is structured differently, mirror whatever pattern the closest existing warn-only validator uses.

- [ ] **Step 6: Run the full skill suite**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/preRequisitesValidator.mjs \
        skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs \
        skills/qa-plan-orchestrator/scripts/test/preRequisitesValidator.test.mjs
git commit -m "feat(qa-plan-orchestrator): add warn-only Pre-Requisites validator"
```

---

### Task 9: Phase 7 emits objects_to_create.json via qa-dep-classifier

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` Phase 7

- [ ] **Step 1: Confirm qa-dep-classifier CLI invocation pattern**

```bash
cat skills/qa-dep-classifier/scripts/run.sh 2>/dev/null | head -40
ls skills/qa-dep-classifier/scripts/lib/ 2>/dev/null
```

Identify the canonical invocation (likely `bash skills/qa-dep-classifier/scripts/run.sh --plan <path> --out <path>`). If qa-dep-classifier exposes a JS module with a callable `qaDepClassify({...})` function, prefer that.

- [ ] **Step 2: Write failing tests**

Create `skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.test.mjs`:

```javascript
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitObjectsManifest } from '../lib/objectsManifestEmitter.mjs'

let tmp
beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'objmanifest-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

describe('emitObjectsManifest', () => {
  it('skips writing when plan has Form B (no fixtures required)', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\n> No additional fixtures required — the feature exercises existing project objects.\n`)
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/no fixtures required/i)
    expect(existsSync(outputPath)).toBe(false)
  })

  it('writes JSON when plan has Form A (fixtures present) and classifier is available', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\n### Test Dashboards\n| Name | Shape | Purpose |\n| --- | --- | --- |\n| DSH_X | grid | t |\n`)
    // Inject a stub classifier: write a dummy JSON to outputPath when invoked.
    const fakeClassifier = async ({ planPath: p, outputPath: o }) => {
      writeFileSync(o, JSON.stringify({ feature_id: 'X-1', dashboards: [{ name: 'DSH_X' }], personal_views: [], users: [] }, null, 2))
      return { written: true }
    }
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', classifyFn: fakeClassifier })
    expect(result.written).toBe(true)
    expect(existsSync(outputPath)).toBe(true)
    const json = JSON.parse(readFileSync(outputPath, 'utf8'))
    expect(json.feature_id).toBe('X-1')
  })

  it('returns { written: false, reason } when classifier throws', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\n### Test Dashboards\n| Name | Shape | Purpose |\n| --- | --- | --- |\n| DSH_X | grid | t |\n`)
    const fakeClassifier = async () => { throw new Error('boom') }
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', classifyFn: fakeClassifier })
    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/boom/)
  })

  it('returns { written: false, reason } when plan has no Pre-Requisites section at all', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `# Feature QA Plan — X-1\n\n- EndToEnd\n    * scenario\n`)
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/no Pre-Requisites section/i)
  })
})
```

- [ ] **Step 3: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/objectsManifestEmitter.test.mjs
```

Expected: import-resolution failure.

- [ ] **Step 4: Implement the emitter**

Create `skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs`:

```javascript
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(__dirname, '..', '..', '..', '..')

/**
 * Emit objects_to_create.json next to qa_plan_final.md when the plan declares fixtures.
 *
 * Skips entirely when the plan uses Form B ("no additional fixtures required") or has no
 * Pre-Requisites section. Returns { written, reason? } so callers can log telemetry.
 *
 * @param {{ planPath: string, outputPath: string, featureId: string,
 *           classifyFn?: ({planPath, outputPath, featureId}) => Promise<{written: boolean, error?: string}>
 *         }} args
 */
export async function emitObjectsManifest({ planPath, outputPath, featureId, classifyFn }) {
  if (!existsSync(planPath)) return { written: false, reason: `plan not found at ${planPath}` }
  const md = await readFile(planPath, 'utf8')
  const sectionMatch = md.match(/(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/)
  if (!sectionMatch) return { written: false, reason: 'plan has no Pre-Requisites section' }
  if (/no additional fixtures required/i.test(sectionMatch[2])) {
    return { written: false, reason: 'plan declares no fixtures required' }
  }

  const fn = classifyFn ?? defaultClassifyViaCli
  try {
    const result = await fn({ planPath, outputPath, featureId })
    if (result?.written !== true) {
      return { written: false, reason: result?.error || 'classifier reported no output' }
    }
    return { written: true }
  } catch (err) {
    return { written: false, reason: err.message }
  }
}

function defaultClassifyViaCli({ planPath, outputPath, featureId }) {
  return new Promise((resolve, reject) => {
    const cliPath = join(REPO_ROOT, 'skills', 'qa-dep-classifier', 'scripts', 'run.sh')
    const proc = spawn('bash', [cliPath, '--plan', planPath, '--out', outputPath, '--feature-id', featureId], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    proc.stderr.on('data', d => { stderr += d })
    proc.on('error', err => reject(err))
    proc.on('close', code => {
      if (code === 0 && existsSync(outputPath)) resolve({ written: true })
      else resolve({ written: false, error: `qa-dep-classifier exited ${code}: ${stderr}` })
    })
  })
}
```

- [ ] **Step 5: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/test/objectsManifestEmitter.test.mjs
```

Expected: 4 tests pass.

- [ ] **Step 6: Wire into Phase 7**

In `runPhase.mjs` (Phase 7), after the metadata header injection from Task 5 and AFTER `generateFinalPlanSummaryFromRunDir`, add:

```javascript
// Emit objects_to_create.json companion (Task 9 of plan 2026-05-08)
const { emitObjectsManifest } = await import('./objectsManifestEmitter.mjs')
const objectsPath = join(runDir, 'objects_to_create.json')
const objResult = await emitObjectsManifest({ planPath: finalPath, outputPath: objectsPath, featureId })
if (objResult.written) {
  console.log(`PHASE_7_COMPLETE_OBJECTS: ${objectsPath}`)
} else {
  console.log(`[objects] skipped: ${objResult.reason}`)
}
```

- [ ] **Step 7: Run the full skill suite**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs \
        skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs \
        skills/qa-plan-orchestrator/scripts/test/objectsManifestEmitter.test.mjs
git commit -m "feat(qa-plan-orchestrator): emit objects_to_create.json companion via qa-dep-classifier in Phase 7"
```

---

### Task 10: Phase 7 handles orchestrator-bridge pending compile

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:185-219` (the `injectKnowledge` call site after Phase 7)
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs` (add a test for the resume path)

This is the root-cause fix for "ingest didn't happen" — Phase 7 today only checks `result.compiled / result.reason / result.error`, missing the orchestrator-bridge `result.pending` case. The fix follows the pattern that `qa-browser-test/scripts/lib/runStage.mjs` already implements (search results from earlier exploration confirmed `runStage.mjs` emits `SPAWN_MANIFEST: <path>` for the same pending pattern).

- [ ] **Step 1: Confirm the qa-browser-test reference pattern**

```bash
sed -n '1200,1220p' skills/qa-browser-test/scripts/lib/runStage.mjs
sed -n '1360,1420p' skills/qa-browser-test/scripts/lib/runStage.mjs
```

Note how it: (a) calls `injectKnowledge`; (b) on `result.pending`, prints `SPAWN_MANIFEST: ${result.manifestPath}` and exits 0 with no further state mutation; (c) supports a resume re-entry by passing `{ llmOutputFile: result.llmOutputFile }`.

- [ ] **Step 2: Add a failing test for the pending case**

The current `runPhase.test.mjs` likely covers other phases. Add:

```javascript
import { describe, it, expect, vi, afterEach } from 'vitest'

describe('Phase 7 — wiki injection pending state', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('emits SPAWN_MANIFEST and exits cleanly when injectKnowledge returns pending', async () => {
    // Mock injectKnowledge to return the orchestrator-bridge pending shape.
    vi.doMock('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs', () => ({
      injectKnowledge: vi.fn().mockResolvedValue({
        pending: true,
        manifestPath: '/tmp/spawn_manifest_compile.json',
        llmOutputFile: '/tmp/llm_compile_output.md',
      }),
    }))
    const writes = []
    const origWrite = process.stdout.write.bind(process.stdout)
    process.stdout.write = (chunk, ...rest) => { writes.push(String(chunk)); return origWrite(chunk, ...rest) }
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {})

    // Re-import runPhase fresh so the mock is honored.
    const { handleWikiInjectionResult } = await import('../lib/runPhase.mjs') // new exported helper, see Step 4
    await handleWikiInjectionResult({ pending: true, manifestPath: '/tmp/spawn_manifest_compile.json', llmOutputFile: '/tmp/llm_compile_output.md' })

    expect(writes.some(w => w.includes('SPAWN_MANIFEST: /tmp/spawn_manifest_compile.json'))).toBe(true)
    expect(exitSpy).toHaveBeenCalledWith(0)

    process.stdout.write = origWrite
  })
})
```

- [ ] **Step 3: Run the test to confirm RED**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/lib/runPhase.test.mjs
```

Expected: import error (`handleWikiInjectionResult is not exported`) or assertion failure.

- [ ] **Step 4: Extract the wiki injection result handling into an exported helper**

In `runPhase.mjs`, locate the existing block at lines ~190-216:

```javascript
} else if (phaseId === 'phase7') {
  await runPhase7(featureId, runDir, dryRun)
  // Inject knowledge into wiki (non-fatal; skipped in eval mode)
  if (process.env.EVAL_FIXTURES_DIR) {
    console.log('[wiki] Skipping knowledge injection in eval mode')
  } else try {
    const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
    const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir)
    if (result.compiled) {
      console.log(`[wiki] Knowledge compiled for ${featureId}`)
    } else if (result.reason === 'no-files-collected') {
      console.log(`[wiki] No output files to ingest for ${featureId}`)
    } else if (result.error) {
      console.log(`[wiki] Injection failed (non-fatal): ${result.error}`)
      // Fall back to advisory
      try {
        const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
        console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId))
      } catch { /* advisory module unavailable — skip silently */ }
    }
  } catch (importErr) {
    // ... existing fallback
  }
}
```

Refactor to call a new exported helper that handles all branches including pending:

```javascript
} else if (phaseId === 'phase7') {
  await runPhase7(featureId, runDir, dryRun)
  if (process.env.EVAL_FIXTURES_DIR) {
    console.log('[wiki] Skipping knowledge injection in eval mode')
  } else {
    try {
      const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
      // Resume mode: if state.run carries a pending llm_output_file from a prior run, pass it.
      const opts = state.run?.wiki_pending_llm_output_file
        ? { llmOutputFile: state.run.wiki_pending_llm_output_file }
        : {}
      const result = await injectKnowledge('qa-plan-orchestrator', featureId, runDir, opts)
      await handleWikiInjectionResult(result, { state, featureId, runDir })
    } catch (importErr) {
      try {
        const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
        console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId))
      } catch { /* advisory module unavailable — skip silently */ }
    }
  }
}
```

And add the new exported helper at module scope (top-level alongside other helpers):

```javascript
/**
 * Handle the result of injectKnowledge. Encapsulates all four branches —
 *   compiled, no-files-collected, pending (orchestrator-bridge), and error —
 * so the resume path can stash state and the orchestrator loop can dispatch.
 */
export async function handleWikiInjectionResult(result, { state, featureId, runDir } = {}) {
  if (result?.compiled) {
    console.log(`[wiki] Knowledge compiled for ${featureId}`)
    if (state) {
      state.run.wiki_pending_llm_output_file = null
      state.run.wiki_compiled_article_path = result.articlePath || null
      await saveState(state)
    }
    return
  }

  if (result?.pending && result.manifestPath) {
    // Persist the llm_output_file path so --resume can pick up where we left off.
    if (state) {
      state.run.wiki_pending_llm_output_file = result.llmOutputFile || null
      state.run.wiki_pending_manifest_path = result.manifestPath
      await saveState(state)
    }
    process.stdout.write(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
    process.exit(0)
    return
  }

  if (result?.reason === 'no-files-collected') {
    console.log(`[wiki] No output files to ingest for ${featureId}`)
    return
  }

  if (result?.error) {
    console.log(`[wiki] Injection failed (non-fatal): ${result.error}`)
    if (result.retryCommand) console.log(`[wiki] Retry: ${result.retryCommand}`)
    try {
      const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
      console.log(buildAdvisoryMessage('qa-plan-orchestrator', featureId))
    } catch { /* advisory module unavailable */ }
    return
  }

  console.log(`[wiki] Unrecognized injection result for ${featureId}: ${JSON.stringify(result)}`)
}
```

- [ ] **Step 5: Run the test to confirm GREEN**

```bash
cd skills/qa-plan-orchestrator
npx vitest run scripts/lib/runPhase.test.mjs
```

Expected: PASS.

- [ ] **Step 6: End-to-end verification using the existing BCDA-9155 fixture**

Verify that `--resume` against the existing BCDA-9155 run (which has `spawn_manifest_compile.json` waiting in `knowledge/raw/qa-plan-orchestrator/BCDA-9155/`) now correctly emits `SPAWN_MANIFEST: ...`. Note: this test uses the worktree's existing run directory.

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/elated-mirzakhani-d001d6
SPAWN_BRIDGE=orchestrator bash skills/qa-plan-orchestrator/scripts/run.sh BCDA-9155 --resume 2>&1 | grep -E "SPAWN_MANIFEST|wiki" | head -10
```

Expected: a line like `SPAWN_MANIFEST: <path>/spawn_manifest_compile.json`. The outer orchestrator loop is responsible for dispatching qa-wiki-compiler and re-running with `--resume`, which then loops back through `injectKnowledge` with `opts.llmOutputFile` set, completing the compile.

- [ ] **Step 7: Run the full skill suite**

```bash
cd skills/qa-plan-orchestrator
npm test
```

Expected: all green.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs \
        skills/qa-plan-orchestrator/scripts/lib/runPhase.test.mjs
git commit -m "fix(qa-plan-orchestrator): handle orchestrator-bridge pending compile in Phase 7

Phase 7 previously checked only result.compiled / result.reason / result.error from
injectKnowledge, missing the orchestrator-bridge { pending, manifestPath, llmOutputFile }
return shape. The compile spawn manifest was written but the outer orchestrator loop never
dispatched qa-wiki-compiler, leaving knowledge/raw/<source>/<key>/spawn_manifest_compile.json
abandoned and no article in knowledge/domain/ or knowledge/operational/.

Phase 7 now emits SPAWN_MANIFEST: <path> and persists state.run.wiki_pending_llm_output_file
so --resume re-enters injectKnowledge with the populated llmOutputFile and completes the
compile."
```

---

### Task 11: Update SKILL.md documentation

**Files:**
- Modify: `skills/qa-plan-orchestrator/SKILL.md`

- [ ] **Step 1: Open the existing SKILL.md**

```bash
cat skills/qa-plan-orchestrator/SKILL.md
```

- [ ] **Step 2: Document the new flag and artifacts**

In the Arguments section, add `--figma-url` next to `--confluence-url`:

```markdown
- `--figma-url <url>` — Seed Figma URL captured into `task.json` as `seed_figma_url`. Surfaces in the metadata header of `qa_plan_final.md` as the UX/Figma row. Ignored if `task.json` already has `seed_figma_url` from a prior run.
```

In the Output section, add `objects_to_create.json` next to the existing artifacts:

```markdown
├── objects_to_create.json            ← machine-readable fixture manifest emitted from Pre-Requisites section (only when fixtures are required)
```

Add a new section explaining the metadata header:

```markdown
## Metadata Header

`qa_plan_final.md` always begins with a deterministic markdown table of:
- Feature ID
- Jira URL (derived from `JIRA_BASE_URL`)
- Target Release (parsed from `context/jira_issue_<key>.md`)
- Feature Summary
- Design Document (rendered from `seed_confluence_url` + Confluence page title)
- UX / Figma (rendered from `seed_figma_url`)
- Plan Generated timestamp
- Source Draft path

Empty fields are omitted entirely (no "N/A" rows).
```

Add a new section explaining the Pre-Requisites contract:

```markdown
## Pre-Requisites Contract

Every `qa_plan_final.md` carries a `## Pre-Requisites` section as the first section after the metadata header. Two acceptable forms:

- **Form A — fixtures required.** Per-object-type subsections (`### Test Dashboards`, `### Test Personal Views`, `### Test Users`, etc.) with stable fixture names that scenarios reference verbatim. No real MicroStrategy object IDs are embedded; IDs are assigned at fixture creation time.
- **Form B — no fixtures required.** A single line: `> No additional fixtures required — the feature exercises existing project objects.`

When Form A is used, Phase 7 invokes `qa-dep-classifier` to emit `objects_to_create.json` next to `qa_plan_final.md`. Form B suppresses the JSON emission.

A warn-only validator (preRequisitesValidator.mjs) checks for missing section, fixture refs without declarations, and dead fixtures.
```

Update the wiki integration section to mention the enriched query:

```markdown
### Read path (automatic, every run)

In Phase 0, before calling `loadRelevantKnowledge`, the orchestrator does two non-fatal lookups to enrich the retrieval query:
- `lib/jira/issueSummaryFetcher.mjs` fetches the Jira issue summary
- `confluenceTitleFetcher.mjs` fetches the seed Confluence page title (when `seed_confluence_url` is set)

Both populate fields on `task` (`feature_summary`, `confluence_page_title`) which `buildWikiQueryTexts` includes alongside `feature_id` and `deep_research_topics`. This makes retrieval match by topic, not by Jira key alone. Failures are silently swallowed and retrieval falls back to the narrow query.
```

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/SKILL.md
git commit -m "docs(qa-plan-orchestrator): document --figma-url, metadata header, Pre-Requisites contract, enriched wiki query"
```

---

## Verification

After all 11 tasks land, run the full integration check:

1. **Unit tests:** `cd skills/qa-plan-orchestrator && npm test` — all green.
2. **Cross-skill tests:** `cd /Users/xuyin/Documents/Repository/qa-skills && npm test` — all green (tests under `lib/tests/`).
3. **End-to-end verification with a fresh feature ticket:** pick any feature key and run:
   ```bash
   SPAWN_BRIDGE=orchestrator bash skills/qa-plan-orchestrator/scripts/run.sh <KEY> \
     --confluence-url <design-url> \
     --figma-url <figma-url>
   ```
   Verify in the produced `output/qa-plan-orchestrator/<KEY>/`:
   - `qa_plan_final.md` starts with the metadata header table including all rows.
   - `qa_plan_final.md` contains a `## Pre-Requisites` section (Form A or Form B).
   - `objects_to_create.json` is present iff Pre-Requisites is Form A.
   - `run.json` shows `wiki_query_texts` with topic-rich strings (not just the feature id).
   - `run.json` shows either `wiki_knowledge_article_count > 0` (read hit) or a `wiki_query_texts` value that proves the broader query was used.
   - For wiki ingest: after the qa-wiki-compiler subagent completes the resume cycle, `knowledge/domain/<feature-slug>.md` or `knowledge/operational/<feature-slug>.md` exists.
4. **Regression check on BCDA-9155:** re-running `--resume` on the existing BCDA-9155 worktree run dir should now produce `SPAWN_MANIFEST: <path>` (not silent), and after the outer loop dispatches qa-wiki-compiler, a compiled article appears in the worktree's `knowledge/`.

---

## Self-Review

**Spec coverage:**
- Problem 1 (metadata header) → Task 5 ✓
- Problem 2 (Pre-Requisites section) → Task 6 (template) + Task 7 (prompt) + Task 8 (validator) ✓
- Problem 3 (objects_to_create.json) → Task 9 ✓
- Problem 4a (read query too narrow) → Task 3 (Jira fetcher) + Task 4 (Confluence fetcher) + Task 4b (broaden buildWikiQueryTexts + wire into Phase 0) ✓
- Problem 4b (write path silent abandonment of pending compile manifest) → Task 10 ✓
- Schema/CLI prereqs → Task 1 (schema) + Task 2 (CLI flag) ✓
- Documentation → Task 11 ✓
- Out of scope per user direction (worktree path, seed articles) — explicitly listed and not implemented.

**Placeholder scan:** No "TBD", "TODO", or "fill in later" instructions. Steps that say "find the existing pattern" provide a concrete grep command and explain what to look for.

**Type consistency:**
- `applyFigmaUrlSeed(task, url)` — used in Tasks 1, 2 with the same signature.
- `buildWikiQueryTexts(task, featureId)` — same signature in Tasks 4b and existing code.
- `buildFinalPlanHeader({ featureId, task, run, jiraBaseUrl, jiraIssueArtifactBody })` — same signature in Task 5 test and implementation.
- `validatePreRequisites(markdown)` returns `{ warnings: string[] }` — consistent across Task 8 test and impl.
- `emitObjectsManifest({ planPath, outputPath, featureId, classifyFn? })` returns `{ written: bool, reason?: string }` — consistent across Task 9 test and impl.
- `handleWikiInjectionResult(result, { state, featureId, runDir })` — Task 10 test and impl agree.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-05-08-qa-plan-orchestrator-enhancements.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — fresh subagent per task, review between tasks, fast iteration. Each task is independently testable and committable.

**2. Inline Execution** — tasks executed in this session using executing-plans, batch execution with checkpoints for review.

**Which approach?**
