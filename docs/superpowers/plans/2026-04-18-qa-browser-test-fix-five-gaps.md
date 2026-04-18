# qa-browser-test — Fix the Five Post-BCIN-2681 Gaps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the five gaps surfaced by the BCIN-2681 run so a clean re-run of the same `output/qa-browser-test/BCIN-2681/` directory under `SPAWN_BRIDGE=orchestrator` produces (a) ticked per-step checkboxes, (b) an aggregated `final_report.md`, and (c) a compiled wiki article in `knowledge/operational/` — without any policy violation (no `SPAWN_BRIDGE=claude`).

**Architecture:** Refactor `strategy-knowledge.compile()` so the LLM call is moved to the orchestrator via a spawn manifest (matches Stages 3/4/5/7 in qa-browser-test). Reuse the existing `SPAWN_MANIFEST:` exit-and-resume contract for both the wiki-compile step (Stage 9) and a new aggregation step (Stage 10 `final_report`). Add a per-step checkbox tick + status-summary writer that runs synchronously after each `scenario_result_<id>.json` is consumed in `runExecution`. Add a single `--reconcile-progress` flag so a previously-completed run (BCIN-2681) can be replayed against the new code without losing the existing `scenario_result_*.json` artifacts.

**Tech Stack:** Node 22 ESM, vitest, bash 3.x compatible run.sh, the existing `runSubagent` / spawn-manifest contract from `lib/spawn-bridge.mjs` and `.claude/agents/*.agent.md`.

---

## Why this plan exists (root-cause chain)

```
runStage.mjs:914-920          calls injectKnowledge() synchronously
└─ knowledgeInjector.mjs      collect() works → compile()
   └─ articleCompiler.mjs:66  compile() calls callBridge(prompt) directly
      └─ spawn-bridge.mjs:78  Under SPAWN_BRIDGE=orchestrator: THROWS
         "do not call callBridge — process the spawn manifest via runSubagent"
runStage.mjs:935-947          catches → marks Stage 9 'skipped' with advisory
```

Same root cause drives gap #1 (policy violation), gap #5 (Stage 9 skipped), and gap #2 (no final report — the project has no consolidating stage at all). Gaps #3 (untracked checkboxes) and #4 (per-scenario JSON aggregation) are independent of the bridge issue but live in the same `runExecution` / progress-writer code path, so they batch cleanly into one PR.

## Architecture options considered (ranked by fit)

| Option | Where the LLM call lives | Repo-policy compliant? | Pattern symmetry | Verdict |
|---|---|---|---|---|
| **A. Manifest-pattern refactor (chosen)** | Orchestrator dispatches `qa-wiki-compiler` subagent; strategy-knowledge becomes pure (prompt-build + parse-and-write) | ✅ orchestrator-only | ✅ Mirrors Stages 3/4/5/7 | **Selected** |
| B. Inject `runSubagent` into `compile()` | Strategy-knowledge holds the dispatch logic but uses runSubagent | ✅ technically compliant | ❌ Couples a shared lib to qa-browser-test orchestration | Rejected |
| C. Keep `callBridge`, run with `SPAWN_BRIDGE=claude` | Direct `claude --print` subprocess | ❌ violates "always orchestrator" rule | n/a | Rejected (per user) |
| D. One-off script for BCIN-2681 only | Ad hoc node script | n/a | ❌ doesn't fix the skill | Rejected — user wants a re-runnable fix |

Option A keeps `strategy-knowledge.compile()` reusable (qa-plan-orchestrator and defects-analysis can adopt the same pattern later) and matches every other LLM-driven stage in qa-browser-test.

## Acceptance criteria (verifiable on `output/qa-browser-test/BCIN-2681/`)

After this plan ships and `bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681 --reconcile-progress` is executed (with the orchestrator forwarding spawn manifests), the following must hold:

1. `task.json::stages.knowledge_injection.status === "completed"` (was `skipped`).
2. `task.json::stages.final_report.status === "completed"` (new stage).
3. `output/qa-browser-test/BCIN-2681/final_report.md` exists, lists 23 PASS / 3 FAIL / 5 BLOCKED, includes per-scenario findings, links to `screenshots/<scenario-id>/`.
4. `output/qa-browser-test/BCIN-2681/test_progress.md` has zero `[ ]` for any pass/fail/blocked scenario; `[x]` for passing steps, `[!]` for the failing step in fails, `[~]` for the blocking step in blocked. Status Summary line reflects 23/3/5/0.
5. `knowledge/operational/<slug>-BCIN-2681.md` exists with `status: draft`, indexed via `_catalog.json` (one new entry).
6. No occurrence of `SPAWN_BRIDGE=claude` anywhere in the repo's tracked files (grep verifies).
7. `npm test` is green (≥ 1954 tests passing, plus the new tests added below).

---

## File Structure

### New files

| Path | Responsibility |
|---|---|
| `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` | Pure: build the LLM prompt + the article validator/writer. Extracted from `articleCompiler.mjs`. |
| `skills/strategy-knowledge/scripts/lib/compileManifestBuilder.mjs` | Pure: build `spawn_manifest_compile.json` for the orchestrator. |
| `skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs` | Unit tests for the new pure module. |
| `skills/strategy-knowledge/scripts/test/compileManifestBuilder.test.mjs` | Unit tests for manifest shape. |
| `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` | Pure: build prompt + manifest for the new `final_report` stage. |
| `skills/qa-browser-test/scripts/lib/progressReconciler.mjs` | I/O: scan all `scenario_result_*.json` and replay step-tick + status-summary writes against `test_progress.md`. |
| `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs` | Unit tests. |
| `skills/qa-browser-test/scripts/test/progressReconciler.test.mjs` | Unit + I/O tests. |
| `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs` | Integration test (subprocess spawn). |
| `.claude/agents/qa-wiki-compiler.agent.md` | New subagent: compile raw QA output into a wiki article. |
| `.claude/agents/qa-run-summarizer.agent.md` | New subagent: aggregate per-scenario JSON into `final_report.md`. |

### Modified files

| Path | Change |
|---|---|
| `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs` | Drop direct `callBridge` import; `compile()` becomes a thin orchestrator-aware shim. New `compileFromLlmOutput()` does parse-and-write only. |
| `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` | Detect `SPAWN_BRIDGE=orchestrator` → emit manifest, exit 0 with `SPAWN_MANIFEST: <path>`. Detect `--llm-output <file>` (resume mode) → call `compileFromLlmOutput`. |
| `skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs` | Returns `{ pending: true, manifestPath }` when compile hits orchestrator path; returns existing shape for collect-only / completed cases. |
| `skills/strategy-knowledge/SKILL.md` | Replace `SPAWN_BRIDGE=claude` examples with the orchestrator-pattern flow. |
| `skills/qa-browser-test/scripts/lib/runStage.mjs` | Refactor `runKnowledgeInjection`: emit manifest + `--resume` consumes LLM output, writes article, marks completed. New `runFinalReport` handler. New `STAGE_HANDLERS.final_report`. Wire `progressReconciler` into `runExecution`'s scenario-result consumption loop. |
| `skills/qa-browser-test/scripts/lib/workflowState.mjs` | Add `final_report` to `STAGE_ORDER`, default-stage map, run schema (`final_report_completed_at`), and `isRunCompleted` (final stage now `final_report`). |
| `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs` | Add `updateScenarioStepBoxes`, `updateStatusSummary` pure functions + their I/O wrappers. |
| `skills/qa-browser-test/scripts/run.sh` | Add `--reconcile-progress` flag (passes `RECONCILE_PROGRESS=1` to runStage). Fix line 234 empty-array bash 3.x crash (`"${ENV_ARGS[@]+"${ENV_ARGS[@]}"}"`). |
| `skills/qa-browser-test/SKILL.md` | Document new Stage 10 + checkbox legend (`[x]`/`[!]`/`[~]`) + `--reconcile-progress` flag. Bump pipeline table from 9 to 10 stages. |
| `skills/qa-browser-test/scripts/lib/showStatus.mjs` | Surface `final_report` stage in `--status` output. |
| Various existing `*.test.mjs` files | Update fixtures that hard-code 9 stages to expect 10. |

### Files NOT touched (intentionally)

- `lib/spawn-bridge.mjs` — the `throw` at line 78 is correct; the fix is in callers, not the bridge.
- `skills/strategy-knowledge/scripts/lib/rawCollector.mjs` — already pure, no LLM, works.
- `lib/wiki-retrieval.mjs` — Stage 2 retrieval already works fine.

---

## Bite-Sized Tasks

> All commands assume `cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/laughing-beaver-57a3b9` first.
> Run `nvm use` once at the start of the session — Node 22 is required.

### Task 1: Extract `buildCompilePrompt` and `validateAndPrepareArticle` into a pure module

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs`
- Create: `skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs` with:

```javascript
import { describe, it, expect } from 'vitest'
import {
  buildCompilePrompt,
  validateAndPrepareArticle,
  truncateRawContent,
  buildSlug,
} from '../lib/compilePromptBuilder.mjs'

describe('buildCompilePrompt', () => {
  it('embeds source, runKey, raw content, ISO timestamp, and catalog wikilink hints', () => {
    const prompt = buildCompilePrompt(
      'qa-browser-test',
      'BCIN-2681',
      'lessons body here',
      ['session-recovery', 'login-flow'],
      '2026-04-18T10:00:00Z',
    )
    expect(prompt).toContain('qa-browser-test/BCIN-2681')
    expect(prompt).toContain('2026-04-18T10:00:00Z')
    expect(prompt).toContain('lessons body here')
    expect(prompt).toContain('- session-recovery')
    expect(prompt).toContain('- login-flow')
    expect(prompt).toContain('IMPORTANT: Output ONLY the markdown file')
  })
})

describe('validateAndPrepareArticle', () => {
  const validMd = `---\ntitle: Foo\ntype: operational\ntags: [login]\nsource: x/Y\nsource_files: []\ncreated_at: 2026-04-18T10:00:00Z\nupdated_at: 2026-04-18T10:00:00Z\nstatus: draft\n---\n\n# Foo\n\nbody`

  it('accepts a well-formed article and returns frontmatter+body', () => {
    const r = validateAndPrepareArticle(validMd)
    expect(r.ok).toBe(true)
    expect(r.frontmatter.title).toBe('Foo')
    expect(r.body).toContain('# Foo')
  })

  it('rejects missing frontmatter', () => {
    const r = validateAndPrepareArticle('# no fm')
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/frontmatter/i)
  })

  it('rejects invalid type', () => {
    const bad = validMd.replace('type: operational', 'type: bogus')
    const r = validateAndPrepareArticle(bad)
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/Invalid type/)
  })
})

describe('truncateRawContent', () => {
  it('returns input unchanged when under the word limit', () => {
    const small = 'one two three'
    expect(truncateRawContent(small)).toBe(small)
  })
  it('truncates oversized inputs with a marker', () => {
    const big = Array.from({ length: 7000 }, (_, i) => `w${i}`).join(' ')
    const out = truncateRawContent(big)
    expect(out).toContain('[... truncated ...]')
    expect(out.length).toBeLessThan(big.length)
  })
})

