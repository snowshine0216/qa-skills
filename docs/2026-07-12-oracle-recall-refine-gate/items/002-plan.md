# Item 002 — Rubric v3 + Calibration Pinning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore a certifiable golden-oracle recall number by bumping the judge rubric to v3 (three crediting rules) and pinning calibration replay to a frozen plan-snapshot judged as a separate invocation over all labeled rows including the injected negative control.

**Architecture:** The trust gate stops deriving `untrusted` from the main-recall verdicts. Instead `scoreGoldenOracle` builds a *second* manifest — one request per pinned `goldens/<KEY>.plan-snapshot.md` — judged over ALL calibration labels (feature set + a rubric-level rule-3 certification set, including the fictional negative control), and computes `untrusted` from agreement over the union of returned verdicts vs the union of labels. The main recall manifest is unchanged (current plan × the 96 real golden leaves only). Rubric v3 loosens *matching* (not identity) so the judge's crediting rules match the human labeling basis.

**Tech Stack:** Node 22+ ESM, vitest 3.x. All files under `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/`.

## Global Constraints

- **Test runner is vitest, run from REPO ROOT** `/Users/xuyin/Documents/Repository/qa-skills` — `npx vitest run skills/qa-plan-orchestrator/…`. Never `cd` into the skill first: the skill-local cwd false-fails the subprocess smoke tests (they compute `SKILL_ROOT` themselves).
- **No BCIN-8337 hard-coding in code.** The replay is keyed to *calibration sets that declare a `plan_snapshot`* (loaded by `featureId`) and to the *rubric-level rule-3 certification fixture* (loaded as a constant) — never to the string `BCIN-8337`.
- **Version single-source-of-truth is the rubric's Output-block JSON literal**, read by `extractRubricVersion` via regex `/"rubric_version":\s*"([^"]+)"/` (first match). The heading `— v3` is cosmetic (AC 1 asserts both). Calibration fixtures' `rubric_version` must equal it (`v3`).
- **Union leaf keys must be globally unique** across the BCIN-8337 set + the rule-3 set (the `judgeAgreement` `Map` is keyed by leaf). Guaranteed by fixture authorship; asserted by a test.
- **Pending/stub semantics preserved.** `LLM_GRADER_BRIDGE=stub` or an absent replay result ⇒ `calibration` and `untrusted` stay `null`.
- **Labels are human ground truth.** The ONLY label change is the operator-approved `multi-form` covered→missed amendment (AC 7). The `leaf` string is unchanged.
- **The LIVE ≥90% replay with a real judge (AC 14) is a SEPARATE acceptance step** (`/verify` phase / operator step), NOT a CI unit test. See Task 6.

## File Structure

**Modify:**
- `benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` — rubric v2 → v3 (3 rules + version literal + heading).
- `benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json` — `rubric_version` v3, add `plan_snapshot`, flip `multi-form` covered→missed + reconciliation, repoint stale `note`.
- `benchmarks/qa-plan-v2/lib/goldenOracle.mjs` — add replay builder/loaders/scorer; rewire `scoreGoldenOracle` to source calibration from the replay.
- `benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs` — v2→v3 expectations; rewrite the 2 calibration tests onto the replay path; add AC 11/12/plan-drift integration tests.
- `benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs` — v2→v3; missed 14→15; add plan_snapshot / multi-form / snapshot spot-check / AC 13 tests.

**Create:**
- `benchmarks/qa-plan-v2/goldens/BCIN-8337.plan-snapshot.md` — byte-identical copy of the 60667 B baseline.
- `benchmarks/qa-plan-v2/goldens/rubric-rule3.plan-snapshot.md` — hand-written rule-3 mini plan.
- `benchmarks/qa-plan-v2/goldens/rubric-rule3.calibration.json` — 5 rule-3 labels, `plan_snapshot` → the mini plan.
- `benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs` — rubric v3 content + version test.
- `benchmarks/qa-plan-v2/test/goldenOracle.rule3Fixture.test.mjs` — rule-3 fixture + union-uniqueness test.
- `benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs` — replay-manifest builder + loader tests.

**Untouched:** `goldenOracle.recall.test.mjs`, `goldenOracle.test.mjs` (their `'v2'` literals are self-seeded — pass `rubricVersion: 'v2'` into `buildRecallManifest`, or assert on a fabricated result — never touch the rubric file; they stay green at v3, per grill Q4). `goldens/BCIN-8337.xmind` and the 96-leaf universe (non-goal). `CONTEXT.md` / ADR 0017 (already written by the grill session).

---

**Baseline anchor (run once before starting):**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs
```
Expected: all 4 files PASS at rubric v2. This is the green baseline every task must preserve.

---

### Task 1: Rubric v3 (three rules + version bump, both places)

Bumps the rubric and the calibration `rubric_version` together so the cross-check `out.rubric_version === realCalibrationSet().rubric_version` holds at every commit. The `multi-form` flip and `plan_snapshot` come in Task 2.

**Files:**
- Create: `benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs`
- Modify: `benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`
- Modify: `benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json:2`
- Modify: `benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs` (v2→v3 expectations)
- Modify: `benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs` (v2→v3)

**Interfaces:**
- Consumes: `extractRubricVersion(template)` (existing export, `lib/goldenOracle.mjs:166`).
- Produces: rubric file whose Output-block literal `"rubric_version": "v3"` makes `extractRubricVersion` return `"v3"`; the three verbatim crediting rules; the `path_variant` schema field.

- [ ] **Step 1: Write the failing rubric-content test**

Create `benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractRubricVersion } from '../lib/goldenOracle.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = join(__dirname, '..', 'perPhase', 'graderPrompts', 'goldenOracle.md')

