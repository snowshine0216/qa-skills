# qa-plan-orchestrator XMindMark Companion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Phase 7 of `qa-plan-orchestrator` automatically emits a `qa_plan_final.xmindmark` sibling next to `qa_plan_final.md` so the operator can paste it into <https://markxmind.js.org/> and render the QA plan as an XMind mind map without any extra manual step.

**Architecture:** A new pure ESM module (`xmindmarkConverter.mjs`) translates standard Markdown into XMindMark text. `runPhase7` calls it after promoting the final `.md`, archives any pre-existing `.xmindmark` (mirroring the existing `.md` archival), and falls through with a `XMINDMARK_CONVERT_FAILED:` log line on any error so the canonical `.md` artifact and notifications are never blocked.

**Tech Stack:** Node 22+ ESM modules, vitest for tests, golden-file fixture pulled from a real `BCIN-7624` run. No new runtime deps. Spec: [docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md](../specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md).

---

## Repository orientation

A handful of facts the implementer needs in front of them:

- **Working tree:** `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/sharp-grothendieck-5ed77d/`. All file paths in this plan are relative to that root unless otherwise stated.
- **Test command:** `npm test` runs both vitest and bats. For tight loops use `npm run test:vitest`. To run a single test file: `npx vitest run skills/qa-plan-orchestrator/scripts/test/<file>.test.mjs` from the repo root, or `npm test -- <file>` from inside `skills/qa-plan-orchestrator/`. The orchestrator package has its own `package.json` (`skills/qa-plan-orchestrator/package.json`) with `"test": "vitest run"`.
- **Pure-helper module pattern to mirror:** [skills/qa-plan-orchestrator/scripts/lib/wikiHelpers.mjs](../../../skills/qa-plan-orchestrator/scripts/lib/wikiHelpers.mjs) — JSDoc + named exports, no I/O. The corresponding test file is [skills/qa-plan-orchestrator/scripts/test/wikiHelpers.test.mjs](../../../skills/qa-plan-orchestrator/scripts/test/wikiHelpers.test.mjs).
- **Fixture-loading pattern to mirror:** [skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs:9-13](../../../skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs) — uses `fileURLToPath(import.meta.url)` to resolve fixtures relative to the test file.
- **Phase 7 implementation today:** [skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:357-410](../../../skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs). The plan adds code between line 375 (`generateFinalPlanSummaryFromRunDir`) and line 381 (the Feishu try/catch).
- **Validated fixture pair lives at** `output/qa-plan-orchestrator/BCIN-7624/qa_plan_final.md` and `qa_plan_final.xmindmark` in the *non-worktree* repo (`/Users/xuyin/Documents/Repository/qa-skills/output/...`). They are operator output and not in git; you will copy them into a committed fixtures directory in Task 4.
- **The existing Python converter** lives at [skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py](../../../skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py). Read it once before starting Task 1 — it is the *exact* algorithm being ported, and the rule order matters. It will be deleted in Task 7.

## File structure

| Action  | Path                                                                                            | Responsibility                                                                                  |
| ------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Create  | `skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs`                                | Pure `convertMarkdownToXmindmark(text) -> string`.                                              |
| Create  | `skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.test.mjs`                          | Unit tests, one per conversion rule + idempotence + combinations.                               |
| Create  | `skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.golden.test.mjs`                   | Golden-file equivalence test using the BCIN-7624 fixture pair.                                  |
| Create  | `skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.md`                  | Fixture input (copied verbatim from the BCIN-7624 operator run).                                |
| Create  | `skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.xmindmark`           | Fixture expected output (copied verbatim from the BCIN-7624 operator run).                      |
| Modify  | `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`                                          | Import the converter + `appendFile`, integrate into `runPhase7` between summary and Feishu.     |
| Modify  | `skills/qa-plan-orchestrator/SKILL.md`                                                          | Document the new `qa_plan_final.xmindmark` artifact in the Output tree.                         |
| Modify  | `CHANGELOG.md`                                                                                  | New `[Unreleased]` entry describing the artifact and the Python deletion.                       |
| Delete  | `skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py`                                   | Replaced by the Node module. Recoverable from git history if anyone needs it.                   |

