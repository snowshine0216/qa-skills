# Cluster B — Phase 4a Validator Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix two Phase 4a validator false-positives that forced operators to write lower-quality test plans during the BCDA-9155 run — improvements **#3** (Explicit Exclusions exemption) and **#4** (camelCase product-name allow-list) from `output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md`.

**Source of truth:** `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`

**Tech stack:** Node.js 22 (ESM), vitest. No new dependencies.

---

## Context for the implementer

Both bugs are in `qaPlanValidators.mjs`:

**Bug #3 — Explicit Exclusions bullets trigger "missing scenario layer"**

`validatePhase4aSubcategoryDraft` (line ~1065) calls `nestedBlocks(content)` and asserts every top-level bullet has a nested scenario line (`bulletIndent === 4`). But bullets under the `## Explicit Exclusions` heading are just short prose — they have no nested content by design. The Phase 4a prompt tells agents to put exclusions there; the validator was not updated to match.

Operator workaround in BCDA-9155: manually rewrote 8 exclusion bullets into numbered prose (`1. Authoring-mode…`, etc.). The `qa_plan_final.md` still shows this workaround at lines 509-521.

Fix strategy: Before iterating over `nestedBlocks` results, strip the `## Explicit Exclusions` section from the content. Use the existing `getSection` helper (already in scope — grep for it in the file) or a targeted section-strip. The blocks returned by `nestedBlocks` for the stripped content will not include exclusion bullets, so the "missing scenario layer" check won't fire on them.

**Bug #4 — camelCase regex flags product names (iPhone, iPad, MicroStrategy, etc.)**

`hasCamelCaseImplementationToken` (line 295):
```javascript
function hasCamelCaseImplementationToken(line) {
  return /[a-z]+[A-Z][A-Za-z0-9]+/.test(line);
}
```

This flags `iPhone`, `iPad`, `iOS`, `macOS`, `MicroStrategy`, `iCloud`, `eBay`, etc. as "implementation tokens". Operator workaround: replaced `iPhone or iPad` with `a phone or tablet device` — less precise.

Fix strategy: Before the regex test, split the line into word-tokens and remove any token that is an exact match to an allow-list of known product names. If no tokens remain that match the regex, return false.

Allow-list (minimum, expand as needed): `iPhone`, `iPad`, `iOS`, `macOS`, `iCloud`, `iMessage`, `iWatch`, `MicroStrategy`, `eBay`, `LinkedIn`, `GitHub`, `YouTube`, `PowerPoint`, `JavaScript`, `TypeScript`, `PostgreSQL`, `MySQL`, `MongoDB`, `OpenAI`, `ChatGPT`.

**File to modify:** `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` (both bugs — same file)
**Test file to modify:** `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`

**Consuming validator call site for Bug #4** (line ~834 in qaPlanValidators.mjs):
```javascript
if (matchedToken || hasCamelCaseImplementationToken(line) || hasAllCapsAcronymToken(line)) {
  failures.push(`Implementation-heavy wording found in action step: ${line}`);
}
```

**Consuming validator call site for Bug #3** (line ~1065):
```javascript
const blocks = nestedBlocks(content);
...
for (const block of blocks) {
  const hasScenarioLayer = block.lines.some((line) => bulletIndent(line) === 4);
  if (!hasScenarioLayer) {
    failures.push(`Phase 4a block "${block.title}" is missing a scenario layer.`);
  }
}
```

After every code change, ALL existing tests in `qaPlanValidators.test.mjs` must still pass.

---

## File Map

**Modify (source):**
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` — `hasCamelCaseImplementationToken` (Bug #4) + `validatePhase4aSubcategoryDraft` (Bug #3)

**Modify (tests):**
- `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs` — add test cases for both bugs

---

## Task 1: Failing tests for both bugs

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`

- [ ] **Step 1: Add failing test for Bug #3 — Explicit Exclusions exemption**

In `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`, find where `validatePhase4aSubcategoryDraft` is imported (it should be in the imports block). If it is not yet imported, add it. Then add a new `describe` block at the end of the file:

```javascript
describe('validatePhase4aSubcategoryDraft — Explicit Exclusions exemption (Bug #3)', () => {
  const MINIMAL_VALID_PHASE4A = `
## Subcategory A
- <P1> Scenario one
    - Open the dashboard from a Library card.
        - The dashboard renders with all panels.
`

  it('passes a draft whose only top-level bullets are in the exclusions section', () => {
    const draft = MINIMAL_VALID_PHASE4A + `
## Explicit Exclusions

- Authoring-mode bookmark creation is deferred to Phase 2.
- Batch / multi-select convert is deferred.
- Report-type Personal View open is out of scope.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('still fails when a NON-exclusion top-level bullet is missing a scenario layer', () => {
    const draft = `
## Subcategory A
- <P1> Scenario one
    - Open the dashboard from a Library card.
        - The dashboard renders with all panels.

- Missing scenario here (no nested scenario indent=4 line)

## Explicit Exclusions

- Authoring-mode is deferred.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('missing a scenario layer'))).toBe(true)
  })
})
```

- [ ] **Step 2: Add failing test for Bug #4 — camelCase allow-list**

After the Bug #3 describe block, add:

```javascript
describe('validatePhase4aSubcategoryDraft — camelCase product name allow-list (Bug #4)', () => {
  const MINIMAL_DRAFT_PREFIX = `
## Subcategory A
- <P1> Scenario one
    - Open the dashboard from a Library card.
        - The dashboard renders with all panels.
`

  it('does not flag iPhone in an action step', () => {
    const draft = MINIMAL_DRAFT_PREFIX + `
    - Sign in to Library Mobile on iPhone or iPad as the owner.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording') && f.includes('iPhone'))
    expect(camelFailures).toEqual([])
  })

  it('does not flag iPad in an action step', () => {
    const draft = MINIMAL_DRAFT_PREFIX + `
    - Open the Library app on iPad and navigate to the subscription blade.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording') && f.includes('iPad'))
    expect(camelFailures).toEqual([])
  })

  it('does not flag MicroStrategy in an action step', () => {
    const draft = MINIMAL_DRAFT_PREFIX + `
    - Sign in to MicroStrategy Library with valid credentials.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording') && f.includes('MicroStrategy'))
    expect(camelFailures).toEqual([])
  })

  it('still flags genuine camelCase implementation tokens like saveStateToLocalStorage', () => {
    const draft = MINIMAL_DRAFT_PREFIX + `
    - Call saveStateToLocalStorage before navigating away.
`
    const result = validatePhase4aSubcategoryDraft(draft)
    const camelFailures = (result.failures || []).filter((f) => f.includes('Implementation-heavy wording'))
    expect(camelFailures.length).toBeGreaterThan(0)
  })
})
```

> **Note on the indentation used in draft strings above:** `validatePhase4aSubcategoryDraft` runs on phase4a XMindMark content. Deep-indented lines (8+ spaces) are treated as action steps by the `hasCamelCaseImplementationToken` caller (`bulletIndent(line) < 8 → continue`). Adjust the indent in the test strings if the validator uses a different threshold — open `qaPlanValidators.mjs` line ~830 and read the `bulletIndent(line) < 8` guard, then match the test string indentation so lines fall AT or PAST indent 8.

- [ ] **Step 3: Run the tests and verify they FAIL**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
```

Expected:
- Bug #3 test: FAIL — `validates a draft…` assertion fails because the current validator fires `"Phase 4a block 'Authoring-mode bookmark creation is deferred to Phase 2.' is missing a scenario layer."` for the exclusion bullets.
- Bug #4 tests: FAIL — `camelFailures` arrays are not empty because `hasCamelCaseImplementationToken` matches `iPhone`, `iPad`, `MicroStrategy`.
- `still flags saveStateToLocalStorage` test: PASS (the regex still matches non-allow-listed tokens).
- All existing tests in the file: PASS (you have not changed any source yet).

If the Bug #4 tests PASS before you change anything (e.g. `validatePhase4aSubcategoryDraft` does not reach those action steps because the indent doesn't hit the threshold), open the source at line ~830, find `if (bulletIndent(line) < 8) continue;`, and update the test draft strings so the action-step lines have 8+ spaces of indentation before the `-`.

