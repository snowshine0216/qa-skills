# qa-browser-test finding-capture contract enforcement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce the `strategy-test` finding-capture contract at the qa-browser-test orchestrator boundary so silent zero-capture by subagents becomes visible (3A), tooling can require an explicit count (3B), and the orchestrator surfaces a chance to capture findings interactively when the count is zero (3C).

**Architecture:** Three coordinated layers shipping together as Phase 1 of a two-phase rollout. (1) A new `findingsTracker.mjs` counts `findings.jsonl` line deltas and shapes annotations for meta files. (2) `runStage.mjs write-meta` accepts a new `--findings-count` flag (Phase 1 optional with stderr warning, Phase 2 mandatory in a later release); a new `write-object-meta` subcommand mirrors the contract for Stage 5; a new `update-meta` subcommand sets `nothing_durable: true`. (3) `runStage.mjs` emits `spawn_manifest_findings_prompt_*.json` artefacts that the orchestrator session reads and resolves via `AskUserQuestion`, controlled by `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS`. Stage 8 reads the meta annotations and renders a "Findings captured" section.

**Tech Stack:** Node 22+ (ESM), vitest. Reuses `lib/strategy-test/findingSchema.validateFindingPayload` and the `bin/strategy-test-run capture-finding` CLI. No new runtime dependencies.

---

## File Structure

**Create**
- `skills/qa-browser-test/scripts/lib/findingsTracker.mjs` — `countFindings`, `deltaFindings`, `buildFindingsAnnotation` pure helpers.

**Modify**
- `skills/qa-browser-test/scripts/lib/runStage.mjs`:
  - Add `--findings-count` parsing for `write-meta`.
  - Add new `write-object-meta` subcommand.
  - Add new `update-meta` subcommand.
  - Stage 5 terminal emits `spawn_manifest_findings_prompt_objects.json` when zero-capture entries exist.
  - Stage 6 re-entry emits `spawn_manifest_findings_prompt_scenario-<id>.json` after a zero-capture scenario.
- `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` — add a "Findings captured" table fed by meta files.
- `skills/qa-browser-test/SKILL.md` — orchestrator-loop snippet for snapshot/diff + a manifest-handler block for `findings_prompt`.

**Test (new files)**
- `skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageWriteMetaFindings.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageUpdateMeta.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs`

**Test (extend)**
- `skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs` — assert `findings_captured`, `nothing_durable` round-trip.
- `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs` — assert "Findings captured" table is present.

---

### Task 1: `findingsTracker.mjs` — count + delta + annotation helpers

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/findingsTracker.mjs`
- Test: Create `skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`

**Why first:** Every later task imports these helpers — they are pure and have no other dependencies.

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  countFindings,
  deltaFindings,
  buildFindingsAnnotation,
} from '../lib/findingsTracker.mjs'

describe('countFindings', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ft-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('returns 0 when findings.jsonl is absent', async () => {
    expect(await countFindings(runDir)).toBe(0)
  })

  it('returns 0 for an empty file', async () => {
    writeFileSync(join(runDir, 'findings.jsonl'), '')
    expect(await countFindings(runDir)).toBe(0)
  })

  it('returns the number of non-empty newline-terminated lines', async () => {
    writeFileSync(join(runDir, 'findings.jsonl'),
      '{"a":1}\n{"b":2}\n{"c":3}\n')
    expect(await countFindings(runDir)).toBe(3)
  })

  it('skips blank lines (defensive — counts only non-empty)', async () => {
    writeFileSync(join(runDir, 'findings.jsonl'),
      '{"a":1}\n\n{"b":2}\n')
    expect(await countFindings(runDir)).toBe(2)
  })
})

describe('deltaFindings', () => {
  it('subtracts before from after', () => {
    expect(deltaFindings(2, 5)).toBe(3)
  })

  it('clamps negative results to 0 (file shouldn\'t shrink, but defensive)', () => {
    expect(deltaFindings(5, 2)).toBe(0)
  })

  it('handles zero before/after', () => {
    expect(deltaFindings(0, 0)).toBe(0)
  })
})

describe('buildFindingsAnnotation', () => {
  it('returns the four canonical fields', () => {
    const annotation = buildFindingsAnnotation({
      before: 2, after: 5, label: 'scenario-01',
    })
    expect(annotation).toEqual({
      findings_before: 2,
      findings_after: 5,
      findings_captured: 3,
      label: 'scenario-01',
    })
  })

  it('reports findings_captured: 0 when no delta', () => {
    const annotation = buildFindingsAnnotation({
      before: 7, after: 7, label: 'object-foo',
    })
    expect(annotation.findings_captured).toBe(0)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`

Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `findingsTracker.mjs`**

Create `skills/qa-browser-test/scripts/lib/findingsTracker.mjs`:

```js
// Pure I/O helpers for counting strategy-test finding records and shaping
// per-subagent annotations the orchestrator persists to meta files.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function countFindings(strategyTestRunDir) {
  let raw
  try {
    raw = await readFile(join(strategyTestRunDir, 'findings.jsonl'), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return 0
    throw error
  }
  return raw.split('\n').filter(line => line.trim()).length
}

export function deltaFindings(before, after) {
  const diff = (after ?? 0) - (before ?? 0)
  return diff > 0 ? diff : 0
}

export function buildFindingsAnnotation({ before, after, label }) {
  return {
    findings_before: before ?? 0,
    findings_after: after ?? 0,
    findings_captured: deltaFindings(before, after),
    label,
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingsTracker.test.mjs`

Expected: PASS — all eleven tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/findingsTracker.mjs skills/qa-browser-test/scripts/test/findingsTracker.test.mjs
git commit -m "feat(qa-browser-test): add findingsTracker helpers (count/delta/annotation)"
```

---

### Task 2: 3B Phase 1 — `write-meta` accepts optional `--findings-count`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:46-83` (parseArgs) and `:1066-1085` (write-meta dispatch); `:1228-1241` (`writeScenarioMeta`).
- Test: Create `skills/qa-browser-test/scripts/test/runStageWriteMetaFindings.test.mjs`

- [ ] **Step 1: Write the failing subprocess tests**

Create `skills/qa-browser-test/scripts/test/runStageWriteMetaFindings.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function run(args, runDir) {
  return spawnSync(process.execPath, [RUNSTAGE, 'write-meta', runDir, ...args], {
    encoding: 'utf8', timeout: 10000,
  })
}

describe('runStage write-meta — Phase 1 --findings-count', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'wm-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes findings_captured: null + emits FINDINGS_COUNT_MISSING when flag omitted', () => {
    const r = run(['scenario-01', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(0)
    expect(r.stderr).toMatch(/FINDINGS_COUNT_MISSING/)
    const meta = JSON.parse(readFileSync(join(runDir, 'scenario_meta_scenario-01.json'), 'utf8'))
    expect(meta.findings_captured).toBeNull()
  })

  it('writes findings_captured: 0 when --findings-count 0', () => {
    const r = run(['scenario-01', '--findings-count', '0', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(join(runDir, 'scenario_meta_scenario-01.json'), 'utf8'))
    expect(meta.findings_captured).toBe(0)
    expect(r.stderr).not.toMatch(/FINDINGS_COUNT_MISSING/)
  })

  it('writes findings_captured: <n> for positive integer', () => {
    const r = run(['scenario-01', '--findings-count', '3', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(join(runDir, 'scenario_meta_scenario-01.json'), 'utf8'))
    expect(meta.findings_captured).toBe(3)
  })

  it('rejects negative value with exit 2', () => {
    const r = run(['scenario-01', '--findings-count', '-1', '--agent-name', 'qa-scenario-executor', '--fallback-used', 'false'], runDir)
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/findings-count must be a non-negative integer/i)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageWriteMetaFindings.test.mjs`

Expected: FAIL — `--findings-count` is not parsed.

