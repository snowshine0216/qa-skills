# Evals and QPO Teammate Presentation Implementation Plan

> **For agentic workers:** Use `superpowers:subagent-driven-development` to execute this plan one task at a time. The parent remains the orchestrator; each bounded code task is owned by an implementer.

**Goal:** Build a polished, self-contained white-theme HTML presentation that helps teammates inspect the two local tools, reason about evals and LLM judges, compare QPO workflow candidates, and discuss per-document DeepSeek Pro + Grok 4.6 analysis.

**Architecture:** A static, framework-free presentation under `docs/presentations/evals-qpo-teammate/`. Semantic slide content lives in `index.html` so the document remains readable without JavaScript. Immutable registries and evidence data live in `src/content.js`; pure statistical functions live in `src/statistics.js`; a small reducer-driven controller in `src/deck.js` adds keyboard, hash, overview, and speaker-notes behavior. CSS owns the white lab-notebook visual system, responsive reading mode, print layout, and accessibility states.

**Tech stack:** HTML5, modern CSS, browser-native ES modules, Vitest, JSDOM, Playwright CLI, local WOFF2 fonts.

## Global constraints

- Work only on `codex/evals-qpo-presentation`; do not modify the user's unrelated `.codex/config.toml` or `output.tar.gz`.
- Use TDD: add the failing test before each implementation slice.
- Keep functions pure and arguments immutable; confine DOM and history side effects to `initDeck()`.
- Do not add a frontend framework, package dependency, build step, CDN asset, iframe, or analytics.
- Preserve all five requested links as visible, clickable references:
  - `http://127.0.0.1:4317/`
  - `http://127.0.0.1:4319/`
  - `https://hamel.dev/blog/posts/evals-faq/`
  - `https://hamel.dev/blog/posts/llm-judge/`
  - `https://mp.weixin.qq.com/s/xkC1aenHFNSH2BxyzLDfcA`
- Preserve all three requested QPO result roots as visible text:
  - `output/qa-plan-orchestrator-static-streamlined-v6`
  - `output/qa-plan-orchestrator-ablation-v4`
  - `output/qa-plan-orchestrator-dynamic-template-v5`
- Label evidence honestly: official repository result, derived calculation, proposed experiment, or pending measurement.
- Save browser evidence beneath `output/playwright/evals-qpo-teammate/`; do not commit generated screenshots.

## Context

The approved presentation design is in `docs/superpowers/specs/2026-08-14-evals-qpo-teammate-presentation-design.md`. It defines a 19-slide, 25–30 minute teammate briefing plus four appendix sections. The story progresses from local observation, through eval design and judge reliability, to QPO workflow evidence and a proposed per-document multi-model analysis.

The local tools are intentionally represented as schematics and checklists rather than embedded live pages:

- Run Trace (`:4317`) moves from feature board to run timeline, run detail, and artifact viewer.
- Knowledge Ops (`:4319`) moves across inventory, review, sync, evaluations, golden plans, retrieval lab, glossary, and activity.

The QPO evidence comes from the three output roots above plus repository evidence files. The S4 reliability panel is a transparent derived calculation from `output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/runs/s4-repeat-r3-3/semantic_comparison.json`, not an official benchmark headline.

## Decisions likely to change

| Decision | Initial choice | Why | Revisit trigger |
|---|---|---|---|
| Document fallback | Author semantic slide bodies in `index.html` | Content and links remain readable when JavaScript fails | A build pipeline becomes acceptable |
| Deep links | `#slide=N`, one-based | Human-readable, shareable, no router dependency | Presentation is embedded in another host router |
| Layout | 16:9 stage on desktop; scrolling reading mode at `<=760px` | Projector clarity and practical phone access | Real meeting hardware needs a different aspect ratio |
| Fonts | Reference existing local WOFF2 files through relative paths | No duplicated binaries or network dependency | Presentation is exported outside the repository |
| Local apps | Use concise schematics plus live links | Avoid brittle screenshots and iframe restrictions | Stable, approved product captures are provided |
| Statistics | Compute from a checked fixture with pure functions | Makes formulas and values auditable | The source artifact schema changes |
| Bootstrap | Fixed seed, 20,000 paired resamples, documented percentile rule | Reproducible interval | Benchmark protocol mandates another method |
| Browser evidence | Playwright CLI screenshots, not a permanent E2E spec | Right-sized for a static artifact | The deck becomes a maintained product surface |

