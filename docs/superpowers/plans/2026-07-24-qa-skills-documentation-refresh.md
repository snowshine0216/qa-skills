# QA Skills Documentation Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a rookie-friendly, evidence-backed documentation system for `qa-plan-orchestrator`, `qa-plan-gap-miner`, and `qa-browser-test`, including current diagrams, benchmark operations, BCIN-8194 recovery guidance, and a two-week HTML enhancement report.

**Architecture:** A repo-level lifecycle guide is the canonical entry point. Each skill keeps one hybrid overview and one technical zoom-in, while the orchestrator owns a benchmark manual/map. A persistent Vitest contract checks document presence, required semantic markers, suite coverage, toolbar structure, and local links; browser inspection covers visual rendering.

**Tech Stack:** Markdown, self-contained HTML/CSS/inline SVG, Node.js 22+ ESM, Vitest 4, JSDOM 29, Git, current benchmark CLIs.

## Global Constraints

- Follow `/Users/xuyin/.codex/worktrees/598a/qa-skills/CLAUDE.md`: functional style, immutable data, no shared mutable state, and TDD for test code.
- Keep every new module under 200 lines and every function under 50 lines.
- Use native Node APIs and existing dependencies; add no package dependency.
- Preserve benchmark thresholds, baselines, fixtures, human judgments, and production runtime behavior.
- Keep BCIN-8194 analysis read-only; do not mutate `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194`.
- Never write credentials, passwords, webhook URLs, raw private evidence, or secrets.
- New diagrams use the architecture-diagram dark visual system, inline SVG, opaque masks over arrows, external legends, and the pinned export-toolbar scripts/hashes.
- Validate at 1440×900, 1024×768, and 390×844.
- Evidence timestamps use `Asia/Shanghai`.
- Source design: `docs/superpowers/specs/2026-07-24-qa-skills-documentation-refresh-design.md`.

---

## File Map

### Create

- `docs/qa-plan-testing-lifecycle.md` — canonical START HERE guide and decision table.
- `skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html` — orchestrator technical zoom-in.
- `skills/qa-plan-orchestrator/docs/BENCHMARKS.md` — eight-suite operator manual and evidence records.
- `skills/qa-plan-orchestrator/docs/benchmark-map.html` — benchmark ladder and status map.
- `skills/qa-plan-gap-miner/docs/workflow-diagram.html` — gap-miner overview.
- `skills/qa-plan-gap-miner/docs/learning-loop.html` — learning-loop technical zoom-in.
- `skills/qa-browser-test/docs/execution-and-recovery.html` — execution/recovery technical zoom-in.
- `docs/recent-qa-skill-enhancements.html` — 2026-07-10 through 2026-07-24 enhancement report.
- `lib/tests/qaSkillDocumentationSupport.mjs` — shared read/parse constants for docs tests.
- `lib/tests/qaSkillDocumentationBenchmark.test.mjs` — benchmark manual/map contract.
- `lib/tests/qaSkillDocumentationLifecycle.test.mjs` — canonical guide contract.
- `lib/tests/qaSkillDocumentationDiagrams.test.mjs` — diagram/report semantic contract.
- `lib/tests/qaSkillDocumentationLinks.test.mjs` — SKILL discovery and local-link contract.

### Modify

- `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html` — current phases, exhaustive generation/compression, capability and v3 contract paths.
- `skills/qa-browser-test/docs/workflow-diagram.html` — current v2/v3, components, batches, lanes, and typed results.
- `skills/qa-plan-orchestrator/SKILL.md` — links to lifecycle, overview, zoom-in, benchmark manual/map.
- `skills/qa-plan-gap-miner/SKILL.md` — links to lifecycle, overview, zoom-in.
- `skills/qa-browser-test/SKILL.md` — links to lifecycle, overview, zoom-in.

---

### Task 1: Benchmark Evidence, Manual, and Map

**Files:**
- Create: `lib/tests/qaSkillDocumentationSupport.mjs`
- Create: `lib/tests/qaSkillDocumentationBenchmark.test.mjs`
- Create: `skills/qa-plan-orchestrator/docs/BENCHMARKS.md`
- Create: `skills/qa-plan-orchestrator/docs/benchmark-map.html`