describe('buildSlug', () => {
  it('lowercases, hyphenates, and appends runKey', () => {
    expect(buildSlug('Login Flow Patterns!', 'BCIN-2681')).toBe('login-flow-patterns-BCIN-2681')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`
Expected: FAIL with `Failed to load url ../lib/compilePromptBuilder.mjs`.

- [ ] **Step 3: Create the pure module**

Create `skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs` with:

```javascript
// Pure: prompt construction + LLM-output validation for strategy-knowledge compile.
// No I/O, no callBridge — that lives in the orchestrator-driven cmd-compile.mjs path.

import { parse } from './articleFrontmatter.mjs'

const VALID_TYPES = new Set(['domain', 'operational'])
const ALLOWED_FM_FIELDS = new Set([
  'title', 'type', 'tags', 'source', 'source_files',
  'created_at', 'updated_at', 'status',
])
const WORD_LIMIT = 6000
const FIRST_WORDS = 500
const LAST_WORDS = 2000

export function truncateRawContent(content) {
  const words = content.split(/\s+/)
  if (words.length <= WORD_LIMIT) return content
  const firstPart = words.slice(0, FIRST_WORDS).join(' ')
  const lastPart = words.slice(-LAST_WORDS).join(' ')
  return `${firstPart}\n\n[... truncated ...]\n\n${lastPart}`
}

export function buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso) {
  const wikilinkContext = catalogSlugs.length > 0
    ? `\nExisting wiki articles (use these slugs in [[wikilinks]]):\n${catalogSlugs.map(s => `- ${s}`).join('\n')}\n`
    : ''

  return `You are a technical wiki editor. Synthesize the raw QA output below into a wiki article.

${wikilinkContext}
Output a complete markdown file with:
1. Valid YAML frontmatter between --- delimiters with these fields:
   - title: (concise article title)
   - type: domain OR operational
   - tags: [comma-separated tags from: report, workstation, webstation, bi-web, library, prompt, attribute-editor, metric-editor, dashboard, template, import, export, consumption, contextual-link, view-filter, report-filter, authoring, save, i18n, sdk, login, navigation, session, selector, environment, api, regression, performance, security, accessibility]
   - source: ${source}/${runKey}
   - source_files: []
   - created_at: ${nowIso}
   - updated_at: ${nowIso}
   - status: draft
2. Body with sections: summary paragraph, ## Key Facts (bullet list), ## Related ([[wikilinks]] to existing articles), ## Evidence (source refs)

IMPORTANT: Output ONLY the markdown file. No explanation or commentary.

---
RAW INPUT:

${rawContent}
`
}

export function validateAndPrepareArticle(md) {
  const { frontmatter, body } = parse(md)
  if (!frontmatter) return { ok: false, reason: 'No valid YAML frontmatter found' }
  if (!frontmatter.title || String(frontmatter.title).trim() === '') {
    return { ok: false, reason: 'Missing required frontmatter field: title' }
  }
  if (!frontmatter.type) {
    return { ok: false, reason: 'Missing required frontmatter field: type' }
  }
  if (!VALID_TYPES.has(String(frontmatter.type).trim())) {
    return { ok: false, reason: `Invalid type '${frontmatter.type}'. Must be 'domain' or 'operational'` }
  }
  return { ok: true, frontmatter, body }
}

export function whitelistFrontmatter(frontmatter) {
  const clean = {}
  for (const key of ALLOWED_FM_FIELDS) {
    if (key in frontmatter) clean[key] = frontmatter[key]
  }
  return clean
}

export function buildSlug(title, runKey) {
  const titlePart = String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${titlePart}-${runKey}`
}

export function stripCodeFences(text) {
  return text.trim()
    .replace(/^```(?:markdown|md)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim()
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/compilePromptBuilder.mjs skills/strategy-knowledge/scripts/test/compilePromptBuilder.test.mjs
git commit -m "feat(strategy-knowledge): extract pure compile prompt + validation helpers"
```

---

### Task 2: Refactor `articleCompiler.mjs` to use the pure helpers and expose `compileFromLlmOutput`

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/articleCompiler.test.mjs` (existing tests must still pass; add one for the new entry point)

- [ ] **Step 1: Write the failing test for the new entry point**

Append to `skills/strategy-knowledge/scripts/test/articleCompiler.test.mjs` inside the existing `describe('articleCompiler.compile')` block (or a new describe):

```javascript
describe('articleCompiler.compileFromLlmOutput', () => {
  let tmpRoot, knowledgeDir
  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'compile-from-llm-'))
    knowledgeDir = join(tmpRoot, 'knowledge')
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify(makeCatalog()))
  })
  afterEach(() => { rmSync(tmpRoot, { recursive: true, force: true }) })

  it('writes a valid article to knowledge/operational/ from a precomputed LLM output', async () => {
    const { compileFromLlmOutput } = await import('../lib/articleCompiler.mjs')
    const llmOutput = makeValidArticle()
    const result = await compileFromLlmOutput({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      llmOutput,
      knowledgeDir,
    })
    expect(result.error).toBeUndefined()
    expect(existsSync(result.articlePath)).toBe(true)
    const content = readFileSync(result.articlePath, 'utf8')
    expect(content).toMatch(/status: draft/)
  })

  it('returns an error when LLM output is missing frontmatter', async () => {
    const { compileFromLlmOutput } = await import('../lib/articleCompiler.mjs')
    const result = await compileFromLlmOutput({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      llmOutput: '# nothing here',
      knowledgeDir,
    })
    expect(result.error).toMatch(/Invalid article/)
    expect(result.retryCommand).toMatch(/strategy-knowledge\/scripts\/run\.sh compile/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/articleCompiler.test.mjs`
Expected: FAIL with `compileFromLlmOutput is not a function` (or similar import error).

- [ ] **Step 3: Refactor `articleCompiler.mjs`**

Rewrite `skills/strategy-knowledge/scripts/lib/articleCompiler.mjs` to:

```javascript
// I/O module: article compiler for strategy-knowledge ingest pipeline.
// Two entry points:
//   compile(source, runKey, rawDir, knowledgeDir, opts) — read raw, build prompt, optionally
//     call provided callBridge to obtain LLM output, then validate+write. The default
//     callBridge throws under SPAWN_BRIDGE=orchestrator; the orchestrator-aware path lives
//     in cmd-compile.mjs (which emits a spawn manifest instead of calling callBridge here).
//   compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir }) — pure wrt the LLM:
//     callers obtain the LLM output by any means (orchestrator subagent, CLI test, mock)
//     and pass it in for validation + writing.

import { mkdirSync, readFileSync, readdirSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { callBridge as defaultCallBridge } from '../../../../lib/spawn-bridge.mjs'
import { serialize } from './articleFrontmatter.mjs'
import { isValidTag } from './tagRegistry.mjs'
import {
  buildCompilePrompt,
  validateAndPrepareArticle,
  whitelistFrontmatter,
  buildSlug,
  stripCodeFences,
  truncateRawContent,
} from './compilePromptBuilder.mjs'

export { truncateRawContent }

export async function compile(source, runKey, rawDir, knowledgeDir, opts = {}) {
  const callBridgeFn = opts.callBridge ?? defaultCallBridge
  const rawRunDir = join(rawDir, source, runKey)
  if (!existsSync(rawRunDir)) {
    return {
      error: `Raw directory not found for ${source}/${runKey}. Run collect first.`,
      warnings: [],
      retryCommand: buildRetryCommand(source, runKey),
    }
  }
  const rawContent = readRawFiles(rawRunDir)
  const truncatedContent = truncateRawContent(rawContent)
  const catalogSlugs = loadCatalogSlugs(knowledgeDir)
  const nowIso = new Date().toISOString()
  const prompt = buildCompilePrompt(source, runKey, truncatedContent, catalogSlugs, nowIso)
  let llmOutput
  try {
    llmOutput = await callBridgeFn(prompt)
  } catch (err) {
    return {
      error: `LLM call failed: ${err.message}`,
      warnings: [],
      retryCommand: buildRetryCommand(source, runKey),
    }
  }
  return compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
}

export async function compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir }) {
  const cleaned = stripCodeFences(llmOutput)
  const validation = validateAndPrepareArticle(cleaned)
  if (!validation.ok) {
    return {
      error: `Invalid article from LLM: ${validation.reason}`,
      warnings: [],
      retryCommand: buildRetryCommand(source, runKey),
    }
  }
  const { frontmatter, body } = validation
  const cleanFm = whitelistFrontmatter(frontmatter)
  cleanFm.status = 'draft'

  const warnings = []
  const rawTags = Array.isArray(cleanFm.tags) ? cleanFm.tags : []
  for (const tag of rawTags) {
    if (!isValidTag(tag)) warnings.push(`Unknown tag '${tag}' — not in canonical tag registry`)
  }
  if (Array.isArray(cleanFm.source_files)) {
    cleanFm.source_files = cleanFm.source_files.filter(f =>
      typeof f === 'string' && !f.startsWith('/') && !f.includes('..'))
  }

  const articleType = cleanFm.type
  const articleDir = join(knowledgeDir, articleType)
  mkdirSync(articleDir, { recursive: true })
  const slug = buildSlug(cleanFm.title || 'article', runKey)
  const finalSlug = findAvailableSlug(articleDir, slug)
  const articlePath = join(articleDir, `${finalSlug}.md`)
  const finalContent = serialize(cleanFm, body)
  const tmpPath = `${articlePath}.tmp`
  writeFileSync(tmpPath, finalContent, 'utf-8')
  renameSync(tmpPath, articlePath)
  return { articlePath, warnings }
}

function readRawFiles(rawRunDir) {
  const parts = []
  try {
    const entries = readdirSync(rawRunDir)
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue
      try {
        const content = readFileSync(join(rawRunDir, entry), 'utf-8')
        parts.push(`### File: ${entry}\n\n${content}`)
      } catch { /* skip */ }
    }
  } catch { /* empty */ }
  const contextDir = join(rawRunDir, 'context')
  try {
    const entries = readdirSync(contextDir)
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue
      try {
        const content = readFileSync(join(contextDir, entry), 'utf-8')
        parts.push(`### File: context/${entry}\n\n${content}`)
      } catch { /* skip */ }
    }
  } catch { /* no context */ }
  return parts.join('\n\n---\n\n')
}

function loadCatalogSlugs(knowledgeDir) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  try {
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
    return (catalog.entries || []).map(e => e.slug).filter(Boolean)
  } catch { return [] }
}

function findAvailableSlug(dir, baseSlug) {
  if (!existsSync(join(dir, `${baseSlug}.md`))) return baseSlug
  let counter = 2
  while (existsSync(join(dir, `${baseSlug}-${counter}.md`))) counter++
  return `${baseSlug}-${counter}`
}

function buildRetryCommand(source, runKey) {
  return `bash skills/strategy-knowledge/scripts/run.sh compile --source ${source} --run ${runKey}`
}

// Internal exports for orchestrator-pattern callers (cmd-compile.mjs).
export { readRawFiles, loadCatalogSlugs, buildRetryCommand }
```

- [ ] **Step 4: Run all strategy-knowledge tests**

Run: `npx vitest run skills/strategy-knowledge/`
Expected: PASS (existing test count + 2 new tests).

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/articleCompiler.mjs skills/strategy-knowledge/scripts/test/articleCompiler.test.mjs
git commit -m "refactor(strategy-knowledge): expose compileFromLlmOutput; reuse pure helpers"
```

---

### Task 3: Build the spawn manifest helper for `strategy-knowledge` compile

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/compileManifestBuilder.mjs`
- Create: `skills/strategy-knowledge/scripts/test/compileManifestBuilder.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-knowledge/scripts/test/compileManifestBuilder.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { buildCompileManifest } from '../lib/compileManifestBuilder.mjs'