- [ ] **Step 3: Add `--findings-count` parsing to `parseArgs`**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`, inside `parseArgs` (the for-loop starting around line 58), add:

```js
else if (rest[i] === '--findings-count') {
  const v = rest[++i]
  const n = Number(v)
  if (!Number.isInteger(n) || n < 0) {
    console.error(`findings-count must be a non-negative integer (got ${v})`)
    process.exit(2)
  }
  opts.findingsCount = n
}
```

- [ ] **Step 4: Modify `writeScenarioMeta` and dispatch to thread `findings_captured`**

Update `writeScenarioMeta` (line 1228) to accept and pass through `findings_captured` and `nothing_durable`:

```js
export async function writeScenarioMeta(runDir, scenarioId, fields = {}) {
  const meta = {
    scenario_id: scenarioId,
    wiki_articles: fields.wiki_articles ?? 0,
    lessons_in: fields.lessons_in ?? 0,
    lessons_out: fields.lessons_out ?? 0,
    agent_name: fields.agent_name ?? 'qa-scenario-executor',
    agent_runtime: fields.agent_runtime ?? 'copilot',
    fallback_used: fields.fallback_used ?? false,
    started_at: fields.started_at ?? null,
    completed_at: fields.completed_at ?? null,
    findings_captured: fields.findings_captured ?? null,
    nothing_durable: fields.nothing_durable ?? false,
  }
  await writeJson(join(runDir, `scenario_meta_${scenarioId}.json`), meta)
}
```

Update the dispatch block (line 1068) to pass `findings_captured` and emit the warning when omitted:

```js
if (opts.stage === 'write-meta') {
  if (!opts.runDir || !opts.scenarioId) {
    console.error('Usage: runStage.mjs write-meta <runDir> <scenarioId> [--findings-count N] [--wiki-articles N ...]')
    process.exit(1)
  }
  if (opts.findingsCount === undefined) {
    console.error(`FINDINGS_COUNT_MISSING\n  scenario_id: ${opts.scenarioId}\n  Recovery: orchestrator must compute findings.jsonl line delta and pass --findings-count`)
  }
  await writeScenarioMeta(opts.runDir, opts.scenarioId, {
    wiki_articles: opts.wikiArticles,
    lessons_in: opts.lessonsIn,
    lessons_out: opts.lessonsOut,
    agent_name: opts.agentName,
    agent_runtime: opts.agentRuntime,
    fallback_used: opts.fallbackUsed ?? false,
    started_at: opts.startedAt,
    completed_at: opts.completedAt,
    findings_captured: opts.findingsCount === undefined ? null : opts.findingsCount,
  })
  console.log(`[meta] Written scenario_meta_${opts.scenarioId}.json`)
  return
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageWriteMetaFindings.test.mjs`

Expected: PASS — all four tests. Also re-run `runStageScenarioMeta.test.mjs` to confirm existing meta-write tests still pass — they may need a `findings_captured: null` assertion update; if so, fix in this commit.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageWriteMetaFindings.test.mjs \
        skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs
git commit -m "feat(qa-browser-test): write-meta accepts optional --findings-count (3B Phase 1)"
```

---

### Task 3: 3B — New `write-object-meta` subcommand for Stage 5

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` — add subcommand parser and `writeObjectMeta` exported helper.
- Test: Create `skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs`

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function run(args, runDir) {
  return spawnSync(process.execPath, [RUNSTAGE, 'write-object-meta', runDir, ...args], {
    encoding: 'utf8', timeout: 10000,
  })
}

describe('runStage write-object-meta', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'wom-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes object_meta_<name>.json with the documented fields', () => {
    const r = run([
      'QA-Foo-Dashboard',
      '--findings-count', '2',
      '--created', 'true',
      '--object-result-path', '/runs/foo.json',
      '--agent-name', 'qa-object-creator',
      '--fallback-used', 'false',
    ], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(join(runDir, 'object_meta_QA-Foo-Dashboard.json'), 'utf8'))
    expect(meta.object_name).toBe('QA-Foo-Dashboard')
    expect(meta.findings_captured).toBe(2)
    expect(meta.created).toBe(true)
    expect(meta.object_result_path).toBe('/runs/foo.json')
    expect(meta.nothing_durable).toBe(false)
    expect(meta.agent_name).toBe('qa-object-creator')
    expect(meta.fallback_used).toBe(false)
  })

  it('writes findings_captured: null + emits FINDINGS_COUNT_MISSING when flag omitted', () => {
    const r = run([
      'QA-Foo-Dashboard',
      '--created', 'true',
      '--object-result-path', '/runs/foo.json',
    ], runDir)
    expect(r.status).toBe(0)
    expect(r.stderr).toMatch(/FINDINGS_COUNT_MISSING/)
    const meta = JSON.parse(readFileSync(join(runDir, 'object_meta_QA-Foo-Dashboard.json'), 'utf8'))
    expect(meta.findings_captured).toBeNull()
  })

  it('rejects negative findings-count with exit 2', () => {
    const r = run([
      'QA-Foo-Dashboard',
      '--findings-count', '-2',
      '--created', 'true',
      '--object-result-path', '/runs/foo.json',
    ], runDir)
    expect(r.status).toBe(2)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs`

Expected: FAIL — `write-object-meta` does not exist.

- [ ] **Step 3: Add subcommand parsing and `writeObjectMeta` helper**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`:

A. In `parseArgs` (around line 53 — currently handles `write-meta` positional), add a parallel branch for `write-object-meta`:

```js
if (stage === 'write-object-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
  opts.objectName = rest[0]
  startIdx = 1
}
```

B. In the for-loop, add the new flags:

```js
else if (rest[i] === '--created') { opts.created = rest[++i] === 'true' }
else if (rest[i] === '--object-result-path') { opts.objectResultPath = rest[++i] }
```

C. Add an exported helper near `writeScenarioMeta` (after line 1241):

```js
/**
 * I/O: write object_meta_<name>.json. Stage-5 analogue of writeScenarioMeta.
 */
export async function writeObjectMeta(runDir, objectName, fields = {}) {
  const meta = {
    object_name: objectName,
    object_result_path: fields.object_result_path ?? null,
    created: fields.created ?? false,
    findings_captured: fields.findings_captured ?? null,
    nothing_durable: fields.nothing_durable ?? false,
    agent_name: fields.agent_name ?? 'qa-object-creator',
    agent_runtime: fields.agent_runtime ?? 'copilot',
    fallback_used: fields.fallback_used ?? false,
    written_at: nowIso(),
  }
  await writeJson(join(runDir, `object_meta_${objectName}.json`), meta)
}
```

D. Add a dispatch branch at the top of `main()` (right before the existing `write-meta` branch around line 1068):

```js
if (opts.stage === 'write-object-meta') {
  if (!opts.runDir || !opts.objectName) {
    console.error('Usage: runStage.mjs write-object-meta <runDir> <objectName> --created <true|false> --object-result-path <path> [--findings-count N] [--agent-name X] [--fallback-used true|false]')
    process.exit(1)
  }
  if (opts.findingsCount === undefined) {
    console.error(`FINDINGS_COUNT_MISSING\n  object_name: ${opts.objectName}\n  Recovery: orchestrator must compute findings.jsonl line delta and pass --findings-count`)
  }
  await writeObjectMeta(opts.runDir, opts.objectName, {
    created: opts.created ?? false,
    object_result_path: opts.objectResultPath,
    agent_name: opts.agentName,
    agent_runtime: opts.agentRuntime,
    fallback_used: opts.fallbackUsed ?? false,
    findings_captured: opts.findingsCount === undefined ? null : opts.findingsCount,
  })
  console.log(`[meta] Written object_meta_${opts.objectName}.json`)
  return
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs`

Expected: PASS — all three tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageWriteObjectMeta.test.mjs
git commit -m "feat(qa-browser-test): add write-object-meta subcommand for Stage 5 (3B)"
```

---

### Task 4: 3C — `update-meta` subcommand sets `nothing_durable`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` — add `update-meta` subcommand.
- Test: Create `skills/qa-browser-test/scripts/test/runStageUpdateMeta.test.mjs`

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-browser-test/scripts/test/runStageUpdateMeta.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function update(args, runDir) {
  return spawnSync(process.execPath, [RUNSTAGE, 'update-meta', runDir, ...args], {
    encoding: 'utf8', timeout: 10000,
  })
}

describe('runStage update-meta', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'um-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sets nothing_durable: true on an existing scenario_meta file', () => {
    const path = join(runDir, 'scenario_meta_scenario-01.json')
    writeFileSync(path, JSON.stringify({ scenario_id: 'scenario-01', findings_captured: 0, nothing_durable: false }))
    const r = update(['scenario-01', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    expect(meta.nothing_durable).toBe(true)
  })

  it('sets nothing_durable: true on an existing object_meta file', () => {
    const path = join(runDir, 'object_meta_QA-Foo.json')
    writeFileSync(path, JSON.stringify({ object_name: 'QA-Foo', findings_captured: 0, nothing_durable: false }))
    const r = update(['QA-Foo', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(0)
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    expect(meta.nothing_durable).toBe(true)
  })

  it('rejects with exit 2 when no matching meta file exists', () => {
    const r = update(['scenario-99', '--nothing-durable', 'true'], runDir)
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/no matching meta file/i)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageUpdateMeta.test.mjs`

Expected: FAIL — `update-meta` is not implemented.

- [ ] **Step 3: Add the subcommand**

In `skills/qa-browser-test/scripts/lib/runStage.mjs`:

A. In `parseArgs`, add positional + flag handling:

```js
if (stage === 'update-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
  opts.metaId = rest[0]
  startIdx = 1
}
// in the for-loop:
else if (rest[i] === '--nothing-durable') { opts.nothingDurable = rest[++i] === 'true' }
```

B. Add a dispatch branch in `main()`:

```js
if (opts.stage === 'update-meta') {
  if (!opts.runDir || !opts.metaId) {
    console.error('Usage: runStage.mjs update-meta <runDir> <id-or-name> --nothing-durable <true|false>')
    process.exit(1)
  }
  const candidates = [
    join(opts.runDir, `scenario_meta_${opts.metaId}.json`),
    join(opts.runDir, `object_meta_${opts.metaId}.json`),
  ]
  let path = null
  for (const c of candidates) {
    if (existsSync(c)) { path = c; break }
  }
  if (!path) {
    console.error(`update-meta: no matching meta file for ${opts.metaId} (looked for scenario_meta_*/object_meta_*)`)
    process.exit(2)
  }
  const current = await readJson(path, {})
  const next = { ...current, nothing_durable: opts.nothingDurable ?? true }
  await writeJson(path, next)
  console.log(`[meta] Updated ${path}`)
  return
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageUpdateMeta.test.mjs`

Expected: PASS — all three tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageUpdateMeta.test.mjs
git commit -m "feat(qa-browser-test): add update-meta subcommand for nothing_durable flag (3C)"
```

---

### Task 5: 3C — Stage 6 emits per-scenario findings prompt manifest

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:716-825` (in `runExecution`, just after the result-consume loop and before the next-scenario dispatch).
- Test: Create `skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs`

- [ ] **Step 1: Write the failing test (Stage 6 scope)**

Create `skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function setupStage6(runDir, runId = 'FP-1', { metaFindings = 0, nothing_durable = false } = {}) {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = [
    { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 1, steps_pass: 1, steps: [{ action: 'x' }] },
    { id: 'scenario-02', title: 'B', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, steps: [{ action: 'y' }] },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
  writeFileSync(join(runDir, 'scenario_meta_scenario-01.json'),
    JSON.stringify({ scenario_id: 'scenario-01', findings_captured: metaFindings, nothing_durable }))
}

describe('Stage 6 findings prompt manifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'fpm-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits a findings_prompt manifest after consuming a zero-finding scenario when prompt env is on', () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 0 })
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1', QA_BROWSER_PROMPT_ON_MISSING_FINDINGS: '1' },
      encoding: 'utf8', timeout: 15000,
    })
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    expect(manifestPath).toContain('spawn_manifest_findings_prompt_scenario-01.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.type).toBe('findings_prompt')
    expect(manifest.scope).toBe('scenario')
    expect(manifest.scenario_id).toBe('scenario-01')
    expect(manifest.findings_count).toBe(0)
    expect(manifest.result_path).toContain('scenario_result_scenario-01.json')
  })

  it('does not emit a manifest when QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=0', () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 0 })
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1', QA_BROWSER_PROMPT_ON_MISSING_FINDINGS: '0' },
      encoding: 'utf8', timeout: 15000,
    })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_scenario-01.json'))).toBe(false)
  })

  it('does not emit a manifest when nothing_durable is true', () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 0, nothing_durable: true })
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1', QA_BROWSER_PROMPT_ON_MISSING_FINDINGS: '1' },
      encoding: 'utf8', timeout: 15000,
    })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_scenario-01.json'))).toBe(false)
  })

  it('does not emit a manifest when findings_captured > 0', () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 3 })
    spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1', QA_BROWSER_PROMPT_ON_MISSING_FINDINGS: '1' },
      encoding: 'utf8', timeout: 15000,
    })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_scenario-01.json'))).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs -t "Stage 6"`