## Assumptions and open questions

- The audience can access localhost ports 4317 and 4319 during the talk; the deck still explains them when those services are offline.
- “DS Pro” means the DeepSeek Pro configuration available to the team. No measured DS Pro result is claimed; the deck presents a proposed paired analysis.
- “Grok 4.6” is described according to the repository's current Grok dispatch documentation and parent-attested receipt model.
- The production QPO result remains the control/reference; simplified candidates are not framed as replacements without evidence.
- If a source value conflicts with the approved design during implementation, stop and update the design/plan rather than silently selecting a number.

## Out of scope

- Starting, changing, or testing the services on ports 4317 and 4319.
- Re-running QPO benchmarks or generating new model judgments.
- Publishing or hosting the presentation externally.
- Adding real DS Pro leaderboard values without traceable evidence.
- Copying full external articles into the repository.
- Editing QPO workflow implementation or benchmark data.

## Target file structure

```text
docs/presentations/evals-qpo-teammate/
├── index.html
├── styles.css
├── styles/
│   ├── tokens.css
│   ├── base.css
│   ├── layout.css
│   ├── components.css
│   ├── diagrams.css
│   ├── overlays.css
│   ├── responsive.css
│   └── print.css
├── src/
│   ├── content.js
│   ├── deck.js
│   └── statistics.js
└── test/
    ├── content.test.mjs
    ├── deck.test.mjs
    ├── statistics.test.mjs
    └── fixtures/
        └── s4-repeat-r3-3-pairs.json
```

---

## Task 1: Make the derived judge statistics reproducible

**Files:**

- Create: `docs/presentations/evals-qpo-teammate/src/statistics.js`
- Create: `docs/presentations/evals-qpo-teammate/test/statistics.test.mjs`
- Create: `docs/presentations/evals-qpo-teammate/test/fixtures/s4-repeat-r3-3-pairs.json`
- Source: `output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/runs/s4-repeat-r3-3/semantic_comparison.json`

### Step 1: Add the frozen fixture

Project the 53 paired semantic labels from the source artifact into a compact immutable JSON fixture. Include:

- `source_path`
- `source_sha256`
- `pairs`, each with only a stable row identifier, expected label, and observed label

Do not hand-invent rows. Confirm the projected fixture contains exactly 53 pairs and that its source digest matches the current artifact.

### Step 2: Write failing statistical tests

Test these exported pure functions:

```js
agreementRate(pairs)
wilsonInterval(successes, total, z = 1.959963984540054)
cohenKappa(pairs)
bootstrapKappaInterval(pairs, { iterations, seed, lowerQuantile, upperQuantile })
```

Acceptance values for the frozen 53-pair fixture:

| Metric | Expected value |
|---|---:|
| Agreement count | `43 / 53` |
| Agreement rate | `0.8113207547` |
| Wilson 95% lower | `0.6864` |
| Wilson 95% upper | `0.8941` |
| Unweighted four-class Cohen's kappa | `0.7128927411` |
| Expected agreement used by kappa | `0.3428266287` |
| Bootstrap iterations | `20,000` |
| Bootstrap seed | `0x12345678` |
| Paired-row bootstrap 95% lower | `0.5488232349` |
| Paired-row bootstrap 95% upper | `0.8577563070` |

Also test invalid empty input, mismatched pair shapes, and single-class degenerate data. The API must return new frozen result objects and never mutate `pairs` or options.

Run the test and confirm it fails because the module does not exist:

```bash
npx vitest run docs/presentations/evals-qpo-teammate/test/statistics.test.mjs
```

### Step 3: Implement the smallest pure statistical module

Use named helpers for:

- input validation
- label-frequency tables
- observed and expected agreement
- a deterministic 32-bit LCG
- paired resampling
- percentile selection using `floor(p * (B - 1))`

Return both the headline statistic and supporting counts/proportions needed by the slide. Keep I/O out of this module.

### Step 4: Verify and commit