describe('buildCompileManifest', () => {
  it('produces a manifest with one request targeting the qa-wiki-compiler agent', () => {
    const manifest = buildCompileManifest({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      prompt: 'compile this',
      outputFile: '/abs/path/llm_compile_output.md',
    })
    expect(manifest.requests).toHaveLength(1)
    const req = manifest.requests[0]
    expect(req.openclaw.agentName).toBe('qa-wiki-compiler')
    expect(req.openclaw.args.task).toBe('compile this')
    expect(req.openclaw.args.output_file).toBe('/abs/path/llm_compile_output.md')
    expect(req.openclaw.args.output_format).toBe('markdown')
    expect(req.openclaw.args.label).toBe('wiki-compile-qa-browser-test-BCIN-2681')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compileManifestBuilder.test.mjs`
Expected: FAIL `Failed to load url ../lib/compileManifestBuilder.mjs`.

- [ ] **Step 3: Create the manifest builder**

Create `skills/strategy-knowledge/scripts/lib/compileManifestBuilder.mjs`:

```javascript
// Pure: build the spawn manifest the orchestrator dispatches to qa-wiki-compiler.
// Subagent reads its prompt (which embeds raw QA output + catalog slugs) and writes
// a single markdown article body to outputFile. cmd-compile.mjs picks the file up
// on --resume and feeds it to compileFromLlmOutput.

export function buildCompileManifest({ source, runKey, prompt, outputFile }) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-wiki-compiler',
          args: {
            label: `wiki-compile-${source}-${runKey}`,
            task: prompt,
            output_file: outputFile,
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/compileManifestBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/compileManifestBuilder.mjs skills/strategy-knowledge/scripts/test/compileManifestBuilder.test.mjs
git commit -m "feat(strategy-knowledge): add compile spawn-manifest builder"
```

---

### Task 4: Add the `qa-wiki-compiler` agent definition

**Files:**
- Create: `.claude/agents/qa-wiki-compiler.agent.md`

- [ ] **Step 1: Write the agent file**

Create `.claude/agents/qa-wiki-compiler.agent.md`:

```markdown
---
name: qa-wiki-compiler
description: Synthesizes raw QA skill output into a single wiki-article markdown file with valid YAML frontmatter. Output ONLY the markdown — no commentary, no code fences.
tools:
  - Write
---

You are a technical wiki editor for the strategy-knowledge knowledge base.

## Your Task

Read the raw QA output supplied in your prompt and synthesize it into one wiki-article markdown file.

## Output

Write a single `.md` file to the absolute path given as `output_file` in your spawn manifest. Do NOT print the article — write it directly via the Write tool.

The file MUST contain:

1. Valid YAML frontmatter between `---` delimiters with these fields:
   - `title:` concise article title (a noun phrase)
   - `type:` either `domain` or `operational`
   - `tags:` list drawn ONLY from the canonical tag set spelled out in the prompt
   - `source:` the `<skill>/<run-key>` value supplied
   - `source_files: []`
   - `created_at:` ISO timestamp from the prompt
   - `updated_at:` same ISO timestamp
   - `status: draft`
2. Body sections in this order:
   - One-paragraph summary
   - `## Key Facts` (bullet list of the most reusable findings)
   - `## Related` (`[[wikilinks]]` to existing articles named in the prompt; omit the section if none apply)
   - `## Evidence` (citations of the source files / scenarios the facts came from)

## Rules

- Output ONLY the markdown file — no markdown code fences, no explanations, no preamble.
- Do not invent tags outside the supplied registry.
- Prefer reusable operational lessons (selectors, login flows, gotchas) over scenario-specific narratives.
- If the raw input is too thin to support an article (no concrete facts), still emit valid frontmatter with a one-line body explaining what was missing.
```

- [ ] **Step 2: Verify the file is well-formed**

Run: `head -10 .claude/agents/qa-wiki-compiler.agent.md`
Expected: shows the frontmatter starting with `---\nname: qa-wiki-compiler`.

- [ ] **Step 3: Commit**

```bash
git add .claude/agents/qa-wiki-compiler.agent.md
git commit -m "feat(agents): add qa-wiki-compiler agent for orchestrator-driven article compile"
```

---

### Task 5: Refactor `cmd-compile.mjs` to support orchestrator manifest emission + resume

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/run-sh.test.mjs` (or create a new `cmd-compile.test.mjs` if cleaner)

- [ ] **Step 1: Write failing tests**

Create `skills/strategy-knowledge/scripts/test/cmd-compile.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-compile.mjs')
const NODE = process.execPath

function setupKnowledgeDir() {
  const root = mkdtempSync(join(tmpdir(), 'cmd-compile-test-'))
  const kb = join(root, 'kb')
  mkdirSync(join(kb, 'raw', 'qa-browser-test', 'BCIN-2681'), { recursive: true })
  mkdirSync(join(kb, 'operational'), { recursive: true })
  writeFileSync(
    join(kb, 'raw', 'qa-browser-test', 'BCIN-2681', 'lessons_learned.md'),
    '# lessons\nclick a button',
  )
  writeFileSync(join(kb, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return { root, kb }
}

describe('cmd-compile under SPAWN_BRIDGE=orchestrator', () => {
  it('emits a SPAWN_MANIFEST line and writes the manifest file', () => {
    const { root, kb } = setupKnowledgeDir()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--source', 'qa-browser-test', '--run', 'BCIN-2681'], {
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
        encoding: 'utf8',
        timeout: 15000,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      const manifestPath = r.stdout.split('\n').find(l => l.startsWith('SPAWN_MANIFEST: ')).split(': ')[1].trim()
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.requests[0].openclaw.agentName).toBe('qa-wiki-compiler')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('with --llm-output, writes the article and exits 0', () => {
    const { root, kb } = setupKnowledgeDir()
    const llmFile = join(root, 'llm_out.md')
    writeFileSync(llmFile,
      `---\ntitle: Test\ntype: operational\ntags: [login]\nsource: qa-browser-test/BCIN-2681\nsource_files: []\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n# Test\n\nbody`)
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test',
        '--run', 'BCIN-2681',
        '--llm-output', llmFile,
      ], {
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
        encoding: 'utf8',
        timeout: 15000,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/Article written:/)
      expect(existsSync(join(kb, 'operational', 'test-BCIN-2681.md'))).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/cmd-compile.test.mjs`
Expected: FAIL — current cmd-compile.mjs doesn't recognize `SPAWN_BRIDGE=orchestrator` and doesn't accept `--llm-output`.

- [ ] **Step 3: Rewrite `cmd-compile.mjs`**

Replace `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` with:

```javascript
#!/usr/bin/env node
// CLI command: compile
// Two modes:
//   1. SPAWN_BRIDGE=orchestrator (no --llm-output): build prompt + manifest, emit
//      SPAWN_MANIFEST: <path>, exit 0. The orchestrator dispatches qa-wiki-compiler
//      and re-runs us with --llm-output <file>.
//   2. SPAWN_BRIDGE=orchestrator + --llm-output <file>: read the file, validate,
//      write the article. (Resume path.)
//   3. Other SPAWN_BRIDGE values (claude, codex, custom binary): legacy in-process
//      LLM call via lib/spawn-bridge.mjs. CLI-only sessions still work.

import { join, dirname, resolve } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compile, compileFromLlmOutput, truncateRawContent, readRawFiles, loadCatalogSlugs } from './articleCompiler.mjs'
import { buildCompilePrompt } from './compilePromptBuilder.mjs'
import { buildCompileManifest } from './compileManifestBuilder.mjs'

const JIRA_KEY_REGEX = /^[A-Z][A-Z0-9]+-\d+$/
const __dirname = dirname(fileURLToPath(import.meta.url))

function usage() {
  console.log('Usage: cmd-compile.mjs <knowledge-dir> --source <skill> --run <key> [--llm-output <file>]')
  console.log('')
  console.log('Modes:')
  console.log('  SPAWN_BRIDGE=orchestrator (no --llm-output): emit spawn manifest, exit 0')
  console.log('  SPAWN_BRIDGE=orchestrator + --llm-output <file>: validate and write article')
  console.log('  SPAWN_BRIDGE=claude|codex|<binary>: legacy in-process compile (CLI use)')
}

const knowledgeDir = process.argv[2]
if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

const args = process.argv.slice(3)
let source = null, runKey = null, llmOutputFile = null
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--source' && args[i + 1]) source = args[++i]
  else if (args[i] === '--run' && args[i + 1]) runKey = args[++i]
  else if (args[i] === '--llm-output' && args[i + 1]) llmOutputFile = args[++i]
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  usage()
  process.exit(1)
}
if (!JIRA_KEY_REGEX.test(runKey)) {
  console.error(`Error: invalid run key '${runKey}'. Expected Jira key format.`)
  process.exit(1)
}

const rawDir = join(knowledgeDir, 'raw')
const bridge = process.env.SPAWN_BRIDGE || ''

async function runOrchestratorEmit() {
  const rawRunDir = join(rawDir, source, runKey)
  if (!existsSync(rawRunDir)) {
    console.error(`Error: raw directory not found at ${rawRunDir}. Run 'collect' first.`)
    process.exit(1)
  }
  const rawContent = truncateRawContent(readRawFiles(rawRunDir))
  const catalogSlugs = loadCatalogSlugs(knowledgeDir)
  const nowIso = new Date().toISOString()
  const prompt = buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso)
  const outputFile = join(rawRunDir, 'llm_compile_output.md')
  const manifest = buildCompileManifest({ source, runKey, prompt, outputFile })
  const manifestPath = join(rawRunDir, 'spawn_manifest_compile.json')
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

async function runOrchestratorResume() {
  if (!existsSync(llmOutputFile)) {
    console.error(`Error: --llm-output file not found at ${llmOutputFile}`)
    process.exit(1)
  }
  const llmOutput = readFileSync(llmOutputFile, 'utf8')
  const result = await compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
  if (result.warnings?.length) {
    for (const w of result.warnings) console.warn(`[compile] Warning: ${w}`)
  }
  if (result.error) {
    console.error(`[compile] Error: ${result.error}`)
    if (result.retryCommand) console.error(`[compile] Retry: ${result.retryCommand}`)
    process.exit(1)
  }
  console.log(`[compile] Article written: ${result.articlePath.replace(knowledgeDir + '/', 'knowledge/')}`)
  console.log('[compile] Status: draft — review before promoting to reviewed')
  console.log('[compile] Next step: run reindex to update the catalog')
  console.log('  bash skills/strategy-knowledge/scripts/run.sh reindex')
}

async function runLegacyInProcess() {
  console.log(`[compile] Synthesizing ${source}/${runKey} → wiki article...`)
  const result = await compile(source, runKey, rawDir, knowledgeDir)
  if (result.warnings?.length) {
    for (const w of result.warnings) console.warn(`[compile] Warning: ${w}`)
  }
  if (result.error) {
    console.error(`[compile] Error: ${result.error}`)
    if (result.retryCommand) console.error(`[compile] Retry: ${result.retryCommand}`)
    process.exit(1)
  }
  console.log(`[compile] Article written: ${result.articlePath.replace(knowledgeDir + '/', 'knowledge/')}`)
  console.log('[compile] Status: draft — review before promoting to reviewed')
}

if (bridge === 'orchestrator') {
  if (llmOutputFile) {
    await runOrchestratorResume()
  } else {
    await runOrchestratorEmit()
  }
} else {
  await runLegacyInProcess()
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/cmd-compile.test.mjs`
Expected: PASS, both tests.

- [ ] **Step 5: Run full strategy-knowledge suite**

Run: `npx vitest run skills/strategy-knowledge/`
Expected: PASS, no regressions.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-compile.mjs skills/strategy-knowledge/scripts/test/cmd-compile.test.mjs
git commit -m "feat(strategy-knowledge): orchestrator-mode compile (manifest emit + resume)"
```

---

### Task 6: Update `knowledgeInjector.mjs` to surface the orchestrator-pending case

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/knowledgeInjector.test.mjs`

- [ ] **Step 1: Write failing test**

Append a new `describe` block to `skills/strategy-knowledge/scripts/test/knowledgeInjector.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { injectKnowledge } from '../lib/knowledgeInjector.mjs'

describe('injectKnowledge — orchestrator emit mode', () => {
  it('returns { pending: true, manifestPath, llmOutputFile } when SPAWN_BRIDGE=orchestrator and no llmOutput supplied', async () => {
    const root = mkdtempSync(join(tmpdir(), 'inject-orchestrator-'))
    const outputDir = join(root, 'output')
    const knowledgeDir = join(root, 'kb')
    const rawDir = join(knowledgeDir, 'raw')
    mkdirSync(join(outputDir, 'qa-browser-test', 'BCIN-2681'), { recursive: true })
    writeFileSync(join(outputDir, 'qa-browser-test', 'BCIN-2681', 'lessons.md'), '# lessons\nfact')
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ entries: [] }))

    const prevBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'
    try {
      const result = await injectKnowledge('qa-browser-test', 'BCIN-2681', undefined, {
        outputDir, knowledgeDir, rawDir,
      })
      expect(result.pending).toBe(true)
      expect(result.manifestPath).toMatch(/spawn_manifest_compile\.json$/)
      expect(result.llmOutputFile).toMatch(/llm_compile_output\.md$/)
    } finally {
      process.env.SPAWN_BRIDGE = prevBridge
      rmSync(root, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run test, see it fail**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/knowledgeInjector.test.mjs -t orchestrator`
Expected: FAIL — current `injectKnowledge` always calls `compileFn` directly.

- [ ] **Step 3: Update `knowledgeInjector.mjs`**

Replace the existing `injectKnowledge` body with:

```javascript
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { buildCompilePrompt } from './compilePromptBuilder.mjs'
import { buildCompileManifest } from './compileManifestBuilder.mjs'

async function loadDefaultCollect() {
  const mod = await import('./rawCollector.mjs')
  return mod.collect
}
async function loadDefaultCompile() {
  const mod = await import('./articleCompiler.mjs')
  return mod.compile
}
async function loadCompileFromLlmOutput() {
  const mod = await import('./articleCompiler.mjs')
  return mod.compileFromLlmOutput
}
async function loadRawHelpers() {
  const mod = await import('./articleCompiler.mjs')
  return { readRawFiles: mod.readRawFiles, loadCatalogSlugs: mod.loadCatalogSlugs, truncateRawContent: mod.truncateRawContent }
}

const __dirname = dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO_ROOT = join(__dirname, '..', '..', '..', '..')

function defaultPaths() {
  const knowledgeDir = join(DEFAULT_REPO_ROOT, 'knowledge')
  return {
    outputDir: join(DEFAULT_REPO_ROOT, 'output'),
    knowledgeDir,
    rawDir: join(knowledgeDir, 'raw'),
  }
}

export async function injectKnowledge(source, runKey, _runDir, opts = {}) {
  const paths = defaultPaths()
  const outputDir = opts.outputDir ?? paths.outputDir
  const knowledgeDir = opts.knowledgeDir ?? paths.knowledgeDir
  const rawDir = opts.rawDir ?? paths.rawDir

  try {
    const collectFn = opts.collectFn ?? (await loadDefaultCollect())
    const collectResult = await collectFn(outputDir, source, runKey, rawDir)
    if (collectResult.collected.length === 0) {
      return { compiled: false, reason: 'no-files-collected', warnings: collectResult.warnings ?? [] }
    }

    // Resume path: the orchestrator already produced an llm output file.
    if (opts.llmOutputFile) {
      const compileFromLlmOutput = await loadCompileFromLlmOutput()
      const llmOutput = readFileSync(opts.llmOutputFile, 'utf8')
      const compileResult = await compileFromLlmOutput({ source, runKey, llmOutput, knowledgeDir })
      if (compileResult.error) {
        return {
          compiled: false,
          error: compileResult.error,
          retryCommand: compileResult.retryCommand,
          warnings: [...(collectResult.warnings ?? []), ...(compileResult.warnings ?? [])],
        }
      }
      return { compiled: true, articlePath: compileResult.articlePath, warnings: [...(collectResult.warnings ?? []), ...(compileResult.warnings ?? [])] }
    }

    // Orchestrator emit path: produce a manifest and pause.
    if ((opts.bridge ?? process.env.SPAWN_BRIDGE) === 'orchestrator') {
      const { readRawFiles, loadCatalogSlugs, truncateRawContent } = await loadRawHelpers()
      const rawRunDir = join(rawDir, source, runKey)
      const rawContent = truncateRawContent(readRawFiles(rawRunDir))
      const catalogSlugs = loadCatalogSlugs(knowledgeDir)
      const nowIso = new Date().toISOString()
      const prompt = buildCompilePrompt(source, runKey, rawContent, catalogSlugs, nowIso)
      const llmOutputFile = join(rawRunDir, 'llm_compile_output.md')
      const manifestPath = join(rawRunDir, 'spawn_manifest_compile.json')
      const manifest = buildCompileManifest({ source, runKey, prompt, outputFile: llmOutputFile })
      mkdirSync(dirname(manifestPath), { recursive: true })
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
      return { compiled: false, pending: true, manifestPath, llmOutputFile }
    }

    // Legacy in-process path (CLI sessions with SPAWN_BRIDGE=claude/codex/etc).
    const compileOpts = opts.callBridge ? { callBridge: opts.callBridge } : {}
    const compileFn = opts.compileFn ?? (await loadDefaultCompile())
    const compileResult = await compileFn(source, runKey, rawDir, knowledgeDir, compileOpts)
    if (compileResult.error) {
      return {
        compiled: false,
        error: compileResult.error,
        retryCommand: compileResult.retryCommand,
        warnings: [...(collectResult.warnings ?? []), ...(compileResult.warnings ?? [])],
      }
    }
    return { compiled: true, articlePath: compileResult.articlePath, warnings: [...(collectResult.warnings ?? []), ...(compileResult.warnings ?? [])] }
  } catch (err) {
    return { compiled: false, error: String(err?.message ?? err) }
  }
}

// existsSync is intentionally exported nowhere; the import above keeps the symbol used
// elsewhere reachable when bundlers tree-shake.
export const _existsSync = existsSync
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/strategy-knowledge/`
Expected: PASS, including the new orchestrator-emit test.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/knowledgeInjector.mjs skills/strategy-knowledge/scripts/test/knowledgeInjector.test.mjs
git commit -m "feat(strategy-knowledge): inject — emit manifest under SPAWN_BRIDGE=orchestrator"
```

---

### Task 7: Refactor `runStage.mjs::runKnowledgeInjection` to the manifest pattern

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs`

- [ ] **Step 1: Write failing test**

Add to `skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs` inside the existing describe:

```javascript
it('emits SPAWN_MANIFEST under SPAWN_BRIDGE=orchestrator when raw output exists', () => {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-ki-orch-'))
  const repoOutput = mkdtempSync(join(tmpdir(), 'output-ki-orch-'))
  const knowledgeDir = mkdtempSync(join(tmpdir(), 'kb-ki-orch-'))
  try {
    createRunDirForInjection(runDir)
    // Raw input that injectKnowledge will collect
    mkdirSync(join(repoOutput, 'qa-browser-test', 'TEST-KI-1'), { recursive: true })
    writeFileSync(join(repoOutput, 'qa-browser-test', 'TEST-KI-1', 'lessons_learned.md'), '# lesson\nx')
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ entries: [] }))

    const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_injection', runDir], {
      env: {
        ...process.env,
        SPAWN_BRIDGE: 'orchestrator',
        KNOWLEDGE_DIR: knowledgeDir,
        QA_BROWSER_TEST_OUTPUT_DIR: repoOutput,
      },
      timeout: 15000,
    })
    expect(result.status).toBe(0)
    const stdout = result.stdout?.toString() || ''
    expect(stdout).toMatch(/^SPAWN_MANIFEST: /m)
    const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(savedTask.stages.knowledge_injection.status).toBe('in_progress')
  } finally {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(repoOutput, { recursive: true, force: true })
    rmSync(knowledgeDir, { recursive: true, force: true })
  }
})

it('on --resume with llm_compile_output.md present, calls compileFromLlmOutput and marks completed', () => {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-ki-resume-'))
  const repoOutput = mkdtempSync(join(tmpdir(), 'output-ki-resume-'))
  const knowledgeDir = mkdtempSync(join(tmpdir(), 'kb-ki-resume-'))
  try {
    createRunDirForInjection(runDir)
    // Pre-stage the raw + manifest + llm output (simulating "subagent completed")
    const rawDir = join(knowledgeDir, 'raw', 'qa-browser-test', 'TEST-KI-1')
    mkdirSync(rawDir, { recursive: true })
    writeFileSync(join(rawDir, 'lessons_learned.md'), '# lesson')
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ entries: [] }))
    mkdirSync(join(repoOutput, 'qa-browser-test', 'TEST-KI-1'), { recursive: true })
    writeFileSync(join(repoOutput, 'qa-browser-test', 'TEST-KI-1', 'lessons_learned.md'), '# lesson')
    writeFileSync(
      join(rawDir, 'llm_compile_output.md'),
      `---\ntitle: Test Article\ntype: operational\ntags: [login]\nsource: qa-browser-test/TEST-KI-1\nsource_files: []\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\n# Test Article\n\nbody`
    )
    // Mark stage in_progress so the resume path triggers
    const t = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    t.stages.knowledge_injection.status = 'in_progress'
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))

    const result = spawnSync(NODE, [RUNSTAGE_PATH, 'knowledge_injection', runDir], {
      env: {
        ...process.env,
        SPAWN_BRIDGE: 'orchestrator',
        KNOWLEDGE_DIR: knowledgeDir,
        QA_BROWSER_TEST_OUTPUT_DIR: repoOutput,
      },
      timeout: 15000,
    })
    expect(result.status).toBe(0)
    const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(savedTask.stages.knowledge_injection.status).toBe('completed')
    expect(existsSync(join(knowledgeDir, 'operational', 'test-article-TEST-KI-1.md'))).toBe(true)
  } finally {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(repoOutput, { recursive: true, force: true })
    rmSync(knowledgeDir, { recursive: true, force: true })
  }
})
```

- [ ] **Step 2: Run tests, see them fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs`
Expected: FAIL on the two new tests.