Expected: FAIL — manifest emission isn't wired.

- [ ] **Step 3: Wire Stage 6 prompt emission in `runExecution`**

In `skills/qa-browser-test/scripts/lib/runStage.mjs` `runExecution`, after the result-consume `for` loop completes (around line 824, just before the existing `await beginStageWithEvent(...)` line for re-entry), insert:

```js
const promptOn = process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS !== '0'
                 && !task.flags?.skip_confirm
                 && process.env.QA_BROWSER_SKIP_CONFIRM !== 'true'

if (promptOn) {
  const justCompletedZero = await findJustCompletedZeroFindingsScenario(updatedTask, opts.runDir)
  if (justCompletedZero) {
    const manifest = {
      type: 'findings_prompt',
      scope: 'scenario',
      scenario_id: justCompletedZero.id,
      findings_count: 0,
      result_path: join(opts.runDir, `scenario_result_${justCompletedZero.id}.json`),
    }
    const manifestPath = join(opts.runDir, `spawn_manifest_findings_prompt_${justCompletedZero.id}.json`)
    await writeJson(manifestPath, manifest)
    await saveState({ ...state, task: updatedTask, run })
    throw spawnSignal(manifestPath)
  }
}
```

Add the helper near the other private helpers in the file:

```js
async function findJustCompletedZeroFindingsScenario(task, runDir) {
  for (const s of task.scenarios) {
    if (s.status === 'pending' || s.status === 'error') continue
    const meta = await readJson(join(runDir, `scenario_meta_${s.id}.json`), null)
    if (!meta) continue
    if (meta.findings_captured === 0 && meta.nothing_durable !== true) {
      // Skip if a prompt manifest already exists for this scenario from a prior resume.
      const promptPath = join(runDir, `spawn_manifest_findings_prompt_${s.id}.json`)
      if (existsSync(promptPath)) continue
      return s
    }
  }
  return null
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs -t "Stage 6"`