- [ ] **Step 4: Commit the failing tests**

```bash
git add skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
git commit -m "test(qa-plan-orchestrator): pin Explicit Exclusions + camelCase allow-list (failing)

Bug #3: Explicit Exclusions bullets under ## Explicit Exclusions heading
should not trigger 'missing a scenario layer'. Tests fail until the
validatePhase4aSubcategoryDraft fix strips the section before iterating.

Bug #4: Known product names (iPhone, iPad, MicroStrategy) should not be
flagged as implementation tokens. Tests fail until hasCamelCaseImplementationToken
gains an allow-list."
```

---

## Task 2: Fix Bug #3 — Explicit Exclusions exemption

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`

The validator already has a `getSection(content, heading)` helper (grep: `function getSection`). Use it to strip the `## Explicit Exclusions` section from the content before the `nestedBlocks` call.

- [ ] **Step 1: Identify the exact lines to change**

Find `validatePhase4aSubcategoryDraft` in `qaPlanValidators.mjs`. It contains:

```javascript
  const blocks = nestedBlocks(content);
  if (blocks.length === 0) {
    failures.push('Phase 4a draft must contain at least one subcategory block.');
  }
  for (const block of blocks) {
    const hasScenarioLayer = block.lines.some((line) => bulletIndent(line) === 4);
    if (!hasScenarioLayer) {
      failures.push(`Phase 4a block "${block.title}" is missing a scenario layer.`);
    }
  }
```

- [ ] **Step 2: Apply the fix**

Replace that block with:

```javascript
  // Strip the Explicit Exclusions section before checking for scenario layers —
  // exclusion bullets are prose items with no nested scenario content by design.
  const contentWithoutExclusions = stripSection(content, '## Explicit Exclusions')
  const blocks = nestedBlocks(contentWithoutExclusions);
  if (blocks.length === 0) {
    failures.push('Phase 4a draft must contain at least one subcategory block.');
  }
  for (const block of blocks) {
    const hasScenarioLayer = block.lines.some((line) => bulletIndent(line) === 4);
    if (!hasScenarioLayer) {
      failures.push(`Phase 4a block "${block.title}" is missing a scenario layer.`);
    }
  }
```

- [ ] **Step 3: Add the `stripSection` helper**

Open `qaPlanValidators.mjs`. Immediately after the `function nestedBlocks(content) { ... }` definition, add:

```javascript
/**
 * Remove a markdown heading section (from `## Heading` to the next same-level
 * heading or end-of-string) from `content`. Returns the stripped string.
 */