- [ ] **Step 3: Replace `runKnowledgeInjection` in runStage.mjs (lines 906-948)**

Replace the entire `async function runKnowledgeInjection(state, opts) { ... }` block with:

```javascript
async function runKnowledgeInjection(state, opts) {
  const { task, run } = state
  const stage = task.stages.knowledge_injection
  if (stage?.status === 'completed') return state

  const repoRoot = resolve(MODULE_DIR, '../../../..')
  const outputDir = process.env.QA_BROWSER_TEST_OUTPUT_DIR
    ? resolve(process.env.QA_BROWSER_TEST_OUTPUT_DIR)
    : join(repoRoot, 'output')
  const knowledgeDir = process.env.KNOWLEDGE_DIR
    ? resolve(process.env.KNOWLEDGE_DIR)
    : join(repoRoot, 'knowledge')
  const runKey = task.run_id || basename(opts.runDir)
  const llmOutputFile = join(knowledgeDir, 'raw', 'qa-browser-test', runKey, 'llm_compile_output.md')

  // Resume: if stage in_progress AND llm_compile_output.md exists, finalize.
  if (stage?.status === 'in_progress' && existsSync(llmOutputFile)) {
    try {
      const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
      const result = await injectKnowledge('qa-browser-test', runKey, undefined, {
        outputDir, knowledgeDir, llmOutputFile,
      })
      if (result.compiled) {
        console.log(`[wiki:inject] Article written: ${result.articlePath}`)
        // Trigger reindex synchronously (best-effort, non-fatal).
        const { spawnSync } = await import('node:child_process')
        spawnSync('bash', ['skills/strategy-knowledge/scripts/run.sh', 'reindex'], {
          cwd: repoRoot,
          encoding: 'utf8',
          timeout: 30000,
          env: { ...process.env, KNOWLEDGE_DIR: knowledgeDir },
        })
        const { task: completedTask, run: completedRun } = finishStage(task, run, 'knowledge_injection')
        return { ...state, task: completedTask, run: completedRun }
      }
      const reason = result.error || result.reason || 'unknown'
      console.log(`[wiki:inject] Skipped: ${reason}`)
      const { task: skippedTask, run: skippedRun } = finishStage(task, run, 'knowledge_injection', {
        status: 'skipped', skipped_reason: reason,
      })
      return { ...state, task: skippedTask, run: skippedRun }
    } catch (err) {
      console.log(`[wiki:inject] Resume failed: ${err.message}`)
      const { task: skippedTask, run: skippedRun } = finishStage(task, run, 'knowledge_injection', {
        status: 'skipped', skipped_reason: err.message,
      })
      return { ...state, task: skippedTask, run: skippedRun }
    }
  }

  // Emit: build manifest and pause.
  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'knowledge_injection')
  try {
    const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
    const result = await injectKnowledge('qa-browser-test', runKey, undefined, {
      outputDir, knowledgeDir, bridge: 'orchestrator',
    })
    if (result.pending && result.manifestPath) {
      const runWithHistory = appendSpawnHistory(updatedRun, {
        stage: 'knowledge_injection',
        subagent: 'qa-wiki-compiler',
        manifest: result.manifestPath,
        status: 'pending',
        attempt: (run.spawn_history || []).filter(s => s.stage === 'knowledge_injection').length + 1,
      })
      await saveState({ ...state, task: updatedTask, run: runWithHistory })
      throw spawnSignal(result.manifestPath)
    }
    if (result.compiled) {
      console.log(`[wiki:inject] Compiled inline: ${result.articlePath}`)
      const { task: completedTask, run: completedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection')
      return { ...state, task: completedTask, run: completedRun }
    }
    const reason = result.reason || result.error || 'no-files-collected'
    console.log(`[wiki:inject] Skipped (${reason})`)
    const { task: skippedTask, run: skippedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection', {
      status: 'skipped', skipped_reason: reason,
    })
    return { ...state, task: skippedTask, run: skippedRun }
  } catch (err) {
    if (err?.type === 'SpawnSignal') throw err
    console.log(`[wiki:inject] Failed: ${err.message}`)
    const { task: skippedTask, run: skippedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection', {
      status: 'skipped', skipped_reason: err.message,
    })
    return { ...state, task: skippedTask, run: skippedRun }
  }
}
```

- [ ] **Step 4: Run the qa-browser-test suite**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs`
Expected: PASS (all existing + 2 new tests).

Run: `npx vitest run skills/qa-browser-test/`
Expected: PASS, no regressions.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs
git commit -m "feat(qa-browser-test): Stage 9 emits spawn manifest, resumes via llm_compile_output.md"
```

---

### Task 8: Add per-step checkbox tick + status-summary writers

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs`
- Modify: `skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs`

- [ ] **Step 1: Write failing tests**

Append to `skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs`:

```javascript
import {
  updateScenarioStepBoxes,
  updateStatusSummary,
} from '../lib/progressMdWriter.mjs'