Expected: PASS — all four scenario-scope tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs
git commit -m "feat(qa-browser-test): emit per-scenario findings prompt manifest at Stage 6 (3C)"
```

---

### Task 6: 3C — Stage 5 emits batched objects findings prompt manifest

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` — extend `runObjectCreation` so the terminal "all created" branch checks object meta files.
- Test: extend `runStageFindingsPromptManifest.test.mjs`

- [ ] **Step 1: Write the failing tests (Stage 5 scope)**

Append to `skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs`:

```js
import { runObjectCreation } from '../lib/runStage.mjs'

describe('Stage 5 findings prompt manifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'fpm5-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function setupStage5(items) {
    const t = defaultTask('S5-1', '/p.md', null, {})
    for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval']) {
      t.stages[k].status = 'completed'
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('S5-1'), strategy_test_run_dir: '/tmp/no' }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: items.map((it) => ({ name: it.name, object_type: 'dashboard', creation_steps: '', scenarios: [], created: true, env_info: {} })),
    }))
    for (const it of items) {
      writeFileSync(join(runDir, `object_meta_${it.name}.json`),
        JSON.stringify({ object_name: it.name, findings_captured: it.findings, nothing_durable: it.nothing_durable ?? false, object_result_path: `/runs/${it.name}.json` }))
    }
    return {
      taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json'),
      task: t,
      run: { ...defaultRun('S5-1'), strategy_test_run_dir: '/tmp/no' },
    }
  }

  it('emits stage_5_objects manifest when at least one object_meta has findings_captured: 0', async () => {
    const state = setupStage5([
      { name: 'Foo', findings: 0 },
      { name: 'Bar', findings: 2 },
    ])
    process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS = '1'
    let manifestPath
    try {
      await runObjectCreation(state, { runDir })
    } catch (e) {
      if (e?.type === 'SpawnSignal') manifestPath = e.manifestPath
      else throw e
    }
    expect(manifestPath).toContain('spawn_manifest_findings_prompt_objects.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.type).toBe('findings_prompt')
    expect(manifest.scope).toBe('stage_5_objects')
    expect(manifest.items.map(i => i.object_name)).toEqual(['Foo'])
    delete process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS
  })

  it('does not emit when all object_meta entries have non-zero findings', async () => {
    const state = setupStage5([{ name: 'Foo', findings: 1 }, { name: 'Bar', findings: 2 }])
    process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS = '1'
    const result = await runObjectCreation(state, { runDir })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_objects.json'))).toBe(false)
    expect(result.task.stages.object_creation.status).toBe('completed')
    delete process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS
  })

  it('does not emit when QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=0 even with zero-capture entries', async () => {
    const state = setupStage5([{ name: 'Foo', findings: 0 }])
    process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS = '0'
    const result = await runObjectCreation(state, { runDir })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_objects.json'))).toBe(false)
    expect(result.task.stages.object_creation.status).toBe('completed')
    delete process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS
  })

  it('skips entries with nothing_durable: true', async () => {
    const state = setupStage5([
      { name: 'Foo', findings: 0, nothing_durable: true },
      { name: 'Bar', findings: 0 },
    ])
    process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS = '1'
    let manifestPath
    try {
      await runObjectCreation(state, { runDir })
    } catch (e) {
      if (e?.type === 'SpawnSignal') manifestPath = e.manifestPath
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.items.map(i => i.object_name)).toEqual(['Bar'])
    delete process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs -t "Stage 5"`