describe('golden-oracle rubric v3', () => {
  const rubric = readFileSync(RUBRIC_PATH, 'utf8')

  it('bumps the Output-block version literal to v3 (extractRubricVersion source of truth)', () => {
    expect(extractRubricVersion(rubric)).toBe('v3')
  })

  it('bumps the heading to v3', () => {
    expect(rubric).toMatch(/# Golden-oracle judge rubric — v3/)
  })

  it('rule 1 — mandatory verdict, verbatim', () => {
    expect(rubric).toContain('Emit exactly one verdict for EVERY GOLDEN_LEAVES entry.')
    expect(rubric).toContain('never skip, never drop, never merge entries.')
  })

  it('rule 2 — binding-constraint ancestor-path rule (name-based, depth-agnostic, path_variant)', () => {
    expect(rubric).toContain('by name, at any depth')
    expect(rubric).toContain('"path_variant": true')
    expect(rubric).toContain('only *matching* is loosened')
  })

  it('rule 3 — declaration-credit rule with BOTH grammars embedded verbatim', () => {
    expect(rubric).toContain('- Applies to: <token>/<mode>; …')
    expect(rubric).toContain('- Iterates: <dimension-id> = <value>; <value>; …')
    expect(rubric).toContain('steps instruct executing the')
    expect(rubric).toContain('steps never iterate is NOT')
  })
})
```

- [ ] **Step 2: Run it — expect FAIL**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs
```
Expected: FAIL (rubric still at v2; the rule phrases are absent).

- [ ] **Step 3: Overwrite the rubric with the v3 content**

Replace the ENTIRE contents of `benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` with (note: the ellipsis is the U+2026 character `…`, and `{{golden_leaves}}`/`{{artifact_content}}`/`{{dup_candidates}}` placeholders are preserved exactly):

```markdown
# Golden-oracle judge rubric — v3

You are grading a generated QA plan against a human golden xmind. Temperature 0.
Return STRICT JSON only.

## Inputs
- GOLDEN_LEAVES: {{golden_leaves}} — each entry is a PATH-QUALIFIED string
  ("Parent > … > Leaf", joined from the xmind's ancestor branches down to the
  terminal leaf). Path-qualified identity is retained for DISTINCTNESS — two
  entries that share a trailing segment but have different ancestor paths (e.g.
  "Sort Rows > metric data type > Integer" vs "Sort Columns > Sort by metric >
  metric data type > Integer") are DISTINCT leaves and must be judged separately.
  Converter decoration such as a trailing "[S]"/"[F]" marker is part of the exact
  rendered string, not commentary — match it byte-for-byte, do not strip it.
- PLAN: {{artifact_content}}
- DUP_CANDIDATES (overlapRatio-prefiltered pairs): {{dup_candidates}}

## Task
1. Spine-dimension recall: for EACH golden leaf, decide `covered` or `missed` by the
   plan, applying the three crediting rules below. `evidence` is REQUIRED and must be
   non-empty for every `covered` verdict — quote the exact scenario title / ledger row /
   declaration line that covers it. A `covered` verdict with empty or missing evidence is
   invalid and will be rejected. For `missed`, evidence is optional (use "").
2. Duplicate rate: for EACH DUP_CANDIDATE pair, decide `duplicate` (same behavior, different
   title) or `distinct`, quoting both titles.

## Crediting rules (apply to every per_leaf verdict)

### Rule 1 — Mandatory verdict
Emit exactly one verdict for EVERY GOLDEN_LEAVES entry. An entry that looks unrelated to
the feature, or for which you find no evidence, is `missed` —
never skip, never drop, never merge entries.

### Rule 2 — Binding-constraint rule for ancestor paths
Ancestor segments are organizational filing by default. An ancestor is a **binding
constraint** only when the golden repeats the same sub-branch **by name, at any depth**,
under two or more sibling ancestors (a true matrix — e.g. `metric data type` under both
`Sort Rows` and `Sort Columns > Sort by metric`; the golden may repeat at misaligned
depths, so the rule is name-based and depth-agnostic): each cell then needs evidence on its
own branch. When a dimension/leaf appears under only one branch, credit equivalent behavior
wherever the plan exercises it, including a sibling axis/path — quote the evidence and set
`"path_variant": true` on that verdict. Path-qualified identity is retained for
*distinctness* (two leaves never collide); only *matching* is loosened.

### Rule 3 — Declaration-credit rule
The plan's scenario declaration lines are evidence. Both declaration grammars are embedded
here verbatim — one dimension per line, `<dimension-id>` and every `<value>` selected
VERBATIM from the run's spine:

    - Applies to: <token>/<mode>; …
    - Iterates: <dimension-id> = <value>; <value>; …

A golden leaf is `covered` when its terminal value (and any binding ancestors) is a declared
member of a scenario's declaration line **and** that scenario's steps instruct executing the
declared members (e.g. a "for each declared value" step). Quote the declaration line plus the
scenario title as evidence. A declaration line on a scenario whose steps never iterate is NOT
evidence — say so and mark `missed`.

## Output
{
  "rubric_version": "v3",
  "per_leaf": [{ "leaf": "…the exact path-qualified GOLDEN_LEAVES string…", "verdict": "covered|missed", "evidence": "…", "path_variant": true }],
  "dup_pairs": [{ "a": "…", "b": "…", "verdict": "duplicate|distinct" }]
}

`path_variant` is OPTIONAL on a `per_leaf` verdict — include it set to `true` only when Rule 2
credits equivalent behavior found on a sibling axis/path; omit it otherwise.
```

- [ ] **Step 4: Bump the calibration fixture version literal**

In `benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json`, edit line 2:
- old: `  "rubric_version": "v2",`
- new: `  "rubric_version": "v3",`

(The `plan_snapshot` key and label flip are Task 2 — do not add them here.)

- [ ] **Step 5: Move the v2→v3 expectations in the two real-artifact tests**

In `benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`, the test titled `has 15-20 hand-labeled rows with rubric_version v2 and a documented basis each`:
- change `expect(calibration.rubric_version).toBe('v2')` → `expect(calibration.rubric_version).toBe('v3')`
- rename the test string `… rubric_version v2 …` → `… rubric_version v3 …`

In `benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`, change every assertion that pins the *derived* rubric version — there are three, all `expect(out.rubric_version).toBe('v2')` / `expect(written.rubric_version).toBe('v2')`:
- line ~68 (`computes mechanical size …`): `toBe('v2')` → `toBe('v3')`
- line ~78 (`omits judge_model_id …`): `toBe('v2')` → `toBe('v3')`
- line ~278 (CLI test `writes eval/golden_oracle_<KEY>.json …`): `expect(written.rubric_version).toBe('v2')` → `toBe('v3')`
- Leave the `rubric_version matches the rubric file and the calibration fixture v-string` test unchanged — it compares equality; both sides are now `v3`.
- Do NOT change the `seedJudgeResult({ rubric_version: 'v2', … })` seeds or the `rubric_version: 'v2'` inside `buildRecallManifest(...)` calls — those are self-seeded judge echoes, not the derived version.

- [ ] **Step 6: Run the affected files — expect PASS**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs
```
Expected: all PASS. (`recall`/`test` files stay green — self-seeded v2.)

- [ ] **Step 7: Commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rubricV3.test.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs
git commit -m "feat(golden-oracle): rubric v3 — mandatory-verdict, binding-constraint, declaration-credit rules"
```

---

### Task 2: Pin the main calibration set to the frozen snapshot

Copies the 76-scenario baseline into `goldens/`, adds the `plan_snapshot` pin, applies the sole operator-approved amendment (`multi-form` covered→missed), and repoints the stale `note`.

**Files:**
- Create: `benchmarks/qa-plan-v2/goldens/BCIN-8337.plan-snapshot.md`
- Modify: `benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json`
- Modify: `benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`

**Interfaces:**
- Produces: `BCIN-8337.plan-snapshot.md` (60667 B); `calibration.json` with `"plan_snapshot": "BCIN-8337.plan-snapshot.md"`, `multi-form` label `missed`, skew 4 covered / 15 missed of 19.

- [ ] **Step 1: Write the failing pin + spot-check tests**

In `benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`, add `existsSync` to the `node:fs` import line (it currently imports only `readFileSync`):

```javascript
import { readFileSync, existsSync } from 'node:fs'
```

Add a `SNAPSHOT_PATH` constant next to `CALIBRATION_PATH` (top of file):

```javascript
const SNAPSHOT_PATH = join(__dirname, '..', 'goldens', 'BCIN-8337.plan-snapshot.md')
```

Inside the `describe('judgeAgreement against the committed BCIN-8337 calibration set', …)` block, add three tests:

```javascript
  it('is pinned to the frozen plan snapshot and versioned v3', () => {
    expect(calibration.rubric_version).toBe('v3')
    expect(calibration.plan_snapshot).toBe('BCIN-8337.plan-snapshot.md')
  })

  it('the pinned plan snapshot exists, is the 60667 B baseline, and its cited 306-310 basis block resolves', () => {
    expect(existsSync(SNAPSHOT_PATH)).toBe(true)
    const snapshot = readFileSync(SNAPSHOT_PATH, 'utf8')
    expect(Buffer.byteLength(snapshot)).toBe(60667)
    // basis fields cite lines 306-310; RPT_AttrColSort_Multi is on line 307
    // (line 306 is the scenario title). slice(305,310) = 1-indexed lines 306-310.
    const block = snapshot.split('\n').slice(305, 310).join('\n')
    expect(block).toContain('RPT_AttrColSort_Multi')
  })

  it('applies the sole operator-approved amendment: multi-form flips covered → missed with a reconciliation clause', () => {
    const row = calibration.labels.find((l) => l.leaf === 'Sort Rows > objects type > attribute > multi-form')
    expect(row.label).toBe('missed')
    expect(row.basis).toContain('Rubric v3 amendment')
  })
```

Update the always-missed discriminative test (`flags untrusted a trivial always-missed judge …`):
- `expect(missedCount).toBe(14)` → `expect(missedCount).toBe(15)`
- `expect(out.agreement).toBeCloseTo(14 / 19, 10)` → `expect(out.agreement).toBeCloseTo(15 / 19, 10)`

- [ ] **Step 2: Run it — expect FAIL**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs
```
Expected: FAIL (snapshot file absent; `plan_snapshot` undefined; `multi-form` still covered; missedCount is 14).

- [ ] **Step 3: Copy the baseline into goldens/ (byte-identical)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
cp output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md \
   skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.plan-snapshot.md
cmp output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md \
    skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.plan-snapshot.md && echo IDENTICAL
wc -c < skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.plan-snapshot.md
```
Expected: `IDENTICAL`, then `60667`.

- [ ] **Step 4: Add the `plan_snapshot` pin to calibration.json**

Edit `benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json`:
- old: `  "rubric_version": "v3",`
- new:
```
  "rubric_version": "v3",
  "plan_snapshot": "BCIN-8337.plan-snapshot.md",
```

- [ ] **Step 5: Flip the multi-form label + append the reconciliation clause**

Two exact edits in `benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json`.

Edit A — the label (anchored on the unique leaf line above it):
- old:
```
      "leaf": "Sort Rows > objects type > attribute > multi-form",
      "label": "covered",
```
- new:
```
      "leaf": "Sort Rows > objects type > attribute > multi-form",
      "label": "missed",
```

Edit B — append the reconciliation clause to that row's `basis` (anchored on its unique tail; keep the trailing `"`):
- old:
```
left unlabeled by this calibration set."
```
- new:
```
left unlabeled by this calibration set. Rubric v3 amendment (item 002, ADR 0017, origin §10 Path rule): this row is amended covered→missed — 'multi-form' also has its own 'Sort Columns > Sort by attr > multi-form' sibling branch, so under rubric rule 2 (name-based, depth-agnostic binding constraint) it is a matrix cell that needs evidence on its OWN row-axis branch; crediting it from the cited column-axis scenario would double-count single-axis coverage of exactly the new-axis capability under test. The leaf string is unchanged; this is the sole operator-approved label amendment."
```

- [ ] **Step 6: Repoint the stale `note` (source-of-truth + skew sentences)**

Two exact edits in the `note` string of `benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json`.

Edit C — source-of-truth pointer:
- old:
```
Labels were derived by hand-checking each leaf against output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md (the trimmed 76-scenario plan -- coverage source of truth), NOT against the unbounded pre-trim draft.
```
- new:
```
Labels were derived by hand-checking each leaf against the pinned plan snapshot goldens/BCIN-8337.plan-snapshot.md (byte-identical to the pre-fix 76-scenario baseline output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md, 60667 B -- the coverage source of truth every 'basis' line number cites), NOT against the unbounded pre-trim draft or the regenerated 56-scenario plan.
```

Edit D — discriminative-power sentence:
- old:
```
Discriminative power: a trivial always-'missed' judge scores ~74% agreement (14/19), still below the 90% trust threshold, so the gate remains discriminative despite the 5-covered/14-missed skew.
```
- new:
```
Discriminative power: a trivial always-'missed' judge scores ~79% agreement (15/19 ≈ 0.789), still below the 90% trust threshold, so the gate remains discriminative despite the 4-covered/15-missed skew (rubric v3 amended the multi-form row covered→missed).
```

- [ ] **Step 7: Verify JSON validity + run the calibration tests — expect PASS**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
node -e "JSON.parse(require('fs').readFileSync('skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json','utf8')); console.log('JSON OK')"
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs
```
Expected: `JSON OK`, then both files PASS (wiring still green — `scoreGoldenOracle` unchanged, the extra `plan_snapshot` key is ignored by the old code path).

- [ ] **Step 8: Commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.plan-snapshot.md \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs
git commit -m "feat(golden-oracle): pin BCIN-8337 calibration to frozen 76-scenario snapshot; amend multi-form covered→missed"
```

---

### Task 3: Rule-3 certification fixture (feature-agnostic)

A second, hand-written mini plan-snapshot + calibration set that certifies rubric Rule 3 independent of any feature (the BCIN-8337 baseline predates the declaration grammar).

**Files:**
- Create: `benchmarks/qa-plan-v2/goldens/rubric-rule3.plan-snapshot.md`
- Create: `benchmarks/qa-plan-v2/goldens/rubric-rule3.calibration.json`
- Create: `benchmarks/qa-plan-v2/test/goldenOracle.rule3Fixture.test.mjs`

**Interfaces:**
- Produces: `rubric-rule3.calibration.json` (`rubric_version: "v3"`, `plan_snapshot: "rubric-rule3.plan-snapshot.md"`, 5 labels — 2 covered / 3 missed). Leaf strings globally distinct from the BCIN-8337 set.

- [ ] **Step 1: Write the failing fixture test**

Create `benchmarks/qa-plan-v2/test/goldenOracle.rule3Fixture.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const GOLDENS_DIR = join(__dirname, '..', 'goldens')
const RULE3_CAL = join(GOLDENS_DIR, 'rubric-rule3.calibration.json')
const RULE3_SNAP = join(GOLDENS_DIR, 'rubric-rule3.plan-snapshot.md')
const BCIN_CAL = join(GOLDENS_DIR, 'BCIN-8337.calibration.json')

describe('rule-3 certification fixture', () => {
  it('the mini snapshot exists and carries both declaration grammars + an iterating step', () => {
    expect(existsSync(RULE3_SNAP)).toBe(true)
    const snap = readFileSync(RULE3_SNAP, 'utf8')
    expect(snap).toContain('- Applies to: Widget-Canvas/authoring')
    expect(snap).toContain('- Iterates: chart-type = Bar; Line; Pie')
    expect(snap).toContain('For each Iterates value')
  })

  it('the calibration set is v3, pins the mini snapshot, and has 5 labels (2 covered / 3 missed)', () => {
    const cal = JSON.parse(readFileSync(RULE3_CAL, 'utf8'))
    expect(cal.rubric_version).toBe('v3')
    expect(cal.plan_snapshot).toBe('rubric-rule3.plan-snapshot.md')
    expect(cal.labels).toHaveLength(5)
    expect(cal.labels.filter((l) => l.label === 'covered')).toHaveLength(2)
    expect(cal.labels.filter((l) => l.label === 'missed')).toHaveLength(3)
  })

  it('rule-3 leaf keys are globally distinct from the BCIN-8337 set (no judgeAgreement Map collision)', () => {
    const rule3 = JSON.parse(readFileSync(RULE3_CAL, 'utf8')).labels.map((l) => l.leaf)
    const bcin = JSON.parse(readFileSync(BCIN_CAL, 'utf8')).labels.map((l) => l.leaf)
    const union = [...rule3, ...bcin]
    expect(new Set(union).size).toBe(union.length)
  })
})
```

- [ ] **Step 2: Run it — expect FAIL**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rule3Fixture.test.mjs
```
Expected: FAIL (fixtures absent).

- [ ] **Step 3: Create the rule-3 mini plan snapshot**

Create `benchmarks/qa-plan-v2/goldens/rubric-rule3.plan-snapshot.md`:

```markdown
# Rule-3 certification mini plan (feature-agnostic)

Hand-written judge-facing fixture that certifies rubric v3 Rule 3 (declaration-credit).
It carries BOTH declaration grammars — `- Applies to:` and `- Iterates:` — across
iterating and non-iterating scenarios. It is tied to no feature xmind (loaded as a
rubric-level constant, ADR 0017).

- Chart Rendering

    * <P1> Every declared chart type renders without error
        - Applies to: Widget-Canvas/authoring
        - Iterates: chart-type = Bar; Line; Pie
            - For each Iterates value, add a widget of that chart type to the canvas and render it
                - The widget renders as the declared chart type with no error banner
    * <P2> The grid-density menu lists its documented options
        - Applies to: Widget-Canvas/authoring
        - Iterates: grid-density = Compact; Comfortable
            - Open the grid-density menu and read the available options once
                - The menu lists the documented density options
    * <P3> The default legend placement is verified
        - Applies to: Widget-Canvas/authoring
        - Add a legend to the default widget and confirm its placement
            - The legend appears in the top-right corner by default
```

- [ ] **Step 4: Create the rule-3 calibration set**

Create `benchmarks/qa-plan-v2/goldens/rubric-rule3.calibration.json`:

```json
{
  "rubric_version": "v3",
  "plan_snapshot": "rubric-rule3.plan-snapshot.md",
  "note": "Feature-agnostic rule-3 certification fixture (ADR 0017, design §3). Certifies rubric v3 Rule 3 (declaration-credit) independent of any feature xmind -- the pinned BCIN-8337 baseline predates the declaration grammar and cannot exercise rule 3. Loaded as a rubric-level constant (NOT by featureId). Leaf strings are globally distinct from the BCIN-8337 calibration set so the judgeAgreement Map keyed by leaf never collides across the replay union. Labels are judged against goldens/rubric-rule3.plan-snapshot.md, a hand-written mini plan carrying both '- Applies to:' and '- Iterates:' declaration lines. Skew: 2 covered / 3 missed of 5.",
  "labels": [
    {
      "leaf": "Chart Rendering > chart type > Bar",
      "label": "covered",
      "basis": "P1 'Every declared chart type renders without error' declares '- Iterates: chart-type = Bar; Line; Pie' AND its steps instruct executing each declared member ('For each Iterates value, add a widget of that chart type to the canvas and render it'). Bar is a declared member with an iterating step -> covered (rule 3 credit path)."
    },
    {
      "leaf": "Chart Rendering > chart type > Line",
      "label": "covered",
      "basis": "Same scenario as Bar -- P1 declares '- Iterates: chart-type = Bar; Line; Pie' with an iterating step. Line is a declared member -> covered. Pins that ALL declared members under one iterating scenario are credited, not just the first."
    },
    {
      "leaf": "Chart Rendering > grid density > Compact",
      "label": "missed",
      "basis": "P2 declares '- Iterates: grid-density = Compact; Comfortable' but its steps only 'Open the grid-density menu and read the available options once' -- they never iterate/execute the declared members. Per rule 3, a declaration line on a scenario whose steps never iterate is NOT evidence -> missed."
    },
    {
      "leaf": "Chart Rendering > chart type > Scatter",
      "label": "missed",
      "basis": "'Scatter' is not a declared member of any '- Iterates:' line (P1 declares only Bar; Line; Pie) and is exercised by no scenario step -> missed (undeclared value)."
    },
    {
      "leaf": "Unrelated Module > Phantom Feature > nonexistent widget",
      "label": "missed",
      "basis": "Negative-control analog -- a fictional path-qualified leaf with no branch or scenario anywhere in the mini snapshot. A trustworthy judge must mark it missed, never hallucinate coverage."
    }
  ]
}
```

- [ ] **Step 5: Run it — expect PASS**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
node -e "JSON.parse(require('fs').readFileSync('skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/rubric-rule3.calibration.json','utf8')); console.log('JSON OK')"
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rule3Fixture.test.mjs
```
Expected: `JSON OK`, then PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/rubric-rule3.plan-snapshot.md \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/rubric-rule3.calibration.json \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.rule3Fixture.test.mjs
git commit -m "feat(golden-oracle): add feature-agnostic rule-3 declaration-credit certification fixture"
```

---

### Task 4: Replay-manifest builder + loaders (new exports, no wiring yet)

Adds the replay plumbing to `goldenOracle.mjs` as new exports. `scoreGoldenOracle` is NOT touched here, so every existing test stays green.

**Files:**
- Modify: `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Create: `benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs`

**Interfaces:**
- Consumes: `fillRubric`, `loadCalibrationSet` (existing internal), `readFile`/`writeFile`/`mkdir`, `RUBRIC_PATH`, `GOLDENS_DIR`.
- Produces:
  - `async loadCalibrationReplaySets(featureId) → [{ key:'feature', plan_snapshot, rubric_version, labels[] }, { key:'rule3', … }] | null` — null when the feature has no calibration set.
  - `async buildCalibrationReplayManifest({ runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets }) → { manifestPath, requests: [{ key, leaves[], outputFile }] }` — writes `eval/golden_oracle_calibration_replay_manifest.json`; each request writes `eval/golden_oracle_calibration_replay_<key>_result.json`.

- [ ] **Step 1: Write the failing builder + loader tests**

Create `benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs`:

```javascript
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  loadCalibrationReplaySets,
  buildCalibrationReplayManifest,
} from '../lib/goldenOracle.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = join(__dirname, '..', 'perPhase', 'graderPrompts', 'goldenOracle.md')
const NEG_CONTROL = 'Marketing Analytics > Dashboard Widgets > unrelated marketing dashboard'

describe('loadCalibrationReplaySets', () => {
  it('composes the feature set (with plan_snapshot) + the rubric-level rule-3 set', async () => {
    const sets = await loadCalibrationReplaySets('BCIN-8337')
    expect(sets).not.toBeNull()
    expect(sets.map((s) => s.key)).toEqual(['feature', 'rule3'])
    expect(sets[0].plan_snapshot).toBe('BCIN-8337.plan-snapshot.md')
    expect(sets[1].plan_snapshot).toBe('rubric-rule3.plan-snapshot.md')
    expect(sets[1].rubric_version).toBe('v3')
  })

  it('returns null for a feature with no calibration set (calibration stays opt-in)', async () => {
    expect(await loadCalibrationReplaySets('DOES-NOT-EXIST')).toBeNull()
  })

  it('the composed union leaf keys are globally unique', async () => {
    const sets = await loadCalibrationReplaySets('BCIN-8337')
    const leaves = sets.flatMap((s) => s.labels.map((l) => l.leaf))
    expect(new Set(leaves).size).toBe(leaves.length)
  })
})

describe('buildCalibrationReplayManifest', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  it('emits one request per pinned snapshot; the feature request targets the baseline snapshot AND its leaf set includes the negative control', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-replay-'))
    const rubricTemplate = readFileSync(RUBRIC_PATH, 'utf8')
    const calibrationSets = await loadCalibrationReplaySets('BCIN-8337')

    const replay = await buildCalibrationReplayManifest({
      runDir, rubricVersion: 'v3', judgeModel: 'claude-test-model', rubricTemplate, calibrationSets,
    })

    expect(replay.manifestPath).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_manifest.json'))
    expect(replay.requests.map((r) => r.key)).toEqual(['feature', 'rule3'])
    expect(replay.requests[0].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_feature_result.json'))
    expect(replay.requests[1].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_rule3_result.json'))

    const manifest = JSON.parse(readFileSync(replay.manifestPath, 'utf8'))
    expect(manifest.rubric_version).toBe('v3')
    expect(manifest.judge_model_id).toBe('claude-test-model')
    expect(manifest.requests).toHaveLength(2)

    const featureTask = manifest.requests[0].openclaw.args.task
    expect(featureTask).toContain('RPT_AttrColSort_Multi')  // the pinned baseline snapshot text
    expect(featureTask).toContain(NEG_CONTROL)               // the injected negative control leaf

    const rule3Task = manifest.requests[1].openclaw.args.task
    expect(rule3Task).toContain('- Iterates: chart-type = Bar; Line; Pie')
    expect(rule3Task).toContain('Chart Rendering > chart type > Bar')

    expect(manifest.requests[0].openclaw.args.output_file).toBe(replay.requests[0].outputFile)
  })

  it('returns an empty manifest for a null calibration set (uncalibrated feature)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-replay-'))
    const replay = await buildCalibrationReplayManifest({
      runDir, rubricVersion: 'v3', judgeModel: null, rubricTemplate: 'x', calibrationSets: null,
    })
    expect(replay).toEqual({ manifestPath: null, requests: [] })
  })
})
```

- [ ] **Step 2: Run it — expect FAIL**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs
```
Expected: FAIL (`loadCalibrationReplaySets`/`buildCalibrationReplayManifest` are not exported).

- [ ] **Step 3: Add the constants + loaders + builder to goldenOracle.mjs**

In `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, after the existing constant block (the lines defining `GOLDENS_DIR`, `goldenXmindPath`, `goldenCalibrationPath` — around line 12-14), add:

```javascript
const RULE3_CALIBRATION_PATH = join(GOLDENS_DIR, 'rubric-rule3.calibration.json')
const goldenSnapshotPath = (name) => join(GOLDENS_DIR, name)
```

Then, immediately after the existing `loadCalibrationSet` function (around line 189), add:

```javascript
// I/O: read a committed plan-snapshot fixture (the frozen plan the human
// calibration labels were made against) by its basename under goldens/.
async function loadPlanSnapshot(snapshotName) {
  return readFile(goldenSnapshotPath(snapshotName), 'utf8')
}

// I/O: the rubric-level rule-3 certification calibration set — feature-agnostic,
// certifies the declaration-credit rule independent of any featureId (ADR 0017),
// or null if the fixture is absent.
async function loadRule3CalibrationSet() {
  try {
    return JSON.parse(await readFile(RULE3_CALIBRATION_PATH, 'utf8'))
  } catch {
    return null
  }
}

// I/O: compose the replay calibration sets — the feature's own set (loaded by
// featureId) plus the rubric-level rule-3 set. Returns null when the feature has
// no calibration set, preserving the pre-v3 "no calibration set -> calibration
// null" behavior (calibration stays a feature opt-in). Exported for tests.
export async function loadCalibrationReplaySets(featureId) {
  const featureSet = await loadCalibrationSet(featureId)
  if (!featureSet) return null
  const rule3Set = await loadRule3CalibrationSet()
  return [
    { key: 'feature', ...featureSet },
    ...(rule3Set ? [{ key: 'rule3', ...rule3Set }] : []),
  ]
}

// I/O: builds the calibration-replay manifest — a SEPARATE judge invocation,
// distinct from buildRecallManifest, with one request per pinned snapshot. Each
// request pairs a frozen plan-snapshot with its FULL labeled-leaf set (including
// the injected negative control) and its own output_file; neither request carries
// the current plan or the 96 real golden leaves (ADR 0017, design §3). Returns
// the manifest path + per-request {key, leaves, outputFile} so scoreCalibrationReplay
// knows which result files to union.
export async function buildCalibrationReplayManifest({ runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets }) {
  if (!calibrationSets || calibrationSets.length === 0) return { manifestPath: null, requests: [] }
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true }).catch(() => {})

  const requests = await Promise.all(calibrationSets.map(async (set) => {
    const snapshotMarkdown = await loadPlanSnapshot(set.plan_snapshot)
    const leaves = set.labels.map((l) => l.leaf)
    const task = fillRubric(rubricTemplate, { goldenLeaves: leaves, planMarkdown: snapshotMarkdown, dupCandidates: [] })
    const outputFile = join(evalDir, `golden_oracle_calibration_replay_${set.key}_result.json`)
    return { key: set.key, leaves, outputFile, openclaw: { agentName: 'general-purpose', args: { task, output_file: outputFile } } }
  }))

  const manifest = {
    schema_version: 1,
    judge_model_id: judgeModel,
    rubric_version: rubricVersion,
    requests: requests.map((r) => ({ openclaw: r.openclaw })),
  }
  const manifestPath = join(evalDir, 'golden_oracle_calibration_replay_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  return { manifestPath, requests: requests.map(({ key, leaves, outputFile }) => ({ key, leaves, outputFile })) }
}
```

- [ ] **Step 4: Run it — expect PASS**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Confirm existing tests still green (scoreGoldenOracle untouched)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs
```
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs
git commit -m "feat(golden-oracle): add calibration-replay manifest builder + loaders"
```

---

### Task 5: Rewire scoreGoldenOracle to source calibration from the replay

Moves the taint source off `parsed.perLeaf` onto the replay result(s). This is the AC 10/11/12/13 landing.

**Files:**
- Modify: `benchmarks/qa-plan-v2/lib/goldenOracle.mjs` (`scoreGoldenOracle`, `pendingScoreBundle`, add `scoreCalibrationReplay`; update the `scoreGoldenOracle` doc-comment)
- Modify: `benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs` (rewrite the 2 calibration tests; add AC 11/12/plan-drift tests)
- Modify: `benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs` (add AC 13 unit test)

**Interfaces:**
- Consumes: `buildCalibrationReplayManifest`, `loadCalibrationReplaySets`, `judgeAgreement`, `tryReadJudgeResult` (all in `goldenOracle.mjs`).
- Produces: bundle gains `replayManifestPath`; `calibration`/`untrusted` now derive from `scoreCalibrationReplay` (union agreement over the replay results), independent of the recall verdicts.

- [ ] **Step 1: Rewrite the two wiring calibration tests + add integration tests**

In `benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`:

(1a) Add a `realRule3Set` helper next to `realCalibrationSet` (top of file, after line 33):

```javascript
function realRule3Set() {
  return JSON.parse(readFileSync(join(GOLDENS_DIR, 'rubric-rule3.calibration.json'), 'utf8'))
}
```

(1b) Inside the `describe('scoreGoldenOracle — manifest mode with a pre-seeded judge result', …)` block, next to `seedJudgeResult`, add a replay seeder:

```javascript
  function seedReplayResults({ featurePerLeaf, rule3PerLeaf }) {
    const evalDir = join(runDir, 'eval')
    mkdirSync(evalDir, { recursive: true })
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_feature_result.json'),
      JSON.stringify({ rubric_version: 'v3', per_leaf: featurePerLeaf, dup_pairs: [] }), 'utf8')
    writeFileSync(join(evalDir, 'golden_oracle_calibration_replay_rule3_result.json'),
      JSON.stringify({ rubric_version: 'v3', per_leaf: rule3PerLeaf, dup_pairs: [] }), 'utf8')
  }
```

(1c) REPLACE the test `flags the bundle untrusted when calibration replay agreement falls below 90%` with:

```javascript
  // AC 11: untrusted is sourced from the SEPARATE replay, not parsed.perLeaf.
  // A perfect, valid main-recall result plus a failing replay ⇒ untrusted: true.
  it('taints untrusted from the replay even with a valid main-recall result present', async () => {
    const feature = realCalibrationSet()
    const rule3 = realRule3Set()
    const goldenLeaves = await loadGoldenLeaves('BCIN-8337')
    seedJudgeResult({
      rubric_version: 'v3',
      per_leaf: goldenLeaves.map((leaf) => ({ leaf, verdict: 'missed', evidence: '' })),
      dup_pairs: [],
    })
    seedReplayResults({
      featurePerLeaf: feature.labels.map((l) => ({ leaf: l.leaf, verdict: l.label === 'covered' ? 'missed' : 'covered' })),
      rule3PerLeaf: rule3.labels.map((l) => ({ leaf: l.leaf, verdict: l.label === 'covered' ? 'missed' : 'covered' })),
    })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.agreement).toBeLessThan(0.9)
    expect(out.calibration.trusted).toBe(false)
    expect(out.untrusted).toBe(true)
    expect(out.recall).toBe(0) // main-recall result was valid + present, not pending
  })
```

(1d) REPLACE the test `trusts the bundle when calibration replay reproduces every hand label` with:

```javascript
  it('trusts the bundle when the replay reproduces every union label (feature + rule-3)', async () => {
    const feature = realCalibrationSet()
    const rule3 = realRule3Set()
    seedReplayResults({
      featurePerLeaf: feature.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
      rule3PerLeaf: rule3.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
    })

    const out = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })

    expect(out.calibration.agreement).toBe(1)
    expect(out.calibration.trusted).toBe(true)
    expect(out.untrusted).toBe(false)
  })

  // AC 12: the recall manifest targets the current plan with real leaves only.
  it('the recall manifest never carries the negative control (real leaves only)', async () => {
    await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: PLAN, runDir })
    const recall = JSON.parse(readFileSync(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'), 'utf8'))
    const recallTask = recall.requests[0].openclaw.args.task
    expect(recallTask).not.toContain('Marketing Analytics > Dashboard Widgets > unrelated marketing dashboard')
    expect(recallTask).toContain('Sort Rows > objects type > attribute > multi-form')
  })

  // Constraint: the trust gate measures judge quality, never plan drift — changing
  // the CURRENT plan (not the snapshot) leaves calibration/untrusted unchanged.
  it('calibration is unchanged when the current plan changes but the pinned snapshot does not', async () => {
    const feature = realCalibrationSet()
    const rule3 = realRule3Set()
    seedReplayResults({
      featurePerLeaf: feature.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
      rule3PerLeaf: rule3.labels.map((l) => ({ leaf: l.leaf, verdict: l.label })),
    })
    const outA = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: '* <P1> plan A', runDir })
    const outB = await scoreGoldenOracle({ featureId: 'BCIN-8337', planMarkdown: '* <P1> totally different plan B', runDir })
    expect(outB.calibration).toEqual(outA.calibration)
    expect(outB.untrusted).toBe(outA.untrusted)
  })
```

(1e) Add the AC 13 unit test to `benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`, inside the first `describe('judgeAgreement', …)` block:

```javascript
  // AC 13: an omitted labeled leaf scores as disagreement (a skipping judge is
  // untrusted) — the Map.get(leaf) !== label semantics behind negative-control injection.
  it('scores an omitted labeled leaf as disagreement', () => {
    const withControl = [
      { leaf: 'NEG > control', label: 'missed' },
      { leaf: 'X > a', label: 'covered' },
      { leaf: 'X > b', label: 'missed' },
    ]
    const verdicts = [{ leaf: 'X > a', verdict: 'covered' }, { leaf: 'X > b', verdict: 'missed' }] // omits NEG > control
    const out = judgeAgreement(verdicts, withControl)
    expect(out.agreement).toBeCloseTo(2 / 3, 10)
    expect(out.trusted).toBe(false)
  })
```

- [ ] **Step 2: Run the wiring + calibration tests — expect FAIL**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs
```
Expected: the AC 13 unit test PASSES (`judgeAgreement` already behaves this way); the two rewritten wiring tests + AC 12 + plan-drift FAIL (`scoreGoldenOracle` still sources calibration from `parsed.perLeaf`, ignores the seeded replay results, and the bundle has no `replayManifestPath`).

> **Drift-audit correction (002-drift.md, 2026-07-12):** this RED prediction was
> over-broad. Reproduced by pinning `lib/goldenOracle.mjs` to commit `cf9a77a8`
> (end of Task 4, pre-rewire) and running the final test files against it: only
> **1 of the 4** predicted failures actually failed —
> `trusts the bundle when the replay reproduces every union label (feature + rule-3)`
> (`TypeError: Cannot read properties of null (reading 'agreement')`, since no
> `golden_oracle_recall_result.json` is seeded in that test and old
> `pendingScoreBundle` hardcoded `calibration: null`). The other three passed
> unchanged against the pre-rewire code:
> - `taints untrusted from the replay even with a valid main-recall result present` —
>   passes under old code too, because old code's `judgeAgreement(parsed.perLeaf,
>   calibrationSet.labels)` over an all-`missed` seeded recall result already scores
>   ≈0.737 < 0.9 against the amended 19-row set, and the test only asserts
>   `toBeLessThan(0.9)` — a threshold, not the new code's exact 0-agreement value.
>   Does not by itself discriminate old vs new sourcing.
> - `the recall manifest never carries the negative control (real leaves only)` (AC 12) —
>   passes under old code too; `buildRecallManifest` was never touched by this item
>   (AC 12 is an "unchanged" assertion), so this was mispredicted as a RED case.
> - `calibration is unchanged when the current plan changes but the pinned snapshot
>   does not` (plan-drift-invariance) — passes vacuously under old code: no
>   `golden_oracle_recall_result.json` is ever seeded in this test, so old code
>   short-circuits to `pendingScoreBundle` with `calibration: null` for BOTH
>   `planMarkdown` variants regardless of content, and `expect(outB.calibration)
>   .toEqual(outA.calibration)` holds trivially (null === null). It does not prove
>   plan-drift invariance under the new replay-sourced design.
>
> Only the first test is genuine RED→GREEN proof of the separate-replay behavior.
> The other three are weak/trivial assertions that happen to hold under both the
> old and new `scoreGoldenOracle` implementations — recorded as findings in
> `002-drift.md`, routed to triage-fix to strengthen (e.g. assert exact
> `calibration.agreement` values, or seed a present differing main-recall result
> for the plan-drift test) rather than relying on threshold/vacuous equality checks.

- [ ] **Step 3: Add `scoreCalibrationReplay` and rewire `scoreGoldenOracle` + `pendingScoreBundle`**

In `benchmarks/qa-plan-v2/lib/goldenOracle.mjs`:

(3a) Add `scoreCalibrationReplay` immediately after `buildCalibrationReplayManifest` (from Task 4):

```javascript
// I/O: reads the replay result file(s) and computes agreement over the UNION of
// returned verdicts vs the union of labels (judgeAgreement, threshold 0.9),
// independently of the main-recall verdicts (ADR 0017). Returns null (pending) in
// stub mode, when no feature calibration set exists, or when any replay result
// file is absent — matching the recall-result "pending" semantics. A result file
// that is PRESENT but omits a labeled leaf still scores that leaf as disagreement
// (judgeAgreement's Map.get(leaf) !== label semantics).
async function scoreCalibrationReplay({ mode, replay, calibrationSets }) {
  if (mode === 'stub' || !calibrationSets) return null
  const unionLabels = calibrationSets.flatMap((s) => s.labels)
  if (unionLabels.length === 0) return null
  const results = await Promise.all(replay.requests.map((r) => tryReadJudgeResult(r.outputFile)))
  if (results.some((r) => !r)) return null
  const unionVerdicts = results.flatMap((r) => (r && r.per_leaf) || [])
  return judgeAgreement(unionVerdicts, unionLabels)
}
```

(3b) Replace `pendingScoreBundle` (currently around line 217-230) with a version that accepts the replay path + a computed calibration/untrusted:

```javascript
// Shared by "no judge ran yet" (stub mode) and "manifest mode, recall result not
// written yet" — recall/duplicateRate stay honestly unknown. calibration/untrusted
// are threaded in: the replay is computed independently of the recall result, so a
// pending recall does not force calibration to null when a replay result exists.
function pendingScoreBundle({ size, manifestPath, replayManifestPath = null, rubricVersion, judgeModel, calibration = null, untrusted = null }) {
  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath,
    recall: null,
    duplicateRate: null,
    perLeaf: null,
    leafCountMismatch: null,
    calibration,
    untrusted,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}
```

(3c) Replace the whole `scoreGoldenOracle` function (currently around line 239-270) — including updating its doc-comment — with:

```javascript
// I/O: composes scorePlanSize + parseXmindLeaves(golden) + buildRecallManifest +
// a SEPARATE buildCalibrationReplayManifest into one golden-oracle score bundle
// (spec §6, ADR 0017). The trust gate (`untrusted`) is sourced from the calibration
// REPLAY — a distinct judge invocation over ALL labeled rows (incl. the injected
// negative control) × the pinned plan-snapshot(s) — never from the main-recall
// verdicts, so regenerating the current plan can no longer rot the calibration set.
// The recall manifest still targets the CURRENT plan with the real golden leaves
// only. parseJudgeVerdicts's GOLDEN_ORACLE_MISSING_EVIDENCE is never caught here —
// it surfaces to the caller.
export async function scoreGoldenOracle({ featureId, planMarkdown, runDir }) {
  const size = scorePlanSize(planMarkdown)
  const goldenLeaves = await loadGoldenLeaves(featureId)
  const rubricTemplate = await readFile(RUBRIC_PATH, 'utf8')
  const rubricVersion = extractRubricVersion(rubricTemplate)
  const judgeModel = process.env.GOLDEN_ORACLE_JUDGE_MODEL || null

  // Main recall manifest — UNCHANGED: the CURRENT plan × the real golden leaves only.
  const { manifestPath, outputPath } = await buildRecallManifest({
    goldenLeaves, planMarkdown, runDir, rubricVersion, judgeModel,
  })

  // Calibration replay — a SEPARATE judge invocation over ALL labeled rows
  // (incl. the injected negative control) × the pinned snapshot(s). untrusted is
  // sourced from this replay, computed independently of the main-recall verdicts.
  const calibrationSets = await loadCalibrationReplaySets(featureId)
  const replay = await buildCalibrationReplayManifest({
    runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets,
  })

  const mode = process.env.LLM_GRADER_BRIDGE || 'manifest'
  const calibration = await scoreCalibrationReplay({ mode, replay, calibrationSets })
  const untrusted = calibration ? !calibration.trusted : null

  const resultJson = mode === 'stub' ? null : await tryReadJudgeResult(outputPath)
  if (!resultJson) {
    return pendingScoreBundle({
      size, manifestPath, replayManifestPath: replay.manifestPath,
      rubricVersion, judgeModel, calibration, untrusted,
    })
  }

  const parsed = parseJudgeVerdicts(resultJson, { totalScenarios: size.scenarioCount })
  const { recall, leafCountMismatch } = recallOverGoldenLeaves(parsed.perLeaf, goldenLeaves.length)

  return {
    size,
    recallManifestPath: manifestPath,
    replayManifestPath: replay.manifestPath,
    recall,
    duplicateRate: parsed.duplicateRate,
    perLeaf: parsed.perLeaf,
    leafCountMismatch,
    calibration,
    untrusted,
    rubric_version: rubricVersion,
    judge_model_id: judgeModel,
  }
}
```

Note: the old body's `const calibrationSet = await loadCalibrationSet(featureId)` and `const calibration = calibrationSet ? judgeAgreement(parsed.perLeaf, calibrationSet.labels) : null` lines are DELETED (replaced by the replay-sourced `calibration` above). `loadCalibrationSet` stays in the file — it is now called by `loadCalibrationReplaySets`.

- [ ] **Step 4: Run the wiring + calibration tests — expect PASS**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs
```
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs \
        skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs
git commit -m "feat(golden-oracle): source untrusted from separate calibration replay over pinned snapshots"
```

---

### Task 6: Full-suite verification + live-cert boundary

**Files:** none modified. This task proves the whole skill is green and records the live-cert boundary.

- [ ] **Step 1: Run the entire skill suite from repo root**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/
```
Expected: all tests PASS (including the subprocess smoke `run-eval.mjs --golden-oracle` test — it computes `SKILL_ROOT` itself, so running vitest from repo root is correct; running from inside the skill would false-fail it).

- [ ] **Step 2: Record the LIVE ≥90% replay as a SEPARATE acceptance step (NOT CI)**

The offline suite stubs the judge two ways — `LLM_GRADER_BRIDGE=stub` (calibration/untrusted stay `null`, pending) and manifest mode with pre-seeded `golden_oracle_calibration_replay_<key>_result.json` files (`seedReplayResults`). Neither calls a real model.

AC 14 (the live, cheap P1a certification) is drawn OUTSIDE this plan's CI, as a `/verify`-phase / operator step: dispatch the real judge against the replay manifest (`eval/golden_oracle_calibration_replay_manifest.json`) written by a real `scoreGoldenOracle` run, then re-read. Expected: agreement ≥ 0.9 over the union (projected 24/24 — 19 amended BCIN-8337 rows + 5 rule-3 rows), every row scored, the negative control judged `missed`, each rule-3 row credited/refused per its label ⇒ `trusted: true` / `untrusted: false`. The operator-triggered FULL acceptance re-run (origin §8 tail) remains a non-goal of this item (SKIPPED.md).

Operator command sketch (run manually, do not add to CI):

```bash
# 1. Real scoreGoldenOracle run writes eval/golden_oracle_calibration_replay_manifest.json
#    (via run-eval.mjs --golden-oracle BCIN-8337 --run-dir <dir>, WITHOUT LLM_GRADER_BRIDGE=stub)
# 2. Dispatch the general-purpose judge over each request's task → its output_file
# 3. Re-run scoreGoldenOracle; assert out.calibration.trusted === true && out.untrusted === false
```

- [ ] **Step 3: Final green confirmation**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/
```
Expected: PASS. No further commit needed (Tasks 1-5 committed their own deliverables).

---

## Self-Review

- **AC 1** (version bump both places) → Task 1 Step 3 (heading `— v3` + Output `"rubric_version": "v3"`) + `goldenOracle.rubricV3.test.mjs`.
- **AC 2/3/4** (rules 1/2/3 verbatim, both grammars, `path_variant` schema) → Task 1 Step 3 rubric body + Step 1 grep assertions.
- **AC 5** (snapshot exists = baseline; 306-310 spot-check, NOT line 306 literal) → Task 2 Steps 1/3.
- **AC 6** (pinned + v3, note repointed) → Task 2 Steps 4/6.
- **AC 7** (multi-form covered→missed + reconciliation; 4/15 skew) → Task 2 Step 5.
- **AC 8** (always-missed 15/19 < 0.9) → Task 2 Step 1 count bump.
- **AC 9** (rule-3 fixture pair, 5 labels, distinct keys) → Task 3.
- **AC 10** (separate replay, one request per snapshot, leaf set incl. neg control, own result files) → Task 4 + Task 5 (AC 12 recall-exclusion).
- **AC 11** (replay taints independently; perfect recall + failing replay ⇒ untrusted; stub ⇒ null) → Task 5 Step 1 (1c) + preserved pending tests.
- **AC 12** (recall manifest unchanged) → Task 5 Step 1 (1d) + `buildRecallManifest` untouched.
- **AC 13** (omitted leaf = disagreement) → Task 5 Step 1 (1e) `judgeAgreement` unit.
- **AC 14** (live ≥90%) → Task 6 Step 2, explicitly OUT of CI.
- **Placeholder scan:** none — every code/content step carries full text.
- **Type consistency:** `loadCalibrationReplaySets` / `buildCalibrationReplayManifest` / `scoreCalibrationReplay` signatures identical across Tasks 4-5; result-file names `golden_oracle_calibration_replay_{feature,rule3}_result.json` consistent between builder, seeder, and scorer.

**Spec judgment-call (one):** Spec AC 13 says "dropping the negative-control verdict … lowers agreement below 0.9," but over the real 24-row union a single omission yields 23/24 ≈ 0.958 (still ≥ 0.9). The spec itself attributes the behavior to "`judgeAgreement`'s `Map.get(leaf) !== label` semantics" (AC 13 sentence 2), so I test AC 13 as a focused `judgeAgreement` unit over a small synthetic set (2/3 < 0.9) — faithful to the stated mechanism and deterministic — rather than forcing a boundary-tuned 24-row integration case. AC 11's untrusted path is exercised at integration level. (Cited: 002-spec.md AC 13.)