describe('updateScenarioStepBoxes', () => {
  const md = `### scenario-04 — Title (P1)
**Status:** ⏳ Pending

**Steps:**
1. [ ] step one
2. [ ] step two
3. [ ] step three
4. [ ] step four

**Expected:** ok
`
  it('marks all steps [x] when scenario passes', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-04', { status: 'pass', stepsTotal: 4, stepsPass: 4 })
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('4. [x] step four')
  })
  it('marks first stepsPass [x], the next step [!] for fail, leaves rest blank', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-04', { status: 'fail', stepsTotal: 4, stepsPass: 2 })
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('2. [x] step two')
    expect(out).toContain('3. [!] step three')
    expect(out).toContain('4. [ ] step four')
  })
  it('marks first stepsPass [x], the next step [~] for blocked', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-04', { status: 'blocked', stepsTotal: 4, stepsPass: 1 })
    expect(out).toContain('1. [x] step one')
    expect(out).toContain('2. [~] step two')
    expect(out).toContain('3. [ ] step three')
  })
  it('returns the input unchanged when scenario anchor is missing', () => {
    const out = updateScenarioStepBoxes(md, 'scenario-99', { status: 'pass', stepsTotal: 4, stepsPass: 4 })
    expect(out).toBe(md)
  })
  it('only ticks boxes inside the scenario block (does not bleed into next scenario)', () => {
    const two = md + `\n### scenario-05 — Other (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] keep me unchecked\n`
    const out = updateScenarioStepBoxes(two, 'scenario-04', { status: 'pass', stepsTotal: 4, stepsPass: 4 })
    expect(out).toContain('1. [ ] keep me unchecked')
  })
})