**Interfaces:**
- Consumes: the eight directories under `skills/qa-plan-orchestrator/benchmarks/`, package scripts, suite-local READMEs, reports, baselines, replay records, and milestone register.
- Produces: canonical status/evidence text consumed by the lifecycle guide and enhancement report; HTML nodes with `data-suite` and `data-status` attributes consumed by the documentation contract.

- [ ] **Step 1: Add the failing benchmark-document contract**

Create `lib/tests/qaSkillDocumentationSupport.mjs`:

```js
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const fromRoot = (...parts) => resolve(repoRoot, ...parts)
export const read = (...parts) => readFileSync(fromRoot(...parts), 'utf8')
export const parseHtml = (...parts) => new JSDOM(read(...parts)).window.document
export const suiteNames = [
  'capability-acquisition',
  'capability-article',
  'defect-recall',
  'execution-contract-shadow',
  'feature-decision',
  'phase2_5-integration',
  'qa-plan-v2',
  'sibling-retrieval',
]
export const validStatuses = new Set([
  'GREEN · current',
  'GREEN · approval pending',
  'RED · known',
  'RED · unexpected',
  'STALE',
  'BLOCKED',
  'UNKNOWN',
  'INCOMPLETE',
])
```

Create `lib/tests/qaSkillDocumentationBenchmark.test.mjs`:

```js
import { describe, expect, it } from 'vitest'
import { parseHtml, read, suiteNames, validStatuses } from './qaSkillDocumentationSupport.mjs'

describe('QA skill benchmark documentation', () => {
  it('documents every orchestrator benchmark suite with evidence fields', () => {
    const manual = read('skills', 'qa-plan-orchestrator', 'docs', 'BENCHMARKS.md')
    for (const suite of suiteNames) expect(manual).toContain(`\`${suite}\``)
    for (const field of [
      'command',
      'prerequisite_check',
      'started_at',
      'finished_at',
      'exit_code',
      'revision',
      'worktree_state',
      'input_tree_sha256',
      'report_path',
      'report_sha256',
      'freshness_check',
      'status',
      'blocker_or_next_action',
    ]) expect(manual).toContain(field)
  })

  it('maps each suite exactly once with a valid status', () => {
    const document = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'benchmark-map.html')
    const nodes = [...document.querySelectorAll('[data-suite]')]
    expect(nodes.map((node) => node.dataset.suite).sort()).toEqual([...suiteNames].sort())
    for (const node of nodes) expect(validStatuses.has(node.dataset.status)).toBe(true)
    expect(document.querySelector('#report-container')).not.toBeNull()
    expect(document.querySelector('.toolbar')).not.toBeNull()
  })
})
```

- [ ] **Step 2: Run the contract and verify red**

Run:

```bash
npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs
```

Expected: FAIL because `BENCHMARKS.md` and `benchmark-map.html` do not exist.

- [ ] **Step 3: Record the benchmark evidence identity**

Run and record:

```bash
git rev-parse HEAD
git status --porcelain=v1
```

For each suite, build a sorted manifest of runner, imported production files, fixtures,
cases, baseline/replay/digest inputs, and SHA-256 values; hash that manifest as
`input_tree_sha256`. Record the exact prerequisite check, start/end timestamps, exit code,
report path, and report digest.

- [ ] **Step 4: Run deterministic suites without changing their gates**

Run each command separately and preserve its real exit code:

```bash
npm run eval:capability-acquisition
npm run eval:capability-article
npm run eval:defect-recall
npm run eval:execution-contract-shadow
npm run eval:feature-decision
npm run eval:phase2_5-integration
npm run eval:sibling-retrieval
npm run check:fixtures
```

Expected: every result is recorded honestly. A documented baseline red remains
`RED · known`; a new failure is `RED · unexpected`; a freshness failure is `STALE`.

- [ ] **Step 5: Classify the qa-plan-v2 LLM evaluation**

Check its runtime/session prerequisites without exposing secrets. If available, run:

```bash
SUBAGENT_RUNTIME=claude npm run eval
```

If unavailable, do not fabricate timestamps or an exit code: use `not_run`, record the
prerequisite result, and classify it `BLOCKED`. Preserve any fixture-freshness result from
Step 4 separately.

- [ ] **Step 6: Write the benchmark operator manual**

Create `skills/qa-plan-orchestrator/docs/BENCHMARKS.md` with these exact top-level sections:

```markdown
# qa-plan-orchestrator Benchmark Operator Manual
## Read This First
## Status Vocabulary and Precedence
## Benchmark Ladder
## Current Status at a Glance
## capability-acquisition
## capability-article
## defect-recall
## execution-contract-shadow
## feature-decision
## phase2_5-integration
## qa-plan-v2
## sibling-retrieval
## Cross-Suite Caveats
## What to Do Next
## Evidence Sources
```

Each suite section must contain the thirteen evidence fields from the test, purpose,
production coverage, dependency class, usage, duration, exit semantics, freshness rule,
latest result, caveats, and next action. Quote existing incomplete behavior as evidence and
label it `INCOMPLETE`; leave no unfinished authoring marker.

- [ ] **Step 7: Build the benchmark ladder map**

Create `skills/qa-plan-orchestrator/docs/benchmark-map.html` using the architecture diagram
template. Include:

- `id="report-container"`, `.toolbar`, `.toolbar-actions`, `.toolbar-toggle`;
- the pinned html2canvas 1.4.1 and jsPDF 2.5.2 scripts with unchanged integrity hashes;
- one node per suite using the literal directory/status values, for example
  `data-suite="capability-acquisition"` and `data-status="GREEN · current"`;
- four columns: deterministic offline, frozen replay, LLM-backed, live/human;
- prerequisite arrows, status legend, evidence-as-of revision/time;
- links to `BENCHMARKS.md` and only the suite READMEs that exist.

- [ ] **Step 8: Run the benchmark-document contract and verify green**

Run:

```bash
npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs
```

Expected: 2 tests pass.

- [ ] **Step 9: Commit the benchmark documentation**

```bash
git add lib/tests/qaSkillDocumentationSupport.mjs lib/tests/qaSkillDocumentationBenchmark.test.mjs skills/qa-plan-orchestrator/docs/BENCHMARKS.md skills/qa-plan-orchestrator/docs/benchmark-map.html
git commit -m "docs(qa-plan-orchestrator): add benchmark operator guide"
```

---

### Task 2: Canonical Lifecycle Guide

**Files:**
- Create: `docs/qa-plan-testing-lifecycle.md`
- Create: `lib/tests/qaSkillDocumentationLifecycle.test.mjs`

**Interfaces:**
- Consumes: the three SKILL files, current CLI references, benchmark manual, and approved design.
- Produces: canonical terminology and decision rules consumed by all three SKILL files and the enhancement report.

- [ ] **Step 1: Add a failing lifecycle-guide contract**

Create `lib/tests/qaSkillDocumentationLifecycle.test.mjs`:

```js
import { expect, it } from 'vitest'
import { read } from './qaSkillDocumentationSupport.mjs'