Expected: FAIL — Stage 5 doesn't yet inspect meta files.

- [ ] **Step 3: Wire Stage 5 batched prompt in `runObjectCreation`**

In `skills/qa-browser-test/scripts/lib/runStage.mjs` `runObjectCreation`, find the no-pending branch (modified by Plan 1 Task 4 if landed; otherwise the original line 639). Just BEFORE the `finishStageWithEvent` call in the all-done branch, insert:

```js
const promptOn = process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS !== '0'
                 && !task.flags?.skip_confirm
                 && process.env.QA_BROWSER_SKIP_CONFIRM !== 'true'
if (promptOn && anyCreated) {
  const zeroEntries = await collectZeroFindingObjectEntries(opts.runDir, allItems)
  if (zeroEntries.length > 0) {
    const manifest = {
      type: 'findings_prompt',
      scope: 'stage_5_objects',
      items: zeroEntries.map(e => ({
        object_name: e.object_name,
        result_path: e.result_path,
        object_result_path: e.object_result_path,
      })),
    }
    const manifestPath = join(opts.runDir, 'spawn_manifest_findings_prompt_objects.json')
    await writeJson(manifestPath, manifest)
    await saveState({ ...state, task, run })
    throw spawnSignal(manifestPath)
  }
}
```

Add the helper near the other private helpers:

```js
async function collectZeroFindingObjectEntries(runDir, allItems) {
  const out = []
  for (const item of allItems) {
    const meta = await readJson(join(runDir, `object_meta_${item.name}.json`), null)
    if (!meta) continue
    if (meta.findings_captured === 0 && meta.nothing_durable !== true) {
      out.push({
        object_name: item.name,
        result_path: meta.object_result_path ?? null,
        object_result_path: meta.object_result_path ?? null,
      })
    }
  }
  return out
}
```

> Note: Plan 1 Task 4 introduces the `anyCreated` / `allItems` variables in this same branch. If Plan 1 hasn't landed, derive them locally from `objectsToCreate.standalone_files + .strategy_objects`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs -t "Stage 5"`

Expected: PASS — all four Stage 5 tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageFindingsPromptManifest.test.mjs
git commit -m "feat(qa-browser-test): emit batched stage_5_objects findings prompt manifest (3C)"
```

---

### Task 7: 3A — Stage 8 final report renders "Findings captured" section

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs` — add a `## Findings captured` section to the prompt input (so `qa-run-summarizer` renders it).
- Test: extend `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`