describe('updateStatusSummary', () => {
  const md = `# Test Progress — BCIN-2681

## Status Summary
- Total: 31
- Completed: 0
- Failed: 0
- Pending: 31

## Environment Pool
`
  it('rewrites Completed/Failed/Pending counts including blocked rolled into completed', () => {
    const out = updateStatusSummary(md, { total: 31, completed: 23, failed: 3, blocked: 5, pending: 0 })
    expect(out).toContain('- Total: 31')
    expect(out).toContain('- Completed: 23')
    expect(out).toContain('- Failed: 3')
    expect(out).toContain('- Blocked: 5')
    expect(out).toContain('- Pending: 0')
  })
  it('inserts Blocked line when missing in legacy progress files', () => {
    const out = updateStatusSummary(md, { total: 31, completed: 23, failed: 3, blocked: 5, pending: 0 })
    expect(out.match(/^- Blocked: /m)).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run tests, see them fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs`
Expected: FAIL on the new tests.

- [ ] **Step 3: Add the new functions to `progressMdWriter.mjs`**

Append to `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs` (before the I/O wrappers section):

```javascript
const STEP_BOX_PATTERN = /^(\s*\d+\.\s)\[\s\](\s.*)$/

const STEP_GLYPH = {
  pass: '[x]',
  fail: '[!]',
  blocked: '[~]',
}

/**
 * Pure: tick step-level checkboxes for one scenario block.
 *
 * Scope: changes apply only between the scenario's anchor and the next anchor
 *   `\n### scenario-` (or end of file). Other scenarios are not touched.
 *
 * Rules (driven by scenario_result_<id>.json fields):
 *   status='pass'    → first stepsPass boxes become [x] (= stepsTotal in practice)
 *   status='fail'    → first stepsPass boxes [x], next step [!], rest left [ ]
 *   status='blocked' → first stepsPass boxes [x], next step [~], rest left [ ]
 *
 * @param {string} md
 * @param {string} scenarioId           e.g. 'scenario-04'
 * @param {{ status: 'pass'|'fail'|'blocked', stepsTotal: number, stepsPass: number }} opts
 * @returns {string}
 */
export function updateScenarioStepBoxes(md, scenarioId, opts) {
  const num = scenarioId.replace('scenario-', '').padStart(2, '0')
  const anchorRegex = new RegExp(`^### scenario-${num}\\b`, 'm')
  const anchorMatch = md.match(anchorRegex)
  if (!anchorMatch) return md
  const startIdx = anchorMatch.index
  const nextAnchor = md.slice(startIdx + anchorMatch[0].length).search(/\n### scenario-/)
  const endIdx = nextAnchor === -1 ? md.length : startIdx + anchorMatch[0].length + nextAnchor
  const before = md.slice(0, startIdx)
  const block = md.slice(startIdx, endIdx)
  const after = md.slice(endIdx)

  const passGlyph = STEP_GLYPH.pass
  const markerGlyph = opts.status === 'fail' ? STEP_GLYPH.fail
                    : opts.status === 'blocked' ? STEP_GLYPH.blocked
                    : null

  const lines = block.split('\n')
  let stepIdx = 0
  const out = []
  for (const line of lines) {
    const m = line.match(STEP_BOX_PATTERN)
    if (!m) { out.push(line); continue }
    stepIdx += 1
    if (stepIdx <= opts.stepsPass) {
      out.push(`${m[1]}${passGlyph}${m[2]}`)
    } else if (markerGlyph && stepIdx === opts.stepsPass + 1) {
      out.push(`${m[1]}${markerGlyph}${m[2]}`)
    } else {
      out.push(line)
    }
  }
  return before + out.join('\n') + after
}

/**
 * Pure: rewrite the `## Status Summary` block.
 * - Replaces existing `- Total:`, `- Completed:`, `- Failed:`, `- Pending:` lines.
 * - Inserts `- Blocked: N` after `- Failed:` when absent (legacy files).
 * Leaves any other content under the heading untouched.
 */
export function updateStatusSummary(md, counts) {
  const headingIdx = md.indexOf('## Status Summary')
  if (headingIdx === -1) return md
  const nextHeading = md.slice(headingIdx + 1).search(/^## /m)
  const blockEnd = nextHeading === -1 ? md.length : headingIdx + 1 + nextHeading
  const before = md.slice(0, headingIdx)
  let block = md.slice(headingIdx, blockEnd)
  const after = md.slice(blockEnd)

  block = block
    .replace(/^- Total: .*$/m, `- Total: ${counts.total}`)
    .replace(/^- Completed: .*$/m, `- Completed: ${counts.completed}`)
    .replace(/^- Failed: .*$/m, `- Failed: ${counts.failed}`)
    .replace(/^- Pending: .*$/m, `- Pending: ${counts.pending}`)

  if (!/^- Blocked: /m.test(block)) {
    block = block.replace(/^(- Failed: .*$)/m, `$1\n- Blocked: ${counts.blocked}`)
  } else {
    block = block.replace(/^- Blocked: .*$/m, `- Blocked: ${counts.blocked}`)
  }
  return before + block + after
}
```

Append the matching I/O wrappers after the existing ones at the bottom of the file:

```javascript
export async function updateScenarioStepBoxesInFile(mdPath, scenarioId, opts) {
  const { readFile, writeFile } = await import('node:fs/promises')
  const md = await readFile(mdPath, 'utf8')
  await writeFile(mdPath, updateScenarioStepBoxes(md, scenarioId, opts), 'utf8')
}

export async function updateStatusSummaryInFile(mdPath, counts) {
  const { readFile, writeFile } = await import('node:fs/promises')
  const md = await readFile(mdPath, 'utf8')
  await writeFile(mdPath, updateStatusSummary(md, counts), 'utf8')
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs`
Expected: PASS, all old + new tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/progressMdWriter.mjs skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs
git commit -m "feat(qa-browser-test): tick per-step checkboxes + maintain Status Summary"
```

---

### Task 9: Wire the step-tick + status-summary writers into `runExecution`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs` (or add a new integration test)

- [ ] **Step 1: Write failing test**

Create `skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

describe('runExecution — step tick + status summary', () => {
  it('after consuming a scenario_result with status=pass, marks all that scenario\'s [ ] as [x] and updates Status Summary', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runexec-tick-'))
    try {
      // Build minimal task + run already past dep-classification + test-plan
      const t = defaultTask('TICK-1', '/plan.md', { library: { urls: { default: 'http://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
      t.scenarios = [{ id: 'scenario-01', title: 'T', priority: 'P1', status: 'pending', steps_total: 3, steps_pass: 0 }]
      t.stages.init.status = 'completed'
      t.stages.knowledge_retrieval.status = 'completed'
      t.stages.dependency_classification.status = 'completed'
      t.stages.test_plan.status = 'completed'
      t.stages.review.status = 'completed'
      t.stages.user_plan_approval.status = 'completed'
      t.stages.object_creation.status = 'skipped'
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TICK-1')))
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
        `## Category\n### scenario-01 — T (P1)\n- Step: do x\n`)
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: t.envs, project: 'TICK-1', headless: true }))
      writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress — TICK-1\n\n## Status Summary\n- Total: 1\n- Completed: 0\n- Failed: 0\n- Pending: 1\n\n## Scenarios\n\n### scenario-01 — T (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] do x\n2. [ ] do y\n3. [ ] do z\n\n**Expected:** ok\n`)
      writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3, lessons: [], observations: [] }))
      writeFileSync(join(runDir, 'scenario_meta_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', wiki_articles: 0, lessons_in: 0, lessons_out: 0, agent_name: 'qa-scenario-executor', agent_runtime: 'claude', fallback_used: false }))

      const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
        env: { ...process.env, RUN_ID: 'TICK-1', QA_BROWSER_HEADLESS: 'true' },
        encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      expect(md).toMatch(/1\. \[x\] do x/)
      expect(md).toMatch(/2\. \[x\] do y/)
      expect(md).toMatch(/3\. \[x\] do z/)
      expect(md).toMatch(/^- Completed: 1$/m)
      expect(md).toMatch(/^- Pending: 0$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run, see fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs`
Expected: FAIL — checkboxes still `[ ]`, Status Summary unchanged.

- [ ] **Step 3: Wire the writers into runExecution**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`, find the loop in `runExecution` that consumes scenario_result files (around line 666-730). Inside the loop, after the existing `await updateProgressFile(progressPath, { ... })` call, append:

```javascript
    // Step-level checkboxes: tick from scenario_result.{steps_total, steps_pass}.
    if (await fileExists(progressPath)) {
      const { updateScenarioStepBoxesInFile, updateStatusSummaryInFile } = await import('./progressMdWriter.mjs')
      await updateScenarioStepBoxesInFile(progressPath, scenario.id, {
        status: result.status || 'pass',
        stepsTotal: result.steps_total ?? scenario.steps_total ?? 0,
        stepsPass: result.steps_pass ?? 0,
      })

      // Recompute Status Summary from the live scenarios array (post-update).
      const counts = updatedTask.scenarios.reduce((acc, s) => {
        const k = ['pass', 'fail', 'blocked'].includes(s.status) ? s.status
                : s.status === 'pending' ? 'pending'
                : 'pending'
        acc[k] = (acc[k] || 0) + 1
        return acc
      }, { pass: 0, fail: 0, blocked: 0, pending: 0 })
      await updateStatusSummaryInFile(progressPath, {
        total: updatedTask.scenarios.length,
        completed: counts.pass,
        failed: counts.fail,
        blocked: counts.blocked,
        pending: counts.pending,
      })
    }
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs`
Expected: PASS.

Run: `npx vitest run skills/qa-browser-test/`
Expected: PASS, no regressions.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runExecutionStepTick.test.mjs
git commit -m "feat(qa-browser-test): runExecution updates step checkboxes + Status Summary"
```

---

### Task 10: Build the `progressReconciler` for after-the-fact replays (BCIN-2681)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`
- Create: `skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`

- [ ] **Step 1: Write failing test**

Create `skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileProgress } from '../lib/progressReconciler.mjs'

describe('reconcileProgress', () => {
  it('scans scenario_result_*.json and updates checkboxes + Status Summary in test_progress.md', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-'))
    try {
      writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-02.json'),
        JSON.stringify({ scenario_id: 'scenario-02', status: 'fail', steps_total: 3, steps_pass: 1 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-03.json'),
        JSON.stringify({ scenario_id: 'scenario-03', status: 'blocked', steps_total: 3, steps_pass: 0 }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress — R1\n\n## Status Summary\n- Total: 3\n- Completed: 0\n- Failed: 0\n- Pending: 3\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] a\n2. [ ] b\n\n### scenario-02 — B (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] x\n2. [ ] y\n3. [ ] z\n\n### scenario-03 — C (P2)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] p\n2. [ ] q\n3. [ ] r\n`)

      const summary = await reconcileProgress(runDir)
      expect(summary.scenariosUpdated).toBe(3)
      const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      expect(md).toMatch(/scenario-01[\s\S]*?1\. \[x\] a[\s\S]*?2\. \[x\] b/)
      expect(md).toMatch(/scenario-02[\s\S]*?1\. \[x\] x[\s\S]*?2\. \[!\] y[\s\S]*?3\. \[ \] z/)
      expect(md).toMatch(/scenario-03[\s\S]*?1\. \[~\] p[\s\S]*?2\. \[ \] q[\s\S]*?3\. \[ \] r/)
      expect(md).toMatch(/^- Completed: 1$/m)
      expect(md).toMatch(/^- Failed: 1$/m)
      expect(md).toMatch(/^- Blocked: 1$/m)
      expect(md).toMatch(/^- Pending: 0$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run, see fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`
Expected: FAIL — `reconcileProgress` does not exist.

- [ ] **Step 3: Implement the reconciler**

Create `skills/qa-browser-test/scripts/lib/progressReconciler.mjs`:

```javascript
// I/O: replay step-tick + status-summary updates against an existing test_progress.md
// using the on-disk scenario_result_<id>.json artifacts. Used by --reconcile-progress
// to bring already-completed runs (e.g. BCIN-2681) up to date with the new schema.

import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { updateScenarioStepBoxes, updateStatusSummary } from './progressMdWriter.mjs'

export async function reconcileProgress(runDir) {
  const progressPath = join(runDir, 'test_progress.md')
  let md
  try { md = await readFile(progressPath, 'utf8') } catch { return { scenariosUpdated: 0, reason: 'no-progress-md' } }

  const entries = await readdir(runDir)
  const resultFiles = entries.filter(f => /^scenario_result_scenario-\d+\.json$/.test(f)).sort()

  const counts = { pass: 0, fail: 0, blocked: 0, pending: 0 }
  let scenariosUpdated = 0

  for (const file of resultFiles) {
    const result = JSON.parse(await readFile(join(runDir, file), 'utf8'))
    if (!result.scenario_id) continue
    const status = ['pass', 'fail', 'blocked'].includes(result.status) ? result.status : 'pass'
    counts[status] = (counts[status] || 0) + 1
    md = updateScenarioStepBoxes(md, result.scenario_id, {
      status,
      stepsTotal: result.steps_total ?? 0,
      stepsPass: result.steps_pass ?? 0,
    })
    scenariosUpdated += 1
  }

  // Pending = total scenarios in the file minus those we just updated.
  const totalAnchors = (md.match(/^### scenario-\d+\b/gm) || []).length
  counts.pending = Math.max(0, totalAnchors - scenariosUpdated)

  md = updateStatusSummary(md, {
    total: totalAnchors,
    completed: counts.pass,
    failed: counts.fail,
    blocked: counts.blocked,
    pending: counts.pending,
  })

  await writeFile(progressPath, md, 'utf8')
  return { scenariosUpdated, counts }
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressReconciler.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/progressReconciler.mjs skills/qa-browser-test/scripts/test/progressReconciler.test.mjs
git commit -m "feat(qa-browser-test): add progressReconciler for after-the-fact step ticking"
```

---

### Task 11: Add `final_report` stage to `workflowState.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/workflowState.mjs`
- Modify: `skills/qa-browser-test/scripts/test/workflowState.test.mjs`

- [ ] **Step 1: Write failing test**

Append to `skills/qa-browser-test/scripts/test/workflowState.test.mjs`:

```javascript
import { STAGE_ORDER, defaultTask, defaultRun, isRunCompleted, finishStage } from '../lib/workflowState.mjs'

describe('workflowState — final_report stage', () => {
  it('STAGE_ORDER includes final_report after knowledge_injection', () => {
    expect(STAGE_ORDER).toContain('final_report')
    expect(STAGE_ORDER.indexOf('final_report')).toBe(STAGE_ORDER.indexOf('knowledge_injection') + 1)
  })
  it('defaultTask seeds final_report stage', () => {
    const t = defaultTask('R1', '/p', null, {})
    expect(t.stages.final_report).toEqual({ status: 'pending', started_at: null, completed_at: null })
  })
  it('defaultRun has final_report_completed_at = null', () => {
    expect(defaultRun('R1').final_report_completed_at).toBe(null)
  })
  it('isRunCompleted requires final_report (not knowledge_injection) to be done', () => {
    const t = defaultTask('R1', '/p', null, {})
    t.stages.knowledge_injection.status = 'completed'
    expect(isRunCompleted(t)).toBe(false)
    t.stages.final_report.status = 'completed'
    expect(isRunCompleted(t)).toBe(true)
  })
  it('finishStage on final_report sets task.status to completed', () => {
    const t = defaultTask('R1', '/p', null, {})
    const r = defaultRun('R1')
    const out = finishStage(t, r, 'final_report')
    expect(out.task.status).toBe('completed')
  })
})
```

- [ ] **Step 2: Run, see fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: FAIL — `final_report` not in STAGE_ORDER, etc.

- [ ] **Step 3: Update `workflowState.mjs`**

Apply these targeted edits to `skills/qa-browser-test/scripts/lib/workflowState.mjs`:

1. Add `'final_report'` to `STAGE_ORDER` after `'knowledge_injection'`:

```javascript
export const STAGE_ORDER = [
  'init',
  'knowledge_retrieval',
  'dependency_classification',
  'test_plan',
  'review',
  'user_plan_approval',
  'object_creation',
  'execution',
  'learning',
  'knowledge_injection',
  'final_report',
]
```

2. Add `final_report: defaultStage()` to the `stages` object inside `defaultTask`.

3. Add `final_report_completed_at: null` to `defaultRun`.

4. Update `updateStageStatus` so the implicit "final stage" is `final_report`:

```javascript
status:
  stage === 'final_report' && status === 'completed'
    ? 'completed'
    : task.status === 'completed'
      ? 'completed'
      : 'in_progress',
```

5. Update `isRunCompleted`:

```javascript
export function isRunCompleted(task) {
  const finStatus = task.stages?.final_report?.status
  return finStatus === 'completed' || finStatus === 'skipped'
}
```

6. Update `finishStage` so the final-stage promotion fires on `final_report`:

```javascript
const taskStatus = stageKey === 'final_report' ? 'completed'
                  : task.status === 'completed' ? 'completed'
                  : 'in_progress'
```

- [ ] **Step 4: Run, expect pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/workflowState.test.mjs`
Expected: PASS for the new tests; some prior tests may now fail because they assert "9 stages" or check `knowledge_injection` as terminal.

- [ ] **Step 5: Update tests that hard-code 9 stages**

Run: `npx vitest run skills/qa-browser-test/`
Note any failing test names. For each, change the count from 9 → 10 or update assertions that "knowledge_injection completion ends the run" to check `final_report` instead. Common files to touch:

- `skills/qa-browser-test/scripts/test/runStageKnowledgeInjection.test.mjs` — the test "task is marked completed after knowledge_injection finishes" should be renamed and check `final_report` instead.
- `skills/qa-browser-test/scripts/test/showStatus.test.mjs` if it lists stages.
- `skills/qa-browser-test/scripts/test/runStageRetry.test.mjs` if it asserts stage count.

Patch each by changing 9→10 in arrays / table sizes. After the changes, re-run.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/workflowState.mjs skills/qa-browser-test/scripts/test/
git commit -m "feat(qa-browser-test): add final_report stage to workflow schema"
```

---

### Task 12: Build the `finalReportBuilder` (prompt + manifest)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`
- Create: `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`

- [ ] **Step 1: Write failing test**

Create `skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { buildFinalReportPrompt, buildFinalReportManifest } from '../lib/finalReportBuilder.mjs'

const sampleResults = [
  { scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3, observations: ['o1'], lessons_out: [{ summary: 'lesson1' }] },
  { scenario_id: 'scenario-02', status: 'fail', steps_total: 4, steps_pass: 2, observations: ['fail-obs'], lessons_out: [] },
]

describe('buildFinalReportPrompt', () => {
  it('embeds run metadata, status counts, per-scenario breakdown, and the output_file path', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 2, pass: 1, fail: 1, blocked: 0 },
      scenarioResults: sampleResults,
      lessonsLearnedPath: '/abs/run/lessons_learned.md',
      outputFile: '/abs/run/final_report.md',
    })
    expect(prompt).toContain('BCIN-2681')
    expect(prompt).toContain('Total: 2')
    expect(prompt).toContain('Pass: 1')
    expect(prompt).toContain('Fail: 1')
    expect(prompt).toContain('scenario-01')
    expect(prompt).toContain('scenario-02')
    expect(prompt).toContain('/abs/run/final_report.md')
    expect(prompt).toContain('/abs/run/lessons_learned.md')
  })
})

describe('buildFinalReportManifest', () => {
  it('targets qa-run-summarizer agent with the prompt and output_file in args', () => {
    const m = buildFinalReportManifest('/abs/run', 'PROMPT')
    expect(m.requests[0].openclaw.agentName).toBe('qa-run-summarizer')
    expect(m.requests[0].openclaw.args.task).toBe('PROMPT')
    expect(m.requests[0].openclaw.args.output_file).toBe('/abs/run/final_report.md')
    expect(m.requests[0].openclaw.args.output_format).toBe('markdown')
  })
})
```

- [ ] **Step 2: Run, see fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Create the builder**

Create `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`:

```javascript
// Pure: prompt + spawn-manifest builders for the final_report stage.

import { join } from 'node:path'

export function buildFinalReportPrompt({
  runId, runDir, summary, scenarioResults, lessonsLearnedPath, outputFile,
}) {
  const counts = `Total: ${summary.total}\nPass: ${summary.pass}\nFail: ${summary.fail}\nBlocked: ${summary.blocked}`
  const perScenarioRows = scenarioResults
    .map(r => {
      const obsList = (r.observations || []).map(o => `    - ${o}`).join('\n')
      const lessons = (r.lessons_out || [])
        .map(l => typeof l === 'string' ? `    - ${l}` : `    - ${l.summary || ''}`)
        .join('\n')
      return [
        `### ${r.scenario_id} — ${r.status.toUpperCase()} (${r.steps_pass}/${r.steps_total} steps)`,
        r.knowledge_required ? `  - Knowledge required: ${r.knowledge_required}` : '',
        obsList ? `  - Observations:\n${obsList}` : '',
        lessons ? `  - Lessons:\n${lessons}` : '',
      ].filter(Boolean).join('\n')
    })
    .join('\n\n')

  return `You are a QA run summarizer. Build the final, customer-facing report for run ${runId}.

## Inputs (already on disk under ${runDir})

- \`task.json\` — workflow state including the per-scenario status array
- \`run.json\` — run metadata (start time, spawn history)
- \`lessons_learned.md\` — read this if you need richer narrative: ${lessonsLearnedPath}
- \`scenario_result_scenario-NN.json\` (one per scenario) — authoritative per-scenario data
- \`screenshots/<scenario-id>/\` — referenceable screenshots

## Required output (write to ${outputFile} via the Write tool)

A single markdown document with this structure:

\`\`\`
# QA Run Report — ${runId}

## Summary
- ${counts.split('\\n').join('\\n- ')}
- Duration: <minutes>
- Test environment: <library URL from environment.json>

## Pass / Fail / Blocked Matrix
| # | Scenario | Priority | Status | Steps | Notes |
|---|----------|----------|--------|-------|-------|
(one row per scenario)

## Failures
(one subsection per fail/blocked scenario; cite screenshot paths if present)

## Aggregated Product Findings
(group lessons_out across scenarios into 3-7 top-level findings; deduplicate)

## Lessons for Future Runs
(operational lessons that should land in the wiki — see also strategy-knowledge)

## Per-Scenario Detail
(condensed per-scenario block: title, status, knowledge_required, key observations)
\`\`\`

## Per-scenario raw input (use as ground truth)

${perScenarioRows}

## Rules

- Output ONLY the markdown file — no fences, no commentary.
- Group failures by root cause where they share one (e.g. "iframe locale isolation" was the cause of multiple fails).
- Cite screenshot paths as relative paths (\`screenshots/<scenario-id>/<file>.png\`).
- Keep section bodies concise (~3-6 lines each); the appendix is the per-scenario detail block.
- Do not hallucinate metadata — read the inputs.
`
}

export function buildFinalReportManifest(runDir, prompt) {
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-run-summarizer',
          args: {
            label: 'final-report',
            task: prompt,
            output_file: join(runDir, 'final_report.md'),
            output_format: 'markdown',
          },
        },
      },
    ],
  }
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs skills/qa-browser-test/scripts/test/finalReportBuilder.test.mjs
git commit -m "feat(qa-browser-test): add finalReportBuilder for Stage 10 prompt + manifest"
```

---

### Task 13: Add the `qa-run-summarizer` agent definition

**Files:**
- Create: `.claude/agents/qa-run-summarizer.agent.md`

- [ ] **Step 1: Write the agent file**

Create `.claude/agents/qa-run-summarizer.agent.md`:

```markdown
---
name: qa-run-summarizer
description: Synthesizes per-scenario QA results into a single markdown final report (sections — Summary, Pass/Fail Matrix, Failures, Aggregated Findings, Lessons, Per-Scenario Detail).
tools:
  - Read
  - Bash
  - Write