it('provides the canonical lifecycle decisions and artifact boundaries', () => {
  const guide = read('docs', 'qa-plan-testing-lifecycle.md')
  for (const heading of [
    '# QA Planning to Browser Testing: Start Here',
    '## Mental Model',
    '## Which Skill Should I Run?',
    '## Happy Path',
    '## Artifact Boundaries',
    '## Resume, Repair, or Regenerate?',
    '## BCIN-8194 Worked Recovery Example',
    '## Common Failure States',
    '## Further Reading',
  ]) expect(guide).toContain(heading)
  for (const skill of ['qa-plan-orchestrator', 'qa-plan-gap-miner', 'qa-browser-test']) {
    expect(guide).toContain(skill)
  }
})
```

- [ ] **Step 2: Run the test and verify red**

Run `npx vitest run lib/tests/qaSkillDocumentationLifecycle.test.mjs`.

Expected: the new lifecycle test fails because the guide does not exist.

- [ ] **Step 3: Write the lifecycle guide**

Create the required headings and include:

- one-sentence ownership for each skill;
- a decision table covering create, refine, compare, mine, resume, and regenerate;
- commands copied from current SKILL/CLI references;
- explicit source-plan, frozen-contract, progress, objects, attempts/results, and knowledge
  boundaries;
- the BCIN-8194 identity-preserving recommendation and halt conditions from the spec;
- links to all six skill diagrams, `BENCHMARKS.md`, `benchmark-map.html`, and the recent
  enhancement report.

- [ ] **Step 4: Run the contract and verify green**

Run `npx vitest run lib/tests/qaSkillDocumentationLifecycle.test.mjs`.

Expected: 1 test passes.

- [ ] **Step 5: Commit the lifecycle guide**

```bash
git add docs/qa-plan-testing-lifecycle.md lib/tests/qaSkillDocumentationLifecycle.test.mjs
git commit -m "docs: add QA planning and browser testing lifecycle guide"
```

---

### Task 3: Orchestrator Overview and Coverage Zoom-In

**Files:**
- Modify: `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`
- Create: `skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html`
- Create: `lib/tests/qaSkillDocumentationDiagrams.test.mjs`

**Interfaces:**
- Consumes: current `SKILL.md`, phase descriptions, coverage-spine, exhaustive draft,
  compression, review/refine, capability, and execution-contract modules.
- Produces: onboarding overview plus technical coverage flow linked by the lifecycle guide.

- [ ] **Step 1: Add failing orchestrator diagram checks**

Create `lib/tests/qaSkillDocumentationDiagrams.test.mjs`:

```js
import { expect, it } from 'vitest'
import { parseHtml } from './qaSkillDocumentationSupport.mjs'