```bash
npx vitest run docs/presentations/evals-qpo-teammate/test/statistics.test.mjs
node --check docs/presentations/evals-qpo-teammate/src/statistics.js
git diff --check
git add docs/presentations/evals-qpo-teammate/src/statistics.js \
  docs/presentations/evals-qpo-teammate/test/statistics.test.mjs \
  docs/presentations/evals-qpo-teammate/test/fixtures/s4-repeat-r3-3-pairs.json
git commit -m "test: make QPO judge statistics reproducible"
```

---

## Task 2: Author the semantic presentation and evidence registry

**Files:**

- Create: `docs/presentations/evals-qpo-teammate/index.html`
- Create: `docs/presentations/evals-qpo-teammate/src/content.js`
- Create: `docs/presentations/evals-qpo-teammate/test/content.test.mjs`

### Step 1: Write failing content-contract tests

Load `index.html` with JSDOM and assert:

- exactly 19 `article[data-slide]` elements numbered 1–19
- exactly four appendix sections
- every slide has a unique ID, heading, short kicker, and speaker-note region
- each of the five required URLs appears at least twice: once in the main narrative and once in references/appendix
- each of the three result roots appears verbatim
- all evidence cards expose one of the allowed status labels
- headings, paragraphs, evidence, and links remain present without running JavaScript
- no external script, stylesheet, font, iframe, or image URL is introduced

Import `content.js` and assert that its immutable registry matches the 19 HTML slide IDs and titles.

Run and confirm the missing files cause failure:

```bash
npx vitest run docs/presentations/evals-qpo-teammate/test/content.test.mjs
```

### Step 2: Build the immutable registry

Export frozen values from `src/content.js`:

```js
SLIDES
LEADERBOARD_ROWS
REQUIRED_LINKS
QPO_RESULT_ROOTS
EVIDENCE_LABELS
```

Use this slide sequence:

1. From Runs to Reliable Decisions
2. Today’s Route
3. Why We Built This
4. The Observation Loop
5. Run Trace: What Happened?
6. How to Check a Run
7. Knowledge Ops: What Do We Know?
8. How to Check Knowledge
9. How to Analyze a Result
10. Evals as a Product Discipline
11. LLM-as-a-Judge: Measure the Judge
12. QPO: Why the Current Workflow Exists
13. Consolidated Leaderboard
14. What Each Simplification Taught Us
15. Why Dynamic Template v5 Is the Reference Candidate
16. Per-Document DeepSeek Pro + Grok 4.6
17. DeepSeek Harness: The Organizing Analogy
18. A Practical Team Workflow
19. Takeaways and Discussion

The registry is navigation metadata, not a second copy of prose content.

### Step 3: Author all semantic slide content

Write the full approved narrative into `index.html`, including:

- a persistent source rail with visible live links
- presenter notes for every slide
- local-tool inspection checklists and schematics
- the Hamel evals organizing loop: error analysis → targeted evals → improvement → regression protection
- the judge panel with human calibration, confusion inspection, confidence intervals, and Cohen's kappa
- the QPO candidate comparison and the three result roots
- the consolidated leaderboard:

| Candidate | Coverage / reference | Quality | Calls | Runtime | Estimated tokens | Status |
|---|---:|---:|---:|---:|---:|---|
| Production control | 100% reference | 97/100 | 20 | 1h 59m 25s | 60,049 | Official control |
| Dynamic template v5 | 72.12% median | 85/100 | 4 | 31m 02.675s | 31,597 median | Reference candidate |
| Static S4 v6 | 56.60% | 52.94/100 | 4 generation + 2 evaluation | 56m 12.656s | 75,009 median | Simplified candidate |
| Dynamic ablation v4 | 48.98% | 62/100 | 2 | 7m 20s | Unmeasured | Ablation |
| Template-only | 46.10% | 55/100 | 1 | 5m 37s | Unmeasured | Title gate failed |

- a clear note that incompatible cohort summaries are not silently averaged
- a per-document experiment that runs both DeepSeek Pro and Grok 4.6 against the same document/evidence packet, preserves independent receipts, compares coverage/disagreements, and sends high-impact disagreement to human review
- the DeepSeek Harness analogy: Agent = Model + Harness; plugin-style tools; small kernel; append-only event history; temporal and spatial composability; standard/PTC/minimal/creation modes
- a references appendix with every required link and repository evidence path