---

You are a QA run report writer.

## Your Inputs

You receive the prompt from the orchestrator. It includes the run ID, the absolute path to the run directory, an aggregated counts block, and a per-scenario summary (status, observations, lessons). Use the Read tool to fetch the on-disk files when you need more detail:

- `task.json` (per-scenario status array, run metadata)
- `run.json` (timestamps, spawn history)
- `lessons_learned.md` (full lessons text)
- `scenario_result_scenario-NN.json` (authoritative per-scenario data)
- `screenshots/<scenario-id>/` (use for citations only — do not read the bytes)
- `context/environment.json` (library URL for the Summary)

## Your Output

Write a single `.md` file to the absolute `output_file` path supplied in the manifest using the Write tool. Do NOT print the report inline.

## Mandatory Sections (in this order)

1. `# QA Run Report — <runId>`
2. `## Summary` — bullet list (Total, Pass, Fail, Blocked, Duration, Test environment URL)
3. `## Pass / Fail / Blocked Matrix` — one row per scenario `| # | Scenario | Priority | Status | Steps | Notes |`
4. `## Failures` — one `### scenario-NN — <title>` subsection per fail and blocked; root cause, repro link, screenshot path
5. `## Aggregated Product Findings` — 3-7 top-level findings synthesized from `lessons_out` across scenarios. Deduplicate.
6. `## Lessons for Future Runs` — operational lessons (selectors, login flow, gotchas) that belong in the strategy-knowledge wiki
7. `## Per-Scenario Detail` — condensed block per scenario (title, status, key observations, lesson summaries)

## Rules

- Output ONLY the markdown file body — no commentary, no code fences around the whole document.
- Group related failures (e.g. five blocked scenarios sharing one root cause) under one `### Root cause:` subsection inside `## Failures`.
- Reference screenshots with relative paths like `screenshots/scenario-04/05_rendered_banner_visible.png`.
- Aggregate, do not transcribe — the report should be readable in 5 minutes; the per-scenario detail is the appendix.
- If `scenario_result_*.json` is missing for a scenario listed in `task.json`, include the scenario in the matrix with status `MISSING_RESULT`.
```

- [ ] **Step 2: Verify well-formed**

Run: `head -10 .claude/agents/qa-run-summarizer.agent.md`
Expected: shows YAML frontmatter.

- [ ] **Step 3: Commit**

```bash
git add .claude/agents/qa-run-summarizer.agent.md
git commit -m "feat(agents): add qa-run-summarizer for final_report stage"
```

---

### Task 14: Add `runFinalReport` handler to `runStage.mjs`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`
- Create: `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`

- [ ] **Step 1: Write failing tests**

Create `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function setupReadyForFinalReport(runDir, runId = 'FR-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  t.scenarios = [
    { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
    { id: 'scenario-02', title: 'B', priority: 'P2', status: 'fail', steps_total: 3, steps_pass: 1 },
  ]
  for (const k of Object.keys(t.stages)) t.stages[k].status = 'completed'
  t.stages.final_report.status = 'pending'
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun(runId)))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'lessons_learned.md'), '# lessons')
  writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2 }))
  writeFileSync(join(runDir, 'scenario_result_scenario-02.json'),
    JSON.stringify({ scenario_id: 'scenario-02', status: 'fail', steps_total: 3, steps_pass: 1 }))
}

describe('runStage — final_report', () => {
  it('emits SPAWN_MANIFEST when stage pending', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-emit-'))
    try {
      setupReadyForFinalReport(runDir)
      const r = spawnSync(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      expect(existsSync(join(runDir, 'spawn_manifest_final_report.json'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('on resume, marks completed when final_report.md exists', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-resume-'))
    try {
      setupReadyForFinalReport(runDir)
      // Pre-mark in_progress + drop the final_report.md (simulating subagent completion)
      const t = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      t.stages.final_report.status = 'in_progress'
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'final_report.md'), '# QA Run Report — FR-1\n\n## Summary\n- Total: 2')

      const r = spawnSync(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(saved.stages.final_report.status).toBe('completed')
      expect(saved.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run, see fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`
Expected: FAIL — no `final_report` handler.

- [ ] **Step 3: Add the handler in `runStage.mjs`**

Add this function before the `STAGE_HANDLERS` block (~line 950):

```javascript
async function runFinalReport(state, opts) {
  const { task, run } = state
  const stage = task.stages.final_report
  if (stage?.status === 'completed') return state

  const reportPath = join(opts.runDir, 'final_report.md')

  // Resume: subagent already wrote final_report.md
  if (stage?.status === 'in_progress' && existsSync(reportPath)) {
    const { task: completedTask, run: completedRun } = finishStage(task, run, 'final_report')
    return { ...state, task: completedTask, run: completedRun }
  }

  // Retry guard
  if (stage?.status === 'in_progress') {
    const attempts = (run.spawn_history || []).filter(s => s.stage === 'final_report').length
    if (attempts >= MAX_SPAWN_ATTEMPTS) {
      throw new Error(`final_report stage failed after ${attempts} spawn attempts. Missing: final_report.md`)
    }
  }

  // Build prompt + manifest
  const { buildFinalReportPrompt, buildFinalReportManifest } = await import('./finalReportBuilder.mjs')
  const scenarioResults = []
  const { readdir } = await import('node:fs/promises')
  const entries = await readdir(opts.runDir).catch(() => [])
  for (const f of entries.sort()) {
    if (!/^scenario_result_scenario-\d+\.json$/.test(f)) continue
    const r = await readJson(join(opts.runDir, f), null)
    if (r) scenarioResults.push(r)
  }
  const counts = scenarioResults.reduce((acc, r) => {
    const k = ['pass', 'fail', 'blocked'].includes(r.status) ? r.status : 'pass'
    acc[k] = (acc[k] || 0) + 1
    return acc
  }, { pass: 0, fail: 0, blocked: 0 })

  const prompt = buildFinalReportPrompt({
    runId: task.run_id,
    runDir: opts.runDir,
    summary: { total: scenarioResults.length, ...counts },
    scenarioResults,
    lessonsLearnedPath: join(opts.runDir, 'lessons_learned.md'),
    outputFile: reportPath,
  })
  const manifest = buildFinalReportManifest(opts.runDir, prompt)
  const manifestPath = join(opts.runDir, 'spawn_manifest_final_report.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'final_report')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'final_report',
    subagent: 'qa-run-summarizer',
    manifest: manifestPath,
    status: 'pending',
    attempt: (run.spawn_history || []).filter(s => s.stage === 'final_report').length + 1,
  })
  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw spawnSignal(manifestPath)
}
```

Add to the `STAGE_HANDLERS` map:

```javascript
const STAGE_HANDLERS = {
  init: runInit,
  knowledge_retrieval: runKnowledgeRetrieval,
  dependency_classification: runDependencyClassification,
  test_plan: runTestPlan,
  review: runReview,
  user_plan_approval: runUserPlanApproval,
  object_creation: runObjectCreation,
  execution: runExecution,
  learning: runLearning,
  knowledge_injection: runKnowledgeInjection,
  final_report: runFinalReport,
}
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`
Expected: PASS.

Run: `npx vitest run skills/qa-browser-test/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs
git commit -m "feat(qa-browser-test): Stage 10 final_report — emits manifest, resumes on report file"
```

---

### Task 15: Wire `--reconcile-progress` into `run.sh` + fix the empty-array bash 3.x crash

**Files:**
- Modify: `skills/qa-browser-test/scripts/run.sh`
- Create/modify: `tests/run-sh-reconcile.sh` if a tests/ harness already exists; otherwise add a vitest subprocess test alongside.

- [ ] **Step 1: Find the run.sh CLI parser block**

Run: `Grep --query "RECONCILE\\|--reconcile\\|case .* in" path/to/run.sh -n`
Expected: locate the existing flag-parsing case block.

- [ ] **Step 2: Modify the parser to accept `--reconcile-progress`**

In `skills/qa-browser-test/scripts/run.sh`, inside the flag-parsing while/case loop, add:

```bash
    --reconcile-progress)
      RECONCILE_PROGRESS=1
      shift
      ;;
```

And before the resume loop entry, add:

```bash
if [[ -n "${RECONCILE_PROGRESS:-}" ]]; then
  log_info "Reconcile progress: scanning existing scenario_result_*.json"
  node "${SCRIPT_DIR}/lib/reconcileCli.mjs" "${RUN_DIR}" || log_warn "Reconcile failed (non-fatal)"
fi
```

- [ ] **Step 3: Fix the empty-array bash 3.x bug at line 234**

Find this line:

```bash
if ! node "${SCRIPT_DIR}/lib/envParserCli.mjs" "${ENV_ARGS[@]}" --write-exports "${ENV_EXPORTS_FILE}"; then
```

Replace with:

```bash
if ! node "${SCRIPT_DIR}/lib/envParserCli.mjs" "${ENV_ARGS[@]+"${ENV_ARGS[@]}"}" --write-exports "${ENV_EXPORTS_FILE}"; then
```

(This guards `set -u` against an unset/empty array on bash 3.x — surfaced when `--resume` is invoked without env flags.)

- [ ] **Step 4: Create the reconcile CLI shim**

Create `skills/qa-browser-test/scripts/lib/reconcileCli.mjs`:

```javascript
#!/usr/bin/env node
import { reconcileProgress } from './progressReconciler.mjs'

const runDir = process.argv[2]
if (!runDir) {
  console.error('Usage: reconcileCli.mjs <runDir>')
  process.exit(1)
}
const result = await reconcileProgress(runDir)
console.log(`[reconcile] scenarios updated: ${result.scenariosUpdated}`)
if (result.counts) {
  console.log(`[reconcile] counts: pass=${result.counts.pass} fail=${result.counts.fail} blocked=${result.counts.blocked} pending=${result.counts.pending}`)
}
```

- [ ] **Step 5: Smoke-test run.sh syntax**

Run: `bash -n skills/qa-browser-test/scripts/run.sh`
Expected: no syntax errors (no output, exit 0).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/run.sh skills/qa-browser-test/scripts/lib/reconcileCli.mjs
git commit -m "feat(qa-browser-test): --reconcile-progress flag + bash 3.x empty-array fix"
```

---

### Task 16: Allow Stage 9 to retry from `skipped` when `--reconcile-progress` (or new resume) is given

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs`

- [ ] **Step 1: Decide the contract**

When `RECONCILE_PROGRESS=1` is set in the environment OR `--retry-skipped` flag is passed, treat any stage marked `skipped` as if it were `pending` (re-runs). This is what lets BCIN-2681 — whose Stage 9 is currently `skipped` — re-execute under the new orchestrator path without manual JSON surgery.

- [ ] **Step 2: Add a small helper near the top of runStage.mjs**

Insert below `parseArgs`:

```javascript
function shouldRetrySkipped() {
  return process.env.RECONCILE_PROGRESS === '1' || process.env.QA_BROWSER_RETRY_SKIPPED === '1'
}

// Mutates a state object's task.stages map in place to convert any 'skipped' status
// to 'pending'. Idempotent. Used by --reconcile-progress for after-the-fact replays.
function liftSkippedToPending(task) {
  const updated = { ...task.stages }
  let changed = false
  for (const [k, v] of Object.entries(updated)) {
    if (v?.status === 'skipped') {
      updated[k] = { ...v, status: 'pending', skipped_reason: undefined }
      changed = true
    }
  }
  return changed ? { ...task, stages: updated, status: 'in_progress' } : task
}
```

- [ ] **Step 3: Apply in `main()`**

After `loadState`, before the `isRunCompleted` check:

```javascript
if (shouldRetrySkipped()) {
  state = { ...state, task: liftSkippedToPending(state.task) }
}
```

- [ ] **Step 4: Add a test**

Create `skills/qa-browser-test/scripts/test/runStageRetrySkipped.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

describe('runStage — RECONCILE_PROGRESS lifts skipped → pending', () => {
  it('re-runs knowledge_injection when previously skipped', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'lift-skipped-'))
    try {
      const t = defaultTask('LIFT-1', '/p', null, {})
      for (const k of Object.keys(t.stages)) t.stages[k].status = 'completed'
      t.stages.knowledge_injection.status = 'skipped'
      t.stages.knowledge_injection.skipped_reason = 'old policy violation'
      t.stages.final_report.status = 'pending'
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('LIFT-1')))

      const r = spawnSync(process.execPath, [RUNSTAGE, 'knowledge_injection', runDir], {
        env: {
          ...process.env,
          RUN_ID: 'LIFT-1',
          RECONCILE_PROGRESS: '1',
          KNOWLEDGE_DIR: '/nonexistent/no/such',
        },
        encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      // After lift + run, knowledge_injection lands in 'skipped' again with new reason or 'completed'.
      const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(saved.stages.knowledge_injection.skipped_reason || '').not.toBe('old policy violation')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 5: Run, expect pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageRetrySkipped.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageRetrySkipped.test.mjs
git commit -m "feat(qa-browser-test): RECONCILE_PROGRESS lifts skipped stages to pending"
```