it('documents the current orchestrator overview and coverage flow', () => {
  const overview = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'qa-plan-orchestrator-workflow.html')
  const zoom = parseHtml('skills', 'qa-plan-orchestrator', 'docs', 'coverage-to-final-plan.html')
  for (const marker of ['Phase 2.5', 'Coverage Spine', 'Exhaustive', 'Compression', 'Execution Contract v3']) {
    expect(overview.body.textContent).toContain(marker)
  }
  for (const marker of ['Evidence', 'Operator Overrides', 'Phase 4a', 'Phase 4b', 'Spine Preservation', 'qa_execution_contract.json']) {
    expect(zoom.body.textContent).toContain(marker)
  }
  for (const document of [overview, zoom]) {
    expect(document.querySelector('#report-container')).not.toBeNull()
    expect(document.querySelector('.toolbar')).not.toBeNull()
  }
})
```

- [ ] **Step 2: Run the test and verify red**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: FAIL because the zoom-in file is missing and the overview lacks current markers.

- [ ] **Step 3: Update the overview**

Preserve its onboarding density while adding current capability routing, spine resolution,
exhaustive Phase 4a/4b generation, compression, review/refactor loops, refine, and v3
sidecar production. Add audience, inputs, outputs, resume boundary, immutable artifacts,
human gates, evidence date, legend, and a link to the zoom-in.

- [ ] **Step 4: Create the technical zoom-in**

Build a top-to-bottom SVG flow:

`Evidence → Capability Routing → Coverage Spine → Exhaustive 4a/4b → Compression →
XF Audit → 5a/5b Review/Refactor → Phase 6 Spine/Quality Gates → Phase 7 Final Plan +
qa_execution_contract.json`.

Show operator overrides and feedback as dashed side paths; use red only for typed halt,
stale, or gate-failure paths.

- [ ] **Step 5: Run the contract and verify green**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: 1 test passes.

- [ ] **Step 6: Commit the orchestrator diagrams**

```bash
git add skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html lib/tests/qaSkillDocumentationDiagrams.test.mjs
git commit -m "docs(qa-plan-orchestrator): refresh workflow diagrams"
```

---

### Task 4: Gap-Miner Overview and Learning Loop

**Files:**
- Create: `skills/qa-plan-gap-miner/docs/workflow-diagram.html`
- Create: `skills/qa-plan-gap-miner/docs/learning-loop.html`
- Modify: `lib/tests/qaSkillDocumentationDiagrams.test.mjs`

**Interfaces:**
- Consumes: gap-miner SKILL, runner, mode-specific manifests, transformers, verdict logic,
  boundary proposals, and reviewer/publication contract.
- Produces: the missing overview and learning-loop flow linked by the lifecycle guide.

- [ ] **Step 1: Add failing gap-miner diagram checks**

```js
it('documents both gap-miner modes and the human publication boundary', () => {
  const overview = parseHtml('skills', 'qa-plan-gap-miner', 'docs', 'workflow-diagram.html')
  const learning = parseHtml('skills', 'qa-plan-gap-miner', 'docs', 'learning-loop.html')
  for (const marker of ['plan-vs-defects', 'plan-vs-plan', 'Phase 0', 'Phase 1', 'Phase 2']) {
    expect(overview.body.textContent).toContain(marker)
  }
  for (const marker of ['gap_findings.json', 'boundary_class_proposals.json', 'Draft XF Article', 'Human Review', 'Published Knowledge']) {
    expect(learning.body.textContent).toContain(marker)
  }
})
```

- [ ] **Step 2: Run the test and verify red**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: FAIL because both diagram files are missing.

- [ ] **Step 3: Create the overview**

Show the two-mode split and shared three-phase shape. Include exact inputs/outputs,
subagent manifest pause/resume, deterministic transform, output directories, refusal
states, evidence date, legend, and zoom-in link.

- [ ] **Step 4: Create the learning-loop zoom-in**

Show:

`Plan + Defects → qa-gap-analyzer → findings/proposals → deterministic verdict transform →
draft XF article → five-question human review → accepted/rejected reason → published
knowledge → future orchestrator retrieval`.

Add the plan-vs-plan report branch and red failure paths for missing/malformed subagent
output. Make the “automation never publishes” boundary visually explicit.

- [ ] **Step 5: Run the contract and verify green**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: 2 tests pass.

- [ ] **Step 6: Commit the gap-miner diagrams**

```bash
git add skills/qa-plan-gap-miner/docs/workflow-diagram.html skills/qa-plan-gap-miner/docs/learning-loop.html lib/tests/qaSkillDocumentationDiagrams.test.mjs
git commit -m "docs(qa-plan-gap-miner): add workflow and learning diagrams"
```

---

### Task 5: Browser-Test Overview, Execution, and Recovery

**Files:**
- Modify: `skills/qa-browser-test/docs/workflow-diagram.html`
- Create: `skills/qa-browser-test/docs/execution-and-recovery.html`
- Modify: `lib/tests/qaSkillDocumentationDiagrams.test.mjs`

**Interfaces:**
- Consumes: current v2/v3 contract, canonical stores, component readiness, batch, lane,
  scratch, scheduler, commit, retry, and report modules plus read-only BCIN evidence.
- Produces: current overview and an identity-preserving recovery decision tree.

- [ ] **Step 1: Add failing browser-test diagram checks**

```js
it('documents browser execution contracts and recovery invariants', () => {
  const overview = parseHtml('skills', 'qa-browser-test', 'docs', 'workflow-diagram.html')
  const recovery = parseHtml('skills', 'qa-browser-test', 'docs', 'execution-and-recovery.html')
  for (const marker of ['Coverage Contract v2', 'Coverage Contract v3', 'Component Readiness', 'prep-batch', 'dispatch-batch', 'commit-batch']) {
    expect(overview.body.textContent).toContain(marker)
  }
  for (const marker of ['Frozen Identity', 'Lane Authentication', 'Attempt Scratch', 'stale_generation', 'BCIN-8194', 'Create a New Run']) {
    expect(recovery.body.textContent).toContain(marker)
  }
})
```

- [ ] **Step 2: Run the test and verify red**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: FAIL because the zoom-in is missing and the overview lacks current batch/v3 markers.

- [ ] **Step 3: Refresh the overview**

Update the existing phases with:

- v2 sharded progress and v3 direct contract projection;
- digest-bound approval;
- component-level object readiness;
- prep/auth/dispatch/commit batch lifecycle;
- serial fallback and scratch isolation;
- strict result aggregation and feedback output;
- audience, inputs/outputs, gates, resume point, immutable artifacts, evidence date, legend.

- [ ] **Step 4: Create the execution/recovery zoom-in**

Build:

`Source Plan → Frozen v2/v3 Identity → Eligibility → Component Gate → prep-batch →
serialized lane auth → dispatch-batch → isolated attempt → commit-batch → reconcile →
retry/finalize`.

Add typed branches for dependency/fixture block, `missing_result`, `invalid_result`,
`stale_generation`, retry exhaustion, manifest drift, stale approval, and new-run-required.
Include the BCIN-8194 invariant panel: 107 source scenarios, 305 units, 283 browser units,
22 unsupported units, 147 checks, nine shards, zero results, and 283 setup placeholders,
with evidence-as-of labeling and no claim that the mutable run was repaired.

- [ ] **Step 5: Run the contract and verify green**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: 3 tests pass.

- [ ] **Step 6: Commit the browser-test diagrams**

```bash
git add skills/qa-browser-test/docs/workflow-diagram.html skills/qa-browser-test/docs/execution-and-recovery.html lib/tests/qaSkillDocumentationDiagrams.test.mjs
git commit -m "docs(qa-browser-test): refresh execution and recovery diagrams"
```

---

### Task 6: Two-Week Enhancement HTML Report

**Files:**
- Create: `docs/recent-qa-skill-enhancements.html`
- Modify: `lib/tests/qaSkillDocumentationDiagrams.test.mjs`

**Interfaces:**
- Consumes: Git commits selected by `%cI` from 2026-07-10T00:00:00+08:00 through
  2026-07-24T23:59:59+08:00, benchmark evidence, lifecycle terminology, and BCIN evidence.
- Produces: an executive visual summary linked from the lifecycle guide.

- [ ] **Step 1: Add the failing report contract**

```js
it('summarizes the two-week enhancement window with evidence and next work', () => {
  const report = parseHtml('docs', 'recent-qa-skill-enhancements.html')
  for (const marker of [
    '2026-07-10',
    '2026-07-24',
    'Executive Summary',
    'Capability Timeline',
    'Before and After',
    'Benchmark Health',
    'BCIN-8194 Recovery',
    'Latent Issues',
    'Immediate Next Work',
    'Later Improvements',
    'Evidence Sources',
  ]) expect(report.body.textContent).toContain(marker)
  expect(report.querySelector('#report-container')).not.toBeNull()
  expect(report.querySelector('.toolbar')).not.toBeNull()
})
```

- [ ] **Step 2: Run the test and verify red**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: FAIL because the report does not exist.

- [ ] **Step 3: Select and classify Git history**

Use commit timestamps and exclude merges from enhancement counts:

```bash
git log --since='2026-07-10T00:00:00+08:00' --until='2026-07-24T23:59:59+08:00' --date=iso-strict --pretty=format:'%H%x09%cI%x09%P%x09%s' -- skills/qa-plan-orchestrator skills/qa-plan-gap-miner skills/qa-browser-test
```

Group non-merge commits by capability. Count cross-skill commits once in aggregate. Track
documentation-only work separately. Include shared files only under the design’s import or
same-commit evidence rule.

- [ ] **Step 4: Build the report**

Create a self-contained architecture-style HTML page with:

- executive metric cards;
- capability timeline;
- before/after flow;
- per-skill enhancement panels;
- cross-skill contract map;
- benchmark dashboard using the manual’s exact statuses;
- BCIN-8194 recovery decision;
- evidence-backed latent issues;
- immediate and later improvements;
- evidence revision/time and links to lifecycle/benchmark docs;
- pinned export toolbar.

- [ ] **Step 5: Run the contract and verify green**

Run `npx vitest run lib/tests/qaSkillDocumentationDiagrams.test.mjs`.

Expected: 4 tests pass.

- [ ] **Step 6: Commit the report**

```bash
git add docs/recent-qa-skill-enhancements.html lib/tests/qaSkillDocumentationDiagrams.test.mjs
git commit -m "docs: summarize recent QA skill enhancements"
```

---

### Task 7: Skill Entry Links and Local-Link Contract

**Files:**
- Modify: `skills/qa-plan-orchestrator/SKILL.md`
- Modify: `skills/qa-plan-gap-miner/SKILL.md`
- Modify: `skills/qa-browser-test/SKILL.md`
- Create: `lib/tests/qaSkillDocumentationLinks.test.mjs`

**Interfaces:**
- Consumes: every document produced by Tasks 1–6.
- Produces: discoverable rookie entry points and a repository-relative link invariant.

- [ ] **Step 1: Add failing SKILL-link and local-link checks**

Create `lib/tests/qaSkillDocumentationLinks.test.mjs` with pure target extraction and path
resolution:

```js
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromRoot, read } from './qaSkillDocumentationSupport.mjs'