Every claim must carry a nearby source/status label. Do not quote external articles beyond short labels; paraphrase their ideas.

### Step 4: Verify and commit

```bash
npx vitest run docs/presentations/evals-qpo-teammate/test/content.test.mjs
node --check docs/presentations/evals-qpo-teammate/src/content.js
git diff --check
git add docs/presentations/evals-qpo-teammate/index.html \
  docs/presentations/evals-qpo-teammate/src/content.js \
  docs/presentations/evals-qpo-teammate/test/content.test.mjs
git commit -m "feat: author evals and QPO presentation content"
```

---

## Task 3: Add deterministic presentation navigation

**Files:**

- Create: `docs/presentations/evals-qpo-teammate/src/deck.js`
- Create: `docs/presentations/evals-qpo-teammate/test/deck.test.mjs`
- Modify: `docs/presentations/evals-qpo-teammate/index.html`

### Step 1: Write failing reducer and DOM tests

Test the pure API:

```js
createDeckState({ slideCount, initialSlide })
reduceDeckState(state, action)
slideNumberFromHash(hash, slideCount)
hashForSlide(slideNumber)
```

Cover:

- next/previous clamp at boundaries
- first/last navigation
- direct `GOTO`
- overview and speaker-note toggles
- `Escape` closing overlays without moving the slide
- malformed, zero, negative, and too-large hashes
- immutability of state and action inputs

With JSDOM, test `initDeck(document, window)` for:

- active slide, `aria-hidden`, counter, progress, and URL hash synchronization
- Arrow keys, PageUp/PageDown, Home/End, and Space
- visible button controls
- hash-change response
- cleanup removing listeners
- no interception while focus is inside an interactive element

### Step 2: Implement the pure state machine and boundary adapter

Keep reducer actions explicit:

```text
NEXT, PREVIOUS, FIRST, LAST, GOTO,
TOGGLE_OVERVIEW, TOGGLE_NOTES, CLOSE_OVERLAYS
```

`initDeck()` may query the DOM, register events, render state, and update history. Everything else remains deterministic and side-effect free. Use progressive enhancement: add a `js` class only after initialization so the unenhanced document remains scrollable.

### Step 3: Add accessible controls

Add labeled previous/next buttons, slide counter, progress indicator, overview button, notes button, and a concise keyboard-help dialog. Ensure controls are real buttons, focusable, and usable without hover.

### Step 4: Verify and commit

```bash
npx vitest run docs/presentations/evals-qpo-teammate/test/deck.test.mjs
node --check docs/presentations/evals-qpo-teammate/src/deck.js
git diff --check
git add docs/presentations/evals-qpo-teammate/index.html \
  docs/presentations/evals-qpo-teammate/src/deck.js \
  docs/presentations/evals-qpo-teammate/test/deck.test.mjs
git commit -m "feat: add accessible presentation navigation"
```

---

## Task 4: Implement the white lab-notebook visual system

**Files:**

- Create: `docs/presentations/evals-qpo-teammate/styles.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/tokens.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/base.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/layout.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/components.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/diagrams.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/overlays.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/responsive.css`
- Create: `docs/presentations/evals-qpo-teammate/styles/print.css`
- Modify: `docs/presentations/evals-qpo-teammate/index.html`
- Modify: `docs/presentations/evals-qpo-teammate/test/content.test.mjs`
- Modify: `docs/presentations/evals-qpo-teammate/src/deck.js`
- Modify: `docs/presentations/evals-qpo-teammate/test/deck.test.mjs`
- Reuse: `tools/knowledge-dashboard/static/assets/fonts/*.woff2`

### Step 1: Extend the failing structural tests

Assert that:

- the local stylesheet is linked
- all controls have accessible names
- the page contains one `main`, one slide deck, one source rail, and one control bar
- every decorative SVG has `aria-hidden="true"`
- all meaningful SVGs have an accessible title or text alternative
- status is never conveyed by color alone
- the default desktop CSS leaves the complete no-JavaScript document readable
- mobile reading mode removes `hidden` and `aria-hidden` from every slide after JavaScript initializes, and returning to desktop restores one active slide

### Step 2: Implement the visual tokens and components

Use the approved palette:

```css
--paper: #f6f4ed;
--ink: #121212;
--evidence-blue: #1457d9;
--signal-orange: #f05a28;
```

Reference Bricolage Grotesque and Source Code Pro from `../../../tools/knowledge-dashboard/static/assets/fonts/`. Build reusable CSS components for:

- slide stage and chrome
- evidence/status chips
- source rail
- metric cards and leaderboard table
- flow and architecture diagrams
- callouts, checklists, and speaker notes
- overview grid and keyboard dialog

Keep `styles.css` as a small local-import entry point. Split the visual system across the focused files under `styles/`; every CSS file must remain at or below 200 lines.

Keep the page bright and editorial: large type, fine rules, visible evidence labels, restrained blue/orange accents, no gradients, no fake browser chrome, and no generic card wall.

### Step 3: Add responsive, motion, and print behavior

- Desktop: centered 16:9 stage with no vertical clipping at 1440×900.
- Mobile `<=760px`: switch to a continuous reading document, keep all links usable, hide nonessential deck chrome, and avoid horizontal overflow at 390×844.
- Mobile accessibility: listen for breakpoint changes in `initDeck()`, expose all visible slides to the accessibility tree in reading mode, restore the desktop active-slide state when leaving it, and remove the media listener during cleanup.
- Reduced motion: remove nonessential transitions.
- Print: one slide per landscape page, full URLs visible in references, controls and notes excluded.
- Keyboard focus: high-contrast `:focus-visible` ring on every interactive control.

### Step 4: Verify and commit

```bash
npx vitest run docs/presentations/evals-qpo-teammate/test/content.test.mjs
npx vitest run docs/presentations/evals-qpo-teammate/test/deck.test.mjs
find docs/presentations/evals-qpo-teammate -name '*.css' -print0 | xargs -0 wc -l
git diff --check
git add docs/presentations/evals-qpo-teammate/index.html \
  docs/presentations/evals-qpo-teammate/styles.css \
  docs/presentations/evals-qpo-teammate/styles \
  docs/presentations/evals-qpo-teammate/src/deck.js \
  docs/presentations/evals-qpo-teammate/test/content.test.mjs \
  docs/presentations/evals-qpo-teammate/test/deck.test.mjs
git commit -m "style: add white lab-notebook presentation theme"
```

---

## Task 5: Integrate the statistics and complete browser verification

**Files:**

- Modify: `docs/presentations/evals-qpo-teammate/index.html`
- Modify: `docs/presentations/evals-qpo-teammate/src/deck.js`
- Modify: presentation tests as needed for integration defects only
- Create evidence only: `output/playwright/evals-qpo-teammate/*.png`

### Step 1: Render the derived reliability panel

Import the frozen fixture data into the document as JSON or a small generated literal, call the tested statistical module, and populate slide 11. The static HTML fallback must already contain the rounded values, while JavaScript verifies/replaces them from the calculation.

Display:

- 43/53 agreement (81.13%)
- Wilson 95% CI: 68.64%–89.41%
- Cohen's kappa: 0.713
- paired-row bootstrap 95% CI: 0.549–0.858
- “Derived, non-official” status
- the exact source artifact path and method note

If calculation and fallback values diverge beyond their stated rounding, show an inline data-integrity warning rather than silently displaying stale content.

### Step 2: Run focused and repository verification

```bash
npx vitest run docs/presentations/evals-qpo-teammate/test/*.test.mjs
node --check docs/presentations/evals-qpo-teammate/src/content.js
node --check docs/presentations/evals-qpo-teammate/src/deck.js
node --check docs/presentations/evals-qpo-teammate/src/statistics.js
npm test
git diff --check
```

All commands must exit 0. If repository-wide tests fail for a pre-existing reason, record the exact command/output and prove the focused presentation suite still passes; do not claim the full gate passed.

### Step 3: Serve the real artifact

```bash
python3 -m http.server 4327 --directory docs/presentations/evals-qpo-teammate
```

Use `/Users/xuyin/.agents/skills/playwright/scripts/playwright_cli.sh` for the browser checks. Do not verify from `file://` because ES module and history behavior differs.

### Step 4: Verify representative desktop flows

At 1440×900:

- open `http://127.0.0.1:4327/`
- confirm slide 1 renders with no console errors
- click Next and verify URL/counter/progress change
- use keyboard shortcuts through several slides
- direct-load `#slide=11` and verify the reliability metrics and derived label
- direct-load `#slide=13` and verify all five leaderboard rows fit and remain readable
- open/close overview, notes, and keyboard-help overlays
- open each required external/local link in a new tab or confirm its exact href without navigating away
- save screenshots:
  - `output/playwright/evals-qpo-teammate/desktop-cover.png`
  - `output/playwright/evals-qpo-teammate/desktop-judge.png`
  - `output/playwright/evals-qpo-teammate/desktop-leaderboard.png`

### Step 5: Verify mobile reading mode

At 390×844:

- reload the root URL
- confirm all 19 slides are in continuous document order
- confirm no horizontal overflow
- confirm source links and controls remain tappable
- confirm the leaderboard has an intentional, usable overflow treatment
- save `output/playwright/evals-qpo-teammate/mobile-reading.png` as a full-page screenshot

Inspect every saved image with `view_image`. Fix any clipping, collision, tiny type, low contrast, or generic/repetitive composition, then repeat affected tests and captures.

### Step 6: Final commit

```bash
git status --short
git diff --check
git add docs/presentations/evals-qpo-teammate
git commit -m "feat: complete evals and QPO teammate presentation"
```

Do not stage `output/playwright/`, `.codex/config.toml`, or `output.tar.gz`.

---

## Verification matrix

### Automated verification

| Gate | Command | Required result |
|---|---|---|
| Statistical correctness | `npx vitest run .../statistics.test.mjs` | Exact frozen metrics and validation cases pass |
| Content contract | `npx vitest run .../content.test.mjs` | 19 slides, 4 appendices, links, roots, and fallback content pass |
| Navigation behavior | `npx vitest run .../deck.test.mjs` | Reducer, hash, keyboard, controls, and cleanup pass |
| Syntax | `node --check` on all three modules | Exit 0 |
| Repository regression | `npm test` | Exit 0, or documented pre-existing failure |
| Patch hygiene | `git diff --check` | No whitespace errors |

### Eyeball verification

| Surface | Evidence | Acceptance criteria |
|---|---|---|
| Cover | `desktop-cover.png` | Strong hierarchy, white theme, no clipped stage |
| Judge metrics | `desktop-judge.png` | CI and kappa are prominent, method/status readable |
| Leaderboard | `desktop-leaderboard.png` | Five rows readable; v5 emphasis does not distort evidence |
| Mobile reading | `mobile-reading.png` | All content flows, links work, no page-level horizontal overflow |

### Coverage map

| User agenda item | Slides | Verification |
|---|---|---|
| Why we built it | 3–4 | Content contract + cover/flow inspection |
| How to check each local tool | 5–8 | Required localhost links + manual href checks |
| How to analyze | 9 | Content contract + visual inspection |
| Evals FAQ organizing idea | 10 | Required link + source label |
| LLM judge, confidence interval, Cohen's kappa | 11 | Exact statistical tests + judge screenshot |
| Why current QPO workflow; simplified candidates | 12–15 | Three roots + leaderboard screenshot |
| Consolidated leaderboard and dynamic v5 | 13–15 | Row contract + evidence labeling |
| DeepSeek Pro + Grok 4.6 per document | 16 | Proposed-status contract + visual inspection |
| DeepSeek Harness | 17 | Required WeChat link + source label |
| Team action | 18–19 | Navigation and closing-slide inspection |

## Plan self-review checklist

- [ ] Every required link and result root is explicitly named.
- [ ] Official, derived, proposed, and pending claims cannot be confused.
- [ ] Every task begins with a failing test where behavior is testable.
- [ ] No implementation file is assigned to competing workers at the same time.
- [ ] No-JavaScript, mobile, keyboard, reduced-motion, and print use cases are covered.
- [ ] Verification includes automated gates and inspected desktop/mobile evidence.
- [ ] User-owned untracked files remain untouched.

## Execution handoff

After plan approval, execute with `superpowers:subagent-driven-development`: assign one implementer per task in sequence, review each diff and verification result before dispatching the next task, and use `superpowers:verification-before-completion` before the final completion claim. Do not push or open a pull request unless the user separately asks to ship.