---

### Task 17: Update `SKILL.md` (qa-browser-test) — document Stage 10, checkbox legend, reconcile flag

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

- [ ] **Step 1: Update the description and pipeline table**

In the YAML frontmatter, change the description from "9-stage pipeline" to "10-stage pipeline".

In the pipeline table, after the row for stage 9 (Knowledge Injection), add:

```markdown
| 10 | Final Report | `qa-run-summarizer` subagent aggregates `scenario_result_*.json` + `lessons_learned.md` into `final_report.md` (Summary, Pass/Fail Matrix, Failures grouped by root cause, Aggregated Findings, Per-Scenario Detail). | `final_report.md`, `spawn_manifest_final_report.json` |
```

Also update the Stage 9 row to remove "callBridge" wording — it now reads:

```markdown
| 9 | Knowledge Injection | Collects raw outputs, then emits `spawn_manifest_compile.json`; the `qa-wiki-compiler` subagent writes the article. On `--resume` the stage validates the LLM output and writes a `status: draft` article to `knowledge/operational/`. Non-fatal — marks `completed` or `skipped` (prints advisory on failure). | wiki article in `knowledge/operational/` (status: draft) |
```

- [ ] **Step 2: Update "test_progress.md Format" with the checkbox legend**

After the existing format block, append:

```markdown
**Step checkbox legend (filled by Stage 7 + the `--reconcile-progress` flag):**

- `[ ]` — step not yet executed
- `[x]` — step passed
- `[!]` — step failed (only the failing step is marked; later steps stay `[ ]`)
- `[~]` — blocking step that prevented the scenario from continuing (later steps stay `[ ]`)

Per-step pass/fail derives from `scenario_result_<id>.json` `steps_total` + `steps_pass` fields. Detailed per-step JSON arrays are not yet emitted by the executor — when they are, the legend can grow finer-grained.
```

- [ ] **Step 3: Document `--reconcile-progress` in the Arguments table**

Add a row to the "Other flags" table:

```markdown
| `--reconcile-progress` | Replay step-tick + Status Summary writes against existing `scenario_result_*.json` files; also lifts any `skipped` stages back to `pending` so they can re-run on `--resume` (used to bring older runs onto the new schema). | No |
```

- [ ] **Step 4: Replace any `SPAWN_BRIDGE=claude` references**

Search and verify there are none in `skills/qa-browser-test/SKILL.md`. If any appear, update them to `SPAWN_BRIDGE=orchestrator`.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): document Stage 10, checkbox legend, --reconcile-progress"
```

---

### Task 18: Update `strategy-knowledge` SKILL.md — drop `SPAWN_BRIDGE=claude` examples

**Files:**
- Modify: `skills/strategy-knowledge/SKILL.md`

- [ ] **Step 1: Replace the compile examples**

In the file, find the Quick Start block:

```bash
# Compile raw output into a wiki article (requires SPAWN_BRIDGE)
bash skills/strategy-knowledge/scripts/run.sh compile --source qa-browser-test --run BCIN-1234
```

Leave that example unchanged but drop any `SPAWN_BRIDGE=claude` from later examples. In the Lifecycle section change the line:

```bash
SPAWN_BRIDGE=orchestrator bash skills/strategy-knowledge/scripts/run.sh compile --source qa-browser-test --run BCIN-1234
```

Add a one-paragraph note immediately above it:

```markdown
> **Compile mode under `SPAWN_BRIDGE=orchestrator`:** the command emits `SPAWN_MANIFEST: <path>` and exits 0. The orchestrator dispatches the `qa-wiki-compiler` subagent (definition at `.claude/agents/qa-wiki-compiler.agent.md`), which writes the article body to `knowledge/raw/<source>/<run>/llm_compile_output.md`. Re-run the same command with `--llm-output knowledge/raw/<source>/<run>/llm_compile_output.md` and the script validates and writes the article to `knowledge/operational/`. CLI-only sessions can still pass `SPAWN_BRIDGE=claude` for inline LLM calls.
```

- [ ] **Step 2: Commit**

```bash
git add skills/strategy-knowledge/SKILL.md
git commit -m "docs(strategy-knowledge): document orchestrator-mode compile flow"
```

---

### Task 19: Update `showStatus.mjs` to show the final_report stage

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/showStatus.mjs`
- Modify: `skills/qa-browser-test/scripts/test/showStatus.test.mjs`

- [ ] **Step 1: Find any hard-coded stage list**

Run: `Grep --query "knowledge_injection" skills/qa-browser-test/scripts/lib/showStatus.mjs -n`

If a hard-coded list exists, append `'final_report'`. If the file iterates `STAGE_ORDER`, no change is needed.

- [ ] **Step 2: Update the test fixture**

In `skills/qa-browser-test/scripts/test/showStatus.test.mjs`, find any test that asserts the printed list includes 9 stage names. Add `final_report` to the expected list.

- [ ] **Step 3: Run tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/showStatus.test.mjs`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/showStatus.mjs skills/qa-browser-test/scripts/test/showStatus.test.mjs
git commit -m "chore(qa-browser-test): showStatus surfaces final_report stage"
```

---

### Task 20: Acceptance run against `output/qa-browser-test/BCIN-2681/`

**Files:**
- No code changes — this is a manual integration run.

- [ ] **Step 1: Confirm the existing artifacts are intact**

Run:

```bash
ls -1 output/qa-browser-test/BCIN-2681/scenario_result_scenario-*.json | wc -l
```

Expected: `31` (per HANDOFF.md the run produced all 31 scenario_results).

- [ ] **Step 2: Snapshot the current state**

Run:

```bash
cp -r output/qa-browser-test/BCIN-2681 output/qa-browser-test/BCIN-2681.pre-fix.bak
```

So the diff is reviewable and we can revert if anything goes sideways.

- [ ] **Step 3: Run reconcile + resume**

Run:

```bash
SPAWN_BRIDGE=orchestrator \
QA_LIBRARY_DEFAULT_URL=https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary \
QA_LIBRARY_DEFAULT_USER=mstr1 \
QA_LIBRARY_DEFAULT_PASS=123456 \
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681 --reconcile-progress
```

Expected sequence:
1. `[reconcile] scenarios updated: 31` followed by `counts: pass=23 fail=3 blocked=5 pending=0`.
2. `RECONCILE_PROGRESS` lifts `knowledge_injection` from `skipped` → `pending`.
3. Stage 9 emits `SPAWN_MANIFEST: …/spawn_manifest_compile.json`. Orchestrator (you) dispatches `qa-wiki-compiler` against the manifest's task; subagent writes `knowledge/raw/qa-browser-test/BCIN-2681/llm_compile_output.md`.
4. Re-run `bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681`. Stage 9 finalizes (writes the article + reindexes). Stage 10 emits `SPAWN_MANIFEST: …/spawn_manifest_final_report.json`.
5. Orchestrator dispatches `qa-run-summarizer`; subagent writes `output/qa-browser-test/BCIN-2681/final_report.md`.
6. Re-run `--resume`. Stage 10 finalizes. `task.json::status === 'completed'`.

- [ ] **Step 4: Verify the acceptance criteria**

Run:

```bash
node -e "const t=require('./output/qa-browser-test/BCIN-2681/task.json'); console.log({status:t.status, ki:t.stages.knowledge_injection.status, fr:t.stages.final_report.status})"
test -f output/qa-browser-test/BCIN-2681/final_report.md && echo 'final_report.md present'
ls knowledge/operational/ | grep -i 'BCIN-2681'
grep -c '\[ \]' output/qa-browser-test/BCIN-2681/test_progress.md
grep -c '\[x\]' output/qa-browser-test/BCIN-2681/test_progress.md
grep '^- ' output/qa-browser-test/BCIN-2681/test_progress.md | head -6
```

Expected:
- `{ status: 'completed', ki: 'completed', fr: 'completed' }`
- `final_report.md present`
- A new article slug containing `BCIN-2681` listed under `knowledge/operational/`
- Zero `[ ]` (down from 165 pre-fix).
- Lots of `[x]` (≥ count of pass+fail+blocked steps actually executed).
- The Status Summary block shows `Total: 31`, `Completed: 23`, `Failed: 3`, `Blocked: 5`, `Pending: 0`.

- [ ] **Step 5: Confirm no `SPAWN_BRIDGE=claude` slipped in**

Run:

```bash
grep -rn "SPAWN_BRIDGE=claude" skills/ docs/ .claude/ knowledge/ 2>/dev/null | grep -v 'BAD\|reject'
```

Expected: empty output (the only mentions, if any, should be under "rejected" / "do not use" prose in HANDOFF.md or this plan).

- [ ] **Step 6: Run the full repo test suite**

Run:

```bash
npm test
```

Expected: ≥ 1954 prior tests + the new tests in this plan (about ~25 new tests across the seven new test files), zero failures.

- [ ] **Step 7: Commit the BCIN-2681 artifacts (acceptance evidence)**

```bash
git add output/qa-browser-test/BCIN-2681/test_progress.md output/qa-browser-test/BCIN-2681/final_report.md output/qa-browser-test/BCIN-2681/task.json knowledge/operational/*BCIN-2681*.md knowledge/_catalog.json knowledge/_index.md
git commit -m "chore: BCIN-2681 acceptance evidence (final_report, ticked progress, wiki article)"
```

(`output/.../scenario_result_*.json` are unchanged — no need to add.)

- [ ] **Step 8: Open the PR**

Run:

```bash
gh pr create --title "qa-browser-test: orchestrator-only Stage 9 + Stage 10 final_report + step-tick" --body "$(cat <<'EOF'
## Summary
- Stage 9 (Knowledge Injection) refactored to the spawn-manifest pattern (qa-wiki-compiler agent). Removes the `SPAWN_BRIDGE=claude` policy violation that was blocking Stage 9 under `SPAWN_BRIDGE=orchestrator`.
- New Stage 10 `final_report` aggregates `scenario_result_*.json` into `final_report.md` via the new qa-run-summarizer agent.
- `runExecution` now ticks per-step checkboxes (`[ ]` → `[x]` / `[!]` / `[~]`) and updates the Status Summary block as scenarios complete.
- New `--reconcile-progress` flag replays the step-tick + status-summary writers against existing artifacts and lifts skipped stages back to pending — used to bring `output/qa-browser-test/BCIN-2681/` onto the new schema.
- Bash 3.x empty-array crash in `run.sh --resume` fixed.

## Test plan
- [x] All new vitest tests pass (~25 new tests across 7 new test files)
- [x] Full repo `npm test` is green
- [x] Re-running `bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681 --reconcile-progress` produces final_report.md, ticked checkboxes, a new wiki article in knowledge/operational/, and `task.json.status === 'completed'`
- [x] No `SPAWN_BRIDGE=claude` strings remain in tracked files
EOF
)"
```

---

## Self-Review (post-write checks)

**Spec coverage:** All five gaps are mapped — gap #1 (policy) → Tasks 1–7; gap #2 + #4 (final report) → Tasks 11–14; gap #3 (checkboxes) → Tasks 8–10; gap #5 (Stage 9 root cause) → Tasks 1–7 (same fix).

**Placeholder scan:** No "TBD" / "implement later" / "similar to Task N" anywhere in the task bodies. All test snippets are full and runnable.

**Type consistency:** `compileFromLlmOutput`, `injectKnowledge`, `buildCompilePrompt`, `buildCompileManifest`, `buildFinalReportPrompt`, `buildFinalReportManifest`, `updateScenarioStepBoxes`, `updateStatusSummary`, `reconcileProgress`, `runFinalReport`, `runKnowledgeInjection` — names align across tasks. `STAGE_ORDER` extended to include `'final_report'` consistently in workflowState changes and runStage handler dispatch.

**Acceptance test specifically against BCIN-2681:** Task 20 lays out the exact resume command, the orchestrator-dispatch loop, and grep-based verification of every acceptance criterion. The reconcile flag (Tasks 10, 15, 16) is the bridge that lets us reuse the existing `scenario_result_*.json` artifacts without re-executing the 31 scenarios.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-18-qa-browser-test-fix-five-gaps.md`. Two execution options:

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

Which approach?