- [ ] **Step 1: Inspect finalReportBuilder structure**

Run: `grep -n "buildFinalReportPrompt\|sections\|export" skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`

Identify how the prompt currently composes its sections so the new findings section is added in the right place.

- [ ] **Step 2: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs`:

```js
import { writeFileSync } from 'node:fs'

describe('runStage final_report — 3A findings table', () => {
  it('passes a findings table summary to the summarizer prompt when meta files contain findings_captured', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-find-'))
    try {
      setupReadyForFinalReport(runDir)
      writeFileSync(join(runDir, 'scenario_meta_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', findings_captured: 0, nothing_durable: false }))
      writeFileSync(join(runDir, 'scenario_meta_scenario-02.json'),
        JSON.stringify({ scenario_id: 'scenario-02', findings_captured: 2, nothing_durable: false, findings_destinations: ['domain-skills/library/x.md'] }))
      writeFileSync(join(runDir, 'object_meta_QA-Foo.json'),
        JSON.stringify({ object_name: 'QA-Foo', findings_captured: 0, nothing_durable: false }))

      spawnSync(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: 15000,
      })
      const manifestPath = join(runDir, 'spawn_manifest_final_report.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const prompt = manifest.requests[0].openclaw.args.task
      expect(prompt).toMatch(/## Findings captured/i)
      expect(prompt).toMatch(/scenario-01.*\b0\b/)
      expect(prompt).toMatch(/scenario-02.*\b2\b/)
      expect(prompt).toMatch(/QA-Foo.*\b0\b/)
      expect(prompt).toMatch(/Subagents with no findings captured/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs -t "3A findings table"`

Expected: FAIL — the prompt currently has no findings section.

- [ ] **Step 4: Add the findings section to the prompt**

In `skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs`:

A. Add a helper that gathers meta files and renders a Markdown table:

```js
import { readdir } from 'node:fs/promises'
import { readJson } from '../../../../lib/json-io.mjs'

async function gatherFindingsRows(runDir) {
  const entries = await readdir(runDir).catch(() => [])
  const rows = []
  const zero = []
  for (const f of entries.sort()) {
    const m = f.match(/^scenario_meta_(scenario-\d+)\.json$/)
    if (m) {
      const meta = await readJson(`${runDir}/${f}`, {})
      const count = meta.findings_captured ?? null
      const note = count === 0 ? '(warning: zero)' : count === null ? '(count missing)' : (meta.findings_destinations || []).join(', ')
      rows.push({ subagent: m[1], count: count ?? '–', note })
      if (count === 0 && !meta.nothing_durable) zero.push(m[1])
      continue
    }
    const o = f.match(/^object_meta_(.+)\.json$/)
    if (o) {
      const meta = await readJson(`${runDir}/${f}`, {})
      const count = meta.findings_captured ?? null
      const note = count === 0 ? '(warning: zero)' : count === null ? '(count missing)' : (meta.findings_destinations || []).join(', ')
      rows.push({ subagent: `object: ${o[1]}`, count: count ?? '–', note })
      if (count === 0 && !meta.nothing_durable) zero.push(`object: ${o[1]}`)
    }
  }
  return { rows, zero }
}

function renderFindingsSection({ rows, zero }) {
  if (rows.length === 0) return ''
  const table = ['| Subagent | Findings | Notes |', '| --- | --- | --- |']
  for (const r of rows) table.push(`| ${r.subagent} | ${r.count} | ${r.note} |`)
  let out = `\n## Findings captured\n\n${table.join('\n')}\n`
  if (zero.length > 0) {
    out += `\n### Subagents with no findings captured\n\n${zero.map(s => `- ${s}`).join('\n')}\n`
  }
  return out
}

export async function buildFindingsSection(runDir) {
  const data = await gatherFindingsRows(runDir)
  return renderFindingsSection(data)
}
```

B. In `buildFinalReportPrompt`, append the rendered section. The exact line depends on the existing template — locate the place that composes the prompt body and add the section near the end (e.g., after scenario summary, before "Output the final report at..." instructions). Keep the change minimal.

C. In `runStage.mjs` `runFinalReport`, await the helper and pass the rendered text into the prompt builder via a new `findingsSection` field (the builder reads it inline).

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs -t "3A findings table"`

Expected: PASS — section present, includes both scenarios + the object_meta entry, and lists zero-finding entries.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/finalReportBuilder.mjs \
        skills/qa-browser-test/scripts/lib/runStage.mjs \
        skills/qa-browser-test/scripts/test/runStageFinalReport.test.mjs
git commit -m "feat(qa-browser-test): render Findings captured table in final_report (3A)"
```

---

### Task 8: SKILL.md — orchestrator-loop snippet for snapshot/diff + manifest handler

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

- [ ] **Step 1: Append findings-capture snippet to the Stage 5/6 sections**

In `skills/qa-browser-test/SKILL.md`, AFTER the existing `## Stage 5 Protocol — Object Creation` section (after line ~209), add:

```markdown
### Findings capture verification (per subagent dispatch)

> 1. Before dispatch:
>    `before=$(wc -l < <strategyTestRunDir>/findings.jsonl 2>/dev/null || echo 0)`
> 2. Dispatch the subagent.
> 3. After dispatch:
>    `after=$(wc -l < <strategyTestRunDir>/findings.jsonl 2>/dev/null || echo 0)`
> 4. Compute `delta=$((after - before))`.
> 5. Pass `--findings-count $delta` to `runStage.mjs write-meta` (Stage 6) or
>    `runStage.mjs write-object-meta` (Stage 5).
>
> Phase 1: omitting the flag emits a stderr `FINDINGS_COUNT_MISSING` warning but
> does not fail the call. Phase 2 (next minor version) will make the flag mandatory
> and exit 2 when missing.

### Findings prompt manifest handling

> When `runStage.mjs` emits `spawn_manifest_findings_prompt_*.json`, the orchestrator
> reads `manifest.type === "findings_prompt"` and:
>
> - `scope: "scenario"` → prompt once for the named scenario.
> - `scope: "stage_5_objects"` → prompt once with summary, then per-item if the user
>   chose "review each".
>
> For each prompt, run `AskUserQuestion` with options:
>
> - **Capture** — collect JSON via free-text follow-up; validate against
>   `lib/strategy-test/findingSchema.mjs`; shell to `bin/strategy-test-run capture-finding`;
>   re-run `write-meta`/`write-object-meta` with the updated `--findings-count`.
> - **Skip** — call `runStage.mjs update-meta <runDir> <id-or-name> --nothing-durable true`.
> - **View** — print `result_path` content (truncated), re-prompt.
>
> After the manifest is fully handled, call `--resume <RUN_ID>`.
> Set `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=0` (or pass `--skip-confirm`) to suppress
> manifests entirely; the autonomous CI path continues unchanged.
```

- [ ] **Step 2: Update the Cost Tracking / observability mention if needed**

If the existing Cost Tracking section (line ~211) doesn't mention findings, add one line:

```markdown
- `<runDir>/scenario_meta_*.json` and `<runDir>/object_meta_*.json` carry per-subagent
  `findings_captured` counts. Stage 8 surfaces them in the "Findings captured" table.
```

- [ ] **Step 3: Verify SKILL.md line-count test still passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs`

Expected: PASS — the new snippets fit under the existing line budget. If the assertion is strict, tighten the wording.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): document findings capture snapshot, write-meta flag, and prompt manifest"
```

---

### Task 9: Final regression sweep + manual smoke

- [ ] **Step 1: Run full skill test suite**

Run: `npx vitest run skills/qa-browser-test/`

Expected: PASS — all tests including new findingsTracker, write-meta variants, manifest emission, and final-report findings table.

- [ ] **Step 2: Smoke-test the manifest contract by simulating a zero-capture scenario**

```bash
RUN_DIR=$(mktemp -d)
mkdir -p "$RUN_DIR/context"
echo '{}' > "$RUN_DIR/context/environment.json"
node skills/qa-browser-test/scripts/lib/runStage.mjs write-meta "$RUN_DIR" scenario-01 \
  --findings-count 0 --agent-name qa-scenario-executor --fallback-used false
ls -la "$RUN_DIR"/scenario_meta_scenario-01.json
node skills/qa-browser-test/scripts/lib/runStage.mjs update-meta "$RUN_DIR" scenario-01 \
  --nothing-durable true
cat "$RUN_DIR"/scenario_meta_scenario-01.json
```

Verify: meta file contains `"findings_captured": 0` first, then `"nothing_durable": true` after `update-meta`.

---

## Out of scope / open follow-ups

- **Phase 2 (`--findings-count` mandatory).** Ship as a follow-up commit after Phase 1 has been in production for one release cycle without `FINDINGS_COUNT_MISSING` warnings. The change is small: drop the warning branch, exit 2 if `opts.findingsCount === undefined`, bump the minor version. Track as a separate PR.
- **No auto-extraction of findings from `observations[]`.** Per spec — capture remains a deliberate act.
- **No retry-the-subagent path.** Subagent context is gone after exit; handoff is to the human, not a fresh subagent.
- **No change to `bin/strategy-test-run capture-finding` itself.** This plan only changes the qa-browser-test orchestrator side.
- **Stale prompt manifests** are not auto-cleaned. The orchestrator deletes them after acting; if they linger across sessions, the next `--resume` will see them but `findJustCompletedZeroFindingsScenario` ignores them via the `existsSync` guard. A future cleanup pass could prune stale manifests on Stage 6 entry.