function stripSection(content, heading) {
  const normalized = normalizeContent(content)
  const level = (heading.match(/^#+/) || [''])[0].length
  const headingPattern = new RegExp(`^${heading}\\s*$`, 'm')
  const start = normalized.search(headingPattern)
  if (start === -1) return normalized
  const nextHeadingPattern = new RegExp(`^#{1,${level}}\\s+`, 'm')
  const afterStart = normalized.slice(start + heading.length)
  const nextMatch = afterStart.search(nextHeadingPattern)
  if (nextMatch === -1) return normalized.slice(0, start).trimEnd()
  return normalized.slice(0, start).trimEnd() + '\n' + normalized.slice(start + heading.length + nextMatch)
}
```

- [ ] **Step 4: Run the Bug #3 tests**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs -t "Explicit Exclusions"
```

Expected: both Bug #3 tests pass.

- [ ] **Step 5: Run the full validator test file**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs
git commit -m "fix(qa-plan-orchestrator): exempt Explicit Exclusions from 'missing scenario' check

validatePhase4aSubcategoryDraft now strips the '## Explicit Exclusions'
section before calling nestedBlocks, so bullet-list exclusions do not
trigger 'Phase 4a block ... is missing a scenario layer'.

Fixes improvement #3 from output/qa-plan-orchestrator/BCDA-9155/
improvement_suggestions.md. Adds stripSection() helper."
```

---

## Task 3: Fix Bug #4 — camelCase product-name allow-list

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`

- [ ] **Step 1: Add the allow-list constant near the top of the file**

After the `BANNED_VAGUE_PHRASES` array (around line 28), add:

```javascript
// Well-known camelCase product names that are NOT implementation tokens.
// Extend when new false-positives are reported.
const CAMEL_CASE_PRODUCT_NAME_ALLOWLIST = new Set([
  'iPhone',
  'iPad',
  'iOS',
  'macOS',
  'iCloud',
  'iMessage',
  'iWatch',
  'MicroStrategy',
  'eBay',
  'LinkedIn',
  'GitHub',
  'YouTube',
  'PowerPoint',
  'JavaScript',
  'TypeScript',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'OpenAI',
  'ChatGPT',
])
```

- [ ] **Step 2: Update `hasCamelCaseImplementationToken`**

Replace:

```javascript
function hasCamelCaseImplementationToken(line) {
  return /[a-z]+[A-Z][A-Za-z0-9]+/.test(line);
}
```

With:

```javascript
function hasCamelCaseImplementationToken(line) {
  const camelPattern = /[a-z]+[A-Z][A-Za-z0-9]+/g
  const tokens = line.match(camelPattern)
  if (!tokens) return false
  return tokens.some((token) => !CAMEL_CASE_PRODUCT_NAME_ALLOWLIST.has(token))
}
```

The logic: extract all camelCase token matches from the line; if every match is in the allow-list, return false (no implementation token flagged). If any match is NOT in the allow-list, return true.

- [ ] **Step 3: Run the Bug #4 tests**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs -t "camelCase"
```

Expected: all four Bug #4 tests pass.

- [ ] **Step 4: Run the full validator test file**

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs
git commit -m "fix(qa-plan-orchestrator): allow-list camelCase product names in validator

hasCamelCaseImplementationToken now ignores well-known product names
(iPhone, iPad, iOS, macOS, MicroStrategy, eBay, etc.) so QA plans can
reference canonical product names without being flagged as
implementation-heavy.

Adds CAMEL_CASE_PRODUCT_NAME_ALLOWLIST constant. Extend it when new
false-positives are reported.

Fixes improvement #4 from output/qa-plan-orchestrator/BCDA-9155/
improvement_suggestions.md."
```

---

## Task 4: Full test suite + branch cleanup

**Files:** none (verification only)

- [ ] **Step 1: Run the full vitest suite**

```bash
npm run test:vitest
```

Expected: all green. 3,446+ tests pass.

- [ ] **Step 2: Verify the diff against `main` is contained**

```bash
git diff --stat main
```

Expected files changed (no others):
- `docs/superpowers/plans/2026-05-06-cluster-b-validators.md` (this plan, if committed)
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`
- `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`

- [ ] **Step 3: Push the branch**

```bash
git push origin fix/cluster-b-validators
```

- [ ] **Step 4: Create the PR**

```bash
/opt/homebrew/bin/gh pr create \
  --repo xuyin_mstr/qa-skills \
  --base main \
  --head fix/cluster-b-validators \
  --title "fix(qa-plan-orchestrator): Cluster B — Phase 4a validator false-positives" \
  --body "## Summary

Fixes two Phase 4a validator false-positives from improvement_suggestions.md:

### Improvement #3 — Explicit Exclusions exemption
validatePhase4aSubcategoryDraft no longer fires 'missing a scenario layer' on
bullets under \`## Explicit Exclusions\`. The fix strips that section before
nestedBlocks iteration. Adds \`stripSection()\` helper.

### Improvement #4 — camelCase product-name allow-list
hasCamelCaseImplementationToken now ignores well-known consumer product names
(iPhone, iPad, iOS, macOS, MicroStrategy, eBay, etc.) so QA plans can reference
canonical product names without being flagged as implementation-heavy.

## Root-cause evidence
Both regressions are documented in output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md entries #3 and #4.

## Tests
All existing tests pass. New tests cover both bugs."
```

Return: PR number/URL, test count, and confirm all tasks complete.

---

## Out of scope

- Improvements #1, #2, #5–#10 (separate sub-projects)
- Journey Synthesis Table sync (improvement #7)
- Per-subcategory Phase 4a timing instrumentation (improvement #8)