---

### Task 1: Write failing unit tests for `convertMarkdownToXmindmark`

Build the test file first. Each subtest covers one of the seven conversion rules in the spec table plus a couple of safety checks. The implementation in Task 2 will be the minimal code that turns this whole file green.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.test.mjs`

- [ ] **Step 1: Write the failing unit test file**

```js
// Unit tests for skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs
// Each test exercises one rule from the design spec
// (docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md).
import { describe, it, expect } from 'vitest'
import { convertMarkdownToXmindmark } from '../lib/xmindmarkConverter.mjs'

describe('convertMarkdownToXmindmark', () => {
  describe('rule 1 — H1 first line becomes central topic', () => {
    it('strips the leading "# " from a top-level heading', () => {
      const result = convertMarkdownToXmindmark('# Feature QA Plan')
      expect(result).toBe('Feature QA Plan')
    })

    it('does not strip "#" without a trailing space', () => {
      const result = convertMarkdownToXmindmark('#NotAHeading')
      // Falls through rule 7; no `* ` to rewrite, so line passes through.
      expect(result).toBe('#NotAHeading')
    })

    it('does not match H2 lines', () => {
      const result = convertMarkdownToXmindmark('## Section')
      // Rule 2 path: blank line + `- Section`.
      expect(result).toBe('\n- Section')
    })
  })

  describe('rule 2 — H2 promotes to root topic', () => {
    it('inserts a blank line and a leading "- "', () => {
      const result = convertMarkdownToXmindmark('## Core Functional Flows')
      expect(result).toBe('\n- Core Functional Flows')
    })

    it('trims trailing whitespace from the heading text', () => {
      const result = convertMarkdownToXmindmark('## Core Flows   ')
      expect(result).toBe('\n- Core Flows')
    })
  })

  describe('rule 3 — H3 becomes a 4-space-indented subtopic', () => {
    it('emits exactly four leading spaces', () => {
      const result = convertMarkdownToXmindmark('### Sub')
      expect(result).toBe('    - Sub')
    })

    it('trims the heading text', () => {
      const result = convertMarkdownToXmindmark('### Sub   ')
      expect(result).toBe('    - Sub')
    })
  })

  describe('rule 4 — bare "---" is dropped', () => {
    it('drops a standalone separator line', () => {
      const result = convertMarkdownToXmindmark('a\n---\nb')
      expect(result).toBe('a\nb')
    })

    it('drops a separator surrounded by blank lines', () => {
      const result = convertMarkdownToXmindmark('a\n\n---\n\nb')
      expect(result).toBe('a\n\n\nb')
    })
  })

  describe('rule 5 — markdown table rows are dropped', () => {
    it('drops data rows', () => {
      const result = convertMarkdownToXmindmark('before\n| col1 | col2 |\nafter')
      expect(result).toBe('before\nafter')
    })

    it('drops alignment rows', () => {
      const result = convertMarkdownToXmindmark('|---|---|\n')
      expect(result).toBe('')
    })
  })

  describe('rule 6 — top-level **Key:** value rewrite', () => {
    it('rewrites a top-level bold-key line to a "- Key: value" topic', () => {
      const result = convertMarkdownToXmindmark('**Feature:** BCIN-7624')
      expect(result).toBe('- Feature: BCIN-7624')
    })

    it('wraps bare URLs in [L:url]', () => {
      const result = convertMarkdownToXmindmark('**Link:** https://example.com/page')
      expect(result).toBe('- Link: [L:https://example.com/page]')
    })

    it('strips trailing ": " when the value is empty', () => {
      const result = convertMarkdownToXmindmark('**Feature:** ')
      expect(result).toBe('- Feature')
    })

    it('does not rewrite when the line is indented (any leading whitespace)', () => {
      const indented = '  **Feature:** indented'
      const result = convertMarkdownToXmindmark(indented)
      expect(result).toBe(indented)
    })

    it('does not rewrite when the line begins with a tab', () => {
      const tabbed = '\t**Feature:** tabbed'
      const result = convertMarkdownToXmindmark(tabbed)
      expect(result).toBe(tabbed)
    })
  })

  describe('rule 7 — leading "* " bullets become "- " bullets at any indent', () => {
    it('rewrites a top-level bullet', () => {
      const result = convertMarkdownToXmindmark('* item')
      expect(result).toBe('- item')
    })

    it('rewrites a deeply indented bullet', () => {
      const result = convertMarkdownToXmindmark('        * deep')
      expect(result).toBe('        - deep')
    })

    it('preserves existing "- " bullets unchanged', () => {
      const result = convertMarkdownToXmindmark('    - already')
      expect(result).toBe('    - already')
    })

    it('passes through plain text lines untouched', () => {
      const result = convertMarkdownToXmindmark('plain prose line')
      expect(result).toBe('plain prose line')
    })
  })

  describe('idempotence', () => {
    it('running the converter twice on a representative sample is the same as once', () => {
      const md = [
        '# Title',
        '',
        '**Key:** value',
        '',
        '## Section',
        '### Sub',
        '* bullet',
        '    * deeper',
      ].join('\n')
      const once = convertMarkdownToXmindmark(md)
      const twice = convertMarkdownToXmindmark(once)
      expect(twice).toBe(once)
    })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails for the right reason**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.test.mjs`

Expected: FAIL with an unresolved-import error pointing at `../lib/xmindmarkConverter.mjs`. (vitest reports it as `Cannot find module` or `Failed to resolve import`.) Do not proceed if it fails for a different reason — the test file itself has a bug.

- [ ] **Step 3: Commit the failing test**

```bash
git add skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.test.mjs
git commit -m "test(qa-plan-orchestrator): failing unit tests for xmindmarkConverter"
```

---

### Task 2: Implement `xmindmarkConverter.mjs` to make the unit tests pass

Port the seven rules from the existing Python converter ([skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py](../../../skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py)) into a single pure ESM function. Rule order is significant: each line tries rules 1→7 and the first match wins.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs`

- [ ] **Step 1: Write the module**

```js
/**
 * Pure converter: standard Markdown qa_plan_final.md → XMindMark text.
 *
 * Mirrors skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py rule-for-rule
 * so the output is byte-identical for any input the operator has already validated.
 *
 * The rules below are tried in order; the first match wins. See
 * docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md
 * for the full rule table and rationale.
 */

const BOLD_META_RE = /^\*\*([^*]+):\*\*\s*(.*)$/
const URL_RE = /(https?:\/\/\S+)/g
const LEADING_STAR_RE = /^(\s*)\* /

/**
 * @param {string} markdown
 * @returns {string}
 */
export function convertMarkdownToXmindmark(markdown) {
  const lines = markdown.split('\n')
  const out = []

  for (const line of lines) {
    const stripped = line.trim()

    // Rule 1: H1 → central topic (strip leading "# ")
    if (line.startsWith('# ')) {
      out.push(line.slice(2))
      continue
    }

    // Rule 2: H2 → blank line + root-level topic
    if (line.startsWith('## ')) {
      out.push('')
      out.push('- ' + line.slice(3).trim())
      continue
    }

    // Rule 3: H3 → 4-space-indented subtopic
    if (line.startsWith('### ')) {
      out.push('    - ' + line.slice(4).trim())
      continue
    }

    // Rule 4: bare "---" separator → drop
    if (stripped === '---') {
      continue
    }

    // Rule 5: Markdown table rows → drop
    if (stripped.startsWith('|')) {
      continue
    }

    // Rule 6: top-level **Key:** value → "- Key: value" with URL wrapping.
    // The trailing-strip mirrors Python's `.rstrip(": ")` — repeatedly remove
    // any combination of ":" and " " characters from the end, so empty values
    // collapse "- Foo: " to "- Foo" without leaving stray punctuation.
    const boldMeta = stripped.match(BOLD_META_RE)
    if (boldMeta && !line.startsWith(' ') && !line.startsWith('\t')) {
      const key = boldMeta[1].trim()
      const val = boldMeta[2].trim().replace(URL_RE, '[L:$1]')
      const node = `- ${key}: ${val}`.replace(/[: ]+$/, '')
      out.push(node)
      continue
    }

    // Rule 7: rewrite any leading "* " bullet (at any indent) to "- "
    out.push(line.replace(LEADING_STAR_RE, '$1- '))
  }

  return out.join('\n')
}
```

A note on Rule 6 trailing-cleanup: the Python uses `.rstrip(": ")` which strips any combination of `:` and space chars from the right. The JS `.replace(/:?\s*$/, '')` matches an optional trailing colon plus any trailing whitespace and is equivalent for the inputs we care about (`"- Feature: "` → `"- Feature"`, `"- Feature: BCIN-7624"` → `"- Feature: BCIN-7624"`).

- [ ] **Step 2: Run the unit tests to verify they all pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.test.mjs`

Expected: PASS for every test (~15 tests, all green).

- [ ] **Step 3: Commit the implementation**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs
git commit -m "feat(qa-plan-orchestrator): add xmindmarkConverter.mjs (Node port of convert_to_xmindmark.py)"
```

---

### Task 3: Add the BCIN-7624 fixture pair

Copy the operator-validated input/output pair from the live BCIN-7624 run into a committed fixtures directory the tests can rely on.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.md`
- Create: `skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.xmindmark`

- [ ] **Step 1: Create the fixtures directory and copy both files**

Run from repo root:

```bash
mkdir -p skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark
cp /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-7624/qa_plan_final.md \
   skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.md
cp /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-7624/qa_plan_final.xmindmark \
   skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.xmindmark
```

Expected: Both files exist under the fixtures dir. Confirm with:

```bash
wc -l skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.{md,xmindmark}
```

The line counts should match what the operator ran (currently `qa_plan_final.md` is 778 lines and `qa_plan_final.xmindmark` is 763 lines — re-check at copy time, the source files may have evolved).

- [ ] **Step 2: Commit the fixtures**

```bash
git add skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.md \
        skills/qa-plan-orchestrator/scripts/test/fixtures/xmindmark/qa_plan_final.xmindmark
git commit -m "test(qa-plan-orchestrator): add BCIN-7624 xmindmark fixture pair"
```

---

### Task 4: Add the failing golden-file equivalence test

The unit tests cover every rule in isolation. The golden test locks in 1:1 byte parity with the Python converter on a real run — if the future refactor breaks even one row of a table, this test catches it.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.golden.test.mjs`

- [ ] **Step 1: Write the failing golden test**

```js
// Golden-file equivalence test: convertMarkdownToXmindmark must produce byte-identical
// output to the validated BCIN-7624 fixture pair (originally generated by the
// Python convert_to_xmindmark.py and accepted by the operator).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { convertMarkdownToXmindmark } from '../lib/xmindmarkConverter.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = join(__dirname, 'fixtures', 'xmindmark')

describe('convertMarkdownToXmindmark — golden file', () => {
  it('matches the BCIN-7624 fixture exactly', () => {
    const md = readFileSync(join(FIXTURE_DIR, 'qa_plan_final.md'), 'utf8')
    const expected = readFileSync(join(FIXTURE_DIR, 'qa_plan_final.xmindmark'), 'utf8')
    const actual = convertMarkdownToXmindmark(md)
    expect(actual).toBe(expected)
  })
})
```

- [ ] **Step 2: Run the golden test to confirm it passes (since the converter and fixtures already exist)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.golden.test.mjs`

Expected: PASS. If the comparison fails, do not edit the converter to "fit" the fixture — instead, diff the actual vs expected output (vitest shows the diff) and decide whether the difference indicates a converter bug or a fixture drift since the operator ran it. In nearly every case it will pass first try, because the converter is a faithful port of the script that produced the expected file.

If it fails for a real reason: revisit Task 2 Step 1 and reconcile against the Python source ([skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py](../../../skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py)) before continuing.

- [ ] **Step 3: Commit the golden test**

```bash
git add skills/qa-plan-orchestrator/scripts/test/xmindmarkConverter.golden.test.mjs
git commit -m "test(qa-plan-orchestrator): golden-file equivalence test for xmindmarkConverter"
```

---

### Task 5: Wire the converter into `runPhase7`

Phase 7 currently promotes the chosen draft to `qa_plan_final.md`, writes the finalization record, generates the summary, then notifies Feishu/Teams. The conversion step lands between the summary write (line 375) and the Feishu try/catch (line 381). On failure it logs and falls through; the canonical `.md` is already on disk and notifications must not be blocked.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1-2` (add `appendFile` to the `node:fs/promises` import)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (add a new import for the converter near the existing helper imports around line 29)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:375-381` (insert the conversion step + the new completion log line after `PHASE_7_COMPLETE` at line 406)

- [ ] **Step 1: Add `appendFile` to the existing `node:fs/promises` import**

Find this line at the top of `runPhase.mjs` (currently line 2):

```js
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
```

Replace with:

```js
import { appendFile, copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
```

- [ ] **Step 2: Import the converter alongside the other helper imports**

Find this line near the other helper imports (currently line 29):

```js
import { buildWikiQueryTexts, formatWikiKnowledgeArtifact } from './wikiHelpers.mjs'
```

Insert the new import directly below it:

```js
import { convertMarkdownToXmindmark } from './xmindmarkConverter.mjs'
```

- [ ] **Step 3: Insert the conversion block in `runPhase7`**

This step also refactors the existing `.md` archival so that both `.md` and `.xmindmark` archives use the *same* `nowCompactTimestamp()` value (per spec design.md §"Phase 7 integration → Re-run archival"). Without this, the two archive filenames could differ by one whole-second tick on slow disks.

Find this block in `runPhase7` (currently lines 360-381):

```js
  const sourcePath = await selectPromotionSource(runDir, state.task)
  const finalPath = join(runDir, 'qa_plan_final.md')
  if (await fileExists(finalPath)) {
    const archiveName = `qa_plan_final_${nowCompactTimestamp()}.md`
    await rename(finalPath, join(runDir, archiveName))
  }

  await copyFile(sourcePath, finalPath)
  const lineage = await buildFinalizationLineage(featureId, runDir)
  await writeFile(
    join(runDir, 'context', `finalization_record_${featureId}.md`),
    `# Finalization Record\n\n- Source: ${sourcePath}\n- Promoted at: ${new Date().toISOString()}\n\n## Supporting Context Lineage\n${lineage.supporting}\n\n## Deep Research Lineage\n${lineage.research}\n`,
    'utf8'
  )

  await generateFinalPlanSummaryFromRunDir(featureId, runDir)

  state.task.current_phase = 'phase_7_finalization'
  state.task.overall_status = 'completed'
  state.run.finalized_at = new Date().toISOString()

  let notifyWarning = ''
```

Replace with:

```js
  const sourcePath = await selectPromotionSource(runDir, state.task)
  const finalPath = join(runDir, 'qa_plan_final.md')
  const archiveTimestamp = nowCompactTimestamp()
  if (await fileExists(finalPath)) {
    const archiveName = `qa_plan_final_${archiveTimestamp}.md`
    await rename(finalPath, join(runDir, archiveName))
  }

  await copyFile(sourcePath, finalPath)
  const lineage = await buildFinalizationLineage(featureId, runDir)
  const finalizationRecordPath = join(runDir, 'context', `finalization_record_${featureId}.md`)
  await writeFile(
    finalizationRecordPath,
    `# Finalization Record\n\n- Source: ${sourcePath}\n- Promoted at: ${new Date().toISOString()}\n\n## Supporting Context Lineage\n${lineage.supporting}\n\n## Deep Research Lineage\n${lineage.research}\n`,
    'utf8'
  )

  await generateFinalPlanSummaryFromRunDir(featureId, runDir)

  // XMindMark companion artifact — see
  // docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md.
  // Warn-and-continue on failure: qa_plan_final.md is the canonical artifact.
  const xmindmarkPath = join(runDir, 'qa_plan_final.xmindmark')
  let xmindmarkWritten = false
  try {
    if (await fileExists(xmindmarkPath)) {
      const xmindmarkArchive = `qa_plan_final_${archiveTimestamp}.xmindmark`
      await rename(xmindmarkPath, join(runDir, xmindmarkArchive))
    }
    const finalMd = await readFile(finalPath, 'utf8')
    await writeFile(xmindmarkPath, convertMarkdownToXmindmark(finalMd), 'utf8')
    await appendFile(
      finalizationRecordPath,
      `\n## XMindMark companion\n\n- File: \`qa_plan_final.xmindmark\`\n- To render as XMind: paste the file contents into <https://markxmind.js.org/> and export.\n`,
      'utf8'
    )
    xmindmarkWritten = true
  } catch (error) {
    console.log(`XMINDMARK_CONVERT_FAILED: ${error.message}`)
  }

  state.task.current_phase = 'phase_7_finalization'
  state.task.overall_status = 'completed'
  state.run.finalized_at = new Date().toISOString()

  let notifyWarning = ''
```

- [ ] **Step 4: Emit the new completion log after the existing `PHASE_7_COMPLETE` line**

Find this line in `runPhase7` (currently line 406):

```js
  console.log(`PHASE_7_COMPLETE: ${finalPath}`)
```

Insert directly below it:

```js
  if (xmindmarkWritten) {
    console.log(`PHASE_7_COMPLETE_XMINDMARK: ${xmindmarkPath}`)
  }
```

- [ ] **Step 5: Run the entire orchestrator test suite to confirm nothing regressed**

Run: `npm run test:vitest -- skills/qa-plan-orchestrator`

Expected: All existing tests pass, the new unit and golden tests from Tasks 1–4 also pass. There should be no failures attributable to the Phase 7 changes — `runPhase.test.mjs` exercises Phase 7's promotion and notification path and will surface any regression in the existing flow.

If a Phase 7 test fails: read the failure carefully. The most likely cause is a typo introduced by the edit (verify the import is correctly spelled and the `xmindmarkWritten` variable name matches between the try/catch and the log block).

- [ ] **Step 6: Commit the integration**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs
git commit -m "feat(qa-plan-orchestrator): emit qa_plan_final.xmindmark in Phase 7"
```

---

### Task 6: Update SKILL.md to document the new artifact

Surface the new artifact in the operator-facing docs.

**Files:**
- Modify: `skills/qa-plan-orchestrator/SKILL.md:75` (Output directory tree)

- [ ] **Step 1: Add the new line to the Output tree**

Find this line in `SKILL.md` (currently line 75):

```
├── qa_plan_final.md                  ← promoted final plan
```

Replace with these two lines:

```
├── qa_plan_final.md                  ← promoted final plan (canonical)
├── qa_plan_final.xmindmark           ← XMindMark companion: paste into https://markxmind.js.org/ to render as XMind
```

- [ ] **Step 2: Commit the docs update**

```bash
git add skills/qa-plan-orchestrator/SKILL.md
git commit -m "docs(qa-plan-orchestrator): document qa_plan_final.xmindmark artifact"
```

---

### Task 7: Delete the Python converter

The Node module is now the single source of truth. The Python script can be recovered from git history if anyone ever needs it.

**Files:**
- Delete: `skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py`

- [ ] **Step 1: Remove the file**

```bash
git rm skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py
```

- [ ] **Step 2: Confirm nothing in the repo still references it**

Run: `grep -rn "convert_to_xmindmark" --include='*.mjs' --include='*.md' --include='*.sh' --include='*.json' --include='*.py' .`

Expected: The only remaining hits should be (a) historical references in CHANGELOG entries you have not yet written, (b) the spec at `docs/superpowers/specs/2026-04-27-qa-plan-orchestrator-xmindmark-design.md` (which mentions it by name in the Cleanup section), (c) per-run output copies under `output/qa-plan-orchestrator/<ISSUE_KEY>/convert_to_xmindmark.py` if any (those are operator artifacts and stay), and (d) this implementation plan. There must be no references in `skills/`, `lib/`, or test files.

If a reference is found in active code: stop, restore the file with `git restore --staged --worktree skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py`, and add a task above this one to clean up the reference first.

- [ ] **Step 3: Commit the deletion**

```bash
git commit -m "chore(qa-plan-orchestrator): remove convert_to_xmindmark.py (replaced by Node port)"
```

---

### Task 8: Add CHANGELOG entry

Document the new artifact and the script removal so the next release notes are accurate.

**Files:**
- Modify: `CHANGELOG.md:1-3` (insert a new `[Unreleased]` section above the most recent version)

- [ ] **Step 1: Add the new entry at the top of CHANGELOG.md**

Find the top of `CHANGELOG.md`:

```markdown
# Changelog

## [0.13.4.0] - 2026-04-26
```

Replace with:

```markdown
# Changelog

## [Unreleased]

### Added
- **`xmindmarkConverter.mjs`**: Pure helper that converts `qa_plan_final.md` (standard Markdown) into XMindMark text suitable for <https://markxmind.js.org/>. Phase 7 of `qa-plan-orchestrator` now writes a `qa_plan_final.xmindmark` companion next to `qa_plan_final.md` on every successful finalization, and emits a `PHASE_7_COMPLETE_XMINDMARK: <path>` log line. A `## XMindMark companion` trailer is appended to `finalization_record_<id>.md`. Conversion failure logs `XMINDMARK_CONVERT_FAILED:` and does not block notifications or completion.

### Removed
- **`skills/qa-plan-orchestrator/scripts/convert_to_xmindmark.py`**: Replaced by `xmindmarkConverter.mjs`. The Node port is byte-identical on the BCIN-7624 fixture (locked in by `xmindmarkConverter.golden.test.mjs`).

## [0.13.4.0] - 2026-04-26
```

- [ ] **Step 2: Commit the CHANGELOG**

```bash
git add CHANGELOG.md
git commit -m "docs: changelog for qa-plan-orchestrator xmindmark companion artifact"
```

---

### Task 9: Final verification

Run the full test suite end-to-end and verify the working tree is clean.

- [ ] **Step 1: Run the full vitest suite**

Run: `npm run test:vitest`

Expected: Every test green. The new tests (`xmindmarkConverter.test.mjs` and `xmindmarkConverter.golden.test.mjs`) appear in the output and pass. No existing tests regress.

- [ ] **Step 2: Run the bash test suite**

Run: `npm run test:bash`

Expected: All bats tests pass (no bash-side coverage for this change, but the suite must still go green).

- [ ] **Step 3: Verify git is clean**

Run: `git status`

Expected: `nothing to commit, working tree clean`. `git log --oneline -10` should show your eight commits (one per task above) on top of the worktree's branch tip.

---

## Out-of-scope (deliberately not in this plan)

These were considered during brainstorming and explicitly excluded — do **not** add them to this plan or to the implementation:

- Auto-export to `.xmind` binary via the markxmind CLI. Operator pastes into the web tool.
- Surfacing the `.xmindmark` filename in Feishu / Teams notification cards. Recipients have no filesystem access.
- New env vars, CLI flags, opt-out switches.
- New keys in `task.json` or `run.json`. The file lives next to the `.md` and is regenerated on every run.
- Cost-tracking entries for the conversion. No LLM calls, nothing to track.
- A Phase 7 subprocess integration test. The unit tests + golden test cover the conversion behavior; `runPhase.test.mjs` covers the surrounding flow.

If a future requirement justifies any of these, write a separate plan.