const markdownFiles = [
  'docs/qa-plan-testing-lifecycle.md',
  'skills/qa-plan-orchestrator/SKILL.md',
  'skills/qa-plan-orchestrator/docs/BENCHMARKS.md',
  'skills/qa-plan-gap-miner/SKILL.md',
  'skills/qa-browser-test/SKILL.md',
]
const htmlFiles = [
  'docs/recent-qa-skill-enhancements.html',
  'skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html',
  'skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html',
  'skills/qa-plan-orchestrator/docs/benchmark-map.html',
  'skills/qa-plan-gap-miner/docs/workflow-diagram.html',
  'skills/qa-plan-gap-miner/docs/learning-loop.html',
  'skills/qa-browser-test/docs/workflow-diagram.html',
  'skills/qa-browser-test/docs/execution-and-recovery.html',
]

const isLocal = (target) => (
  target &&
  !target.startsWith('#') &&
  !/^(?:https?:|mailto:|javascript:)/i.test(target)
)
const normalizedTarget = (target) => decodeURIComponent(
  target.split('#')[0].replace(/^<|>$/g, ''),
)
const markdownTargets = (text) => (
  [...text.matchAll(/\[[^\]]*]\(([^)]+)\)/g)].map((match) => match[1])
)
const htmlTargets = (text) => (
  [...text.matchAll(/\bhref=["']([^"']+)["']/gi)].map((match) => match[1])
)
const missingTargets = (file, targets) => targets
  .filter(isLocal)
  .map(normalizedTarget)
  .map((target) => resolve(dirname(fromRoot(file)), target))
  .filter((target) => !existsSync(target))

describe('QA skill documentation links', () => {
  it('links every skill to the canonical and skill-specific guides', () => {
    const expected = {
      'skills/qa-plan-orchestrator/SKILL.md': [
        '../../docs/qa-plan-testing-lifecycle.md',
        'docs/qa-plan-orchestrator-workflow.html',
        'docs/coverage-to-final-plan.html',
        'docs/BENCHMARKS.md',
        'docs/benchmark-map.html',
      ],
      'skills/qa-plan-gap-miner/SKILL.md': [
        '../../docs/qa-plan-testing-lifecycle.md',
        'docs/workflow-diagram.html',
        'docs/learning-loop.html',
      ],
      'skills/qa-browser-test/SKILL.md': [
        '../../docs/qa-plan-testing-lifecycle.md',
        'docs/workflow-diagram.html',
        'docs/execution-and-recovery.html',
      ],
    }
    for (const [file, targets] of Object.entries(expected)) {
      const text = read(...file.split('/'))
      for (const target of targets) expect(text).toContain(`](${target})`)
    }
  })

  it('resolves every local Markdown and HTML target', () => {
    const missing = [
      ...markdownFiles.flatMap((file) => (
        missingTargets(file, markdownTargets(read(...file.split('/'))))
      )),
      ...htmlFiles.flatMap((file) => (
        missingTargets(file, htmlTargets(read(...file.split('/'))))
      )),
    ]
    expect(missing).toEqual([])
  })
})
```

- [ ] **Step 2: Run the test and verify red**

Run `npx vitest run lib/tests/qaSkillDocumentationLinks.test.mjs`.

Expected: FAIL because the SKILL links are not present.

- [ ] **Step 3: Add a concise documentation block to each SKILL**

Place a `## Documentation` block near each skill overview. Keep frontmatter and `command:`
byte-identical. Link with correct paths:

- lifecycle guide;
- matching overview;
- matching technical zoom-in;
- benchmark manual/map for orchestrator only.

- [ ] **Step 4: Run the documentation contract and verify green**

Run `npx vitest run lib/tests/qaSkillDocumentationLinks.test.mjs`.

Expected: all link tests pass with no broken local target.

- [ ] **Step 5: Commit the entry links**

```bash
git add skills/qa-plan-orchestrator/SKILL.md skills/qa-plan-gap-miner/SKILL.md skills/qa-browser-test/SKILL.md lib/tests/qaSkillDocumentationLinks.test.mjs
git commit -m "docs: link QA skills to canonical guides"
```

---

### Task 8: Visual, Repository, and Final Evidence Validation

**Files:**
- Modify only files found defective by the validation steps above.
- Create or refresh without committing: `HANDOFF.md`

**Interfaces:**
- Consumes: all documentation artifacts and tests.
- Produces: verified final diff and an evidence-backed handoff.

- [ ] **Step 1: Run targeted documentation tests**

Run:

```bash
npx vitest run \
  lib/tests/qaSkillDocumentationBenchmark.test.mjs \
  lib/tests/qaSkillDocumentationLifecycle.test.mjs \
  lib/tests/qaSkillDocumentationDiagrams.test.mjs \
  lib/tests/qaSkillDocumentationLinks.test.mjs
```

Expected: all tests pass.

- [ ] **Step 2: Scan for unfinished authoring and secret-like content**

Search the changed documentation for unfinished authoring markers and secret-bearing
patterns. Evidence-backed prose describing an existing incomplete implementation is allowed
only when explicitly labeled `INCOMPLETE`.

Expected: no unfinished authoring, passwords, webhook URLs, bearer tokens, or raw credentials.

- [ ] **Step 3: Inspect every HTML at three viewports**

Open all eight changed/created HTML files at:

- 1440×900;
- 1024×768;
- 390×844.

For every page verify:

- no clipped/overlapping text or horizontal overflow;
- arrows render behind opaque nodes;
- legends are outside group boundaries;
- toolbar toggle exposes Copy, PNG, and PDF controls;
- no browser-console exception;
- print media hides the toolbar.

Expected: all checks pass. Browser-context restrictions on clipboard/download may be
recorded, but missing handlers or controls are blocking.

- [ ] **Step 4: Run benchmark link validation**

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/benchmarksLinkCheck.test.mjs
```

Expected: PASS.

- [ ] **Step 5: Run the full repository suite**

Run:

```bash
npm test
```

Expected: the only allowed failure is the baseline
`skills/strategy-knowledge/scripts/test/compile/knowledgeInjector.defaultPaths.test.mjs`
false-positive that rejects the valid repository path because `qa-skills/output` contains
the substring `skills/output`. The pre-implementation baseline was 12,290 passed, one
failed, one skipped; isolation and all 85 Bash tests passed. Any other failure blocks
completion.

- [ ] **Step 6: Check diff hygiene**

Run:

```bash
git diff --check
git status --short
git diff --stat 33dfe483..HEAD
```

Expected: no whitespace errors; only planned docs/test files and gitignored benchmark reports
changed; no runtime, fixture, baseline, raw output, or secret file is staged.

- [ ] **Step 7: Commit validation fixes if needed**

If validation required edits:

```bash
git add docs/qa-plan-testing-lifecycle.md docs/recent-qa-skill-enhancements.html \
  skills/qa-plan-orchestrator/docs skills/qa-plan-gap-miner/docs \
  skills/qa-browser-test/docs skills/qa-plan-orchestrator/SKILL.md \
  skills/qa-plan-gap-miner/SKILL.md skills/qa-browser-test/SKILL.md \
  lib/tests/qaSkillDocumentationSupport.mjs \
  lib/tests/qaSkillDocumentationBenchmark.test.mjs \
  lib/tests/qaSkillDocumentationLifecycle.test.mjs \
  lib/tests/qaSkillDocumentationDiagrams.test.mjs \
  lib/tests/qaSkillDocumentationLinks.test.mjs
git commit -m "docs: validate QA skill documentation"
```

If no edit was required, do not create an empty commit.

- [ ] **Step 8: Write the operational handoff**

Resolve the current worktree root with:

```bash
git -C /Users/xuyin/.codex/worktrees/598a/qa-skills rev-parse --show-toplevel
```

Create or refresh `HANDOFF.md` at that returned root using the handoff skill’s Goal,
Branch + PR, Environment & ports, Done, Remaining, Deviations, Gotchas, and Next command
sections. Record the exact baseline failure above, its command/output summary, and that the
user explicitly instructed us not to fix it. Record all other validation and benchmark
results. Do not commit `HANDOFF.md`.

- [ ] **Step 9: Prepare the final response**

Report:

- links to the lifecycle guide, benchmark manual/map, six skill diagrams, and HTML report;
- benchmark evidence/status table and report paths;
- BCIN-8194 recommendation and exact halt conditions;
- latent issues with evidence;
- test commands and outcomes;
- commits created;
- any external prerequisite classified `BLOCKED`.
