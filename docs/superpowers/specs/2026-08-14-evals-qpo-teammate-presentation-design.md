# Evals and QPO Teammate Presentation Design

## Purpose

Build a 25–30 minute, white-theme HTML presentation for teammates that explains how the repository's observability and knowledge surfaces support trustworthy evaluation, then uses the measured QPO simplification experiments to justify the current workflow.

The presentation must be understandable without prior knowledge of the dashboards or the QPO experiment history. It must distinguish measured evidence, derived presentation statistics, provisional analyst judgments, and proposed future experiments.

## Audience and outcome

The primary audience is teammates who may need to inspect a run, review knowledge, interpret evaluation results, or discuss QPO workflow changes.

By the end, a teammate should be able to:

1. explain why the run-trace and Knowledge Ops consoles exist;
2. navigate the main inspection path in each console;
3. perform a basic trace-led error analysis;
4. explain how domain-expert judgments become a calibrated LLM judge;
5. explain why raw agreement alone is insufficient and how confidence intervals and Cohen's kappa improve interpretation;
6. read the consolidated QPO leaderboard without confusing provisional scores with official results;
7. explain why the production QPO workflow remains responsibility-complete;
8. describe the proposed paired DeepSeek V4 Pro and Grok 4.6 per-document experiment; and
9. relate DeepSeek Harness's modularity and event-log ideas to this repository's trace and governance layers.

## Required source links

Every supplied link appears on the relevant slide and again on the final reference slide:

- Run Trace: [http://127.0.0.1:4317/](http://127.0.0.1:4317/)
- Knowledge Ops Console: [http://127.0.0.1:4319/](http://127.0.0.1:4319/)
- Hamel Husain and Shreya Shankar, [LLM Evals FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Hamel Husain, [Using LLM-as-a-Judge For Evaluation](https://hamel.dev/blog/posts/llm-judge/)
- 数字生命卡兹克, [从0到1带你速通 DeepSeek Harness](https://mp.weixin.qq.com/s/xkC1aenHFNSH2BxyzLDfcA)

The presentation also links the three requested local experiment roots:

- `output/qa-plan-orchestrator-static-streamlined-v6`
- `output/qa-plan-orchestrator-ablation-v4`
- `output/qa-plan-orchestrator-dynamic-template-v5`

## Organizing idea

The narrative is evidence-led rather than tool-led or theory-led:

```text
Run → Inspect → Analyze → Measure → Improve → Re-run
```

The dashboards make the run and its governing knowledge inspectable. Human-led error analysis identifies meaningful failure modes. Deterministic checks or calibrated judges measure those failures. Repeated controlled experiments then support workflow decisions.

The closing equation is:

```text
Reliable agent = Model + Harness + Evaluation + Human governance
```

## Presentation structure

### Act I — Make the system inspectable

#### Slide 1 — From traces to trustworthy evals

- Establish the teammate audience and 25–30 minute scope.
- Lead with: "A model output becomes useful only when we can inspect, evaluate, compare, and govern it."
- Show the four terms `TRACE`, `KNOWLEDGE`, `EVAL`, and `DECISION` as the visual motif.

#### Slide 2 — The organizing loop

- Visualize `Run → Inspect → Analyze → Measure → Improve → Re-run` as a single horizontal flow.
- Introduce the principle that measurement comes after understanding the system's actual failure modes.

#### Slide 3 — Why we built this

- Explain the problems the two consoles address:
  - opaque agent and subagent decisions;
  - scattered inputs, prompts, outputs, gates, and cost evidence;
  - knowledge whose review or publication state is unclear;
  - generic or uncalibrated quality scores;
  - workflow simplification based on intuition instead of controlled evidence.
- Avoid implying that the dashboards themselves make a run correct; they make correctness claims inspectable.

#### Slide 4 — Two consoles, two responsibilities

- Put the two surfaces side by side:
  - Run Trace at `http://127.0.0.1:4317/`: "What happened in this run?"
  - Knowledge Ops at `http://127.0.0.1:4319/`: "What knowledge and evaluation evidence may we trust?"
- Connect them through shared evidence rather than presenting them as duplicate dashboards.
- Provide clickable `Open console ↗` controls.

#### Slide 5 — How to check a run in Run Trace

- Teach the four-level path:
  - L0: feature board and skill/status filters;
  - L1: run timeline;
  - L2: run detail, stages, gates, calls, tokens, prompts, model identity, and annotations;
  - L3: exact artifact viewer.
- Highlight the BCIN-8194 feature row and the v4, v5, and v6 skill filters as the demonstration path.
- State the dashboard's truth boundary: annotations are the only write surface; runs are not mutated or re-executed from this console.
- Include a fallback schematic so the slide remains useful when port 4317 is unavailable.

#### Slide 6 — How to check knowledge in Knowledge Ops

- Explain the teammate path across:
  - Inventory;
  - Review Center;
  - Evaluations;
  - Golden Plans; and
  - Retrieval Lab.
- Define the visible status distinction between Draft, Needs review, Needs process, Changes requested, Published, Processed, and Rejected.
- Show that evaluation cases expose the exact query, expected result, dataset, cutoff, and objective gates.
- Show that Golden Plans distinguishes candidate references from approved references.
- Include a fallback schematic so the slide remains useful when port 4319 is unavailable.

#### Slide 7 — A repeatable analysis playbook

- Present the working sequence:
  1. select a representative or failure-biased trace sample;
  2. inspect inputs, intermediate artifacts, decisions, outputs, and annotations;
  3. write observations before assigning categories;
  4. group observations into a product-specific failure taxonomy;
  5. rank categories by frequency, severity, and actionability;
  6. choose a deterministic assertion or a specialized judge;
  7. evaluate on held-out cases; and
  8. fix, add a regression case, and re-run.
- Reinforce that the first human review discovers the rubric; the LLM does not invent the business definition of quality.

### Act II — Turn observations into trustworthy measurements

#### Slide 8 — The organizing idea from the Evals FAQ

- Link the [LLM Evals FAQ](https://hamel.dev/blog/posts/evals-faq/).
- Explain the presentation's adopted ideas:
  - start with trace review led by a domain expert;
  - use error analysis to discover application-specific failure modes;
  - prefer product-specific assertions and binary evaluators over generic metric sprawl;
  - treat evaluation as an Analyze–Measure–Improve loop.
- Paraphrase rather than reproduce long source passages.

#### Slide 9 — Build an LLM judge through critique shadowing

- Link the [LLM-as-a-Judge guide](https://hamel.dev/blog/posts/llm-judge/).
- Visualize the sequence:
  `domain expert → pass/fail + critique → judge prompt/examples → held-out comparison → error analysis → refinement`.
- Explain why binary decisions plus critiques are more actionable than an arbitrary multi-dimensional 1–5 scale.
- Include dataset diversity, held-out testing, regular revalidation, and human review after material model or prompt changes.

#### Slide 10 — Agreement is not confidence

- Define the concepts in plain language:
  - raw agreement is the fraction of equal labels;
  - Cohen's kappa adjusts observed agreement for agreement expected from the two label distributions;
  - a confidence interval describes the estimate's sampling precision;
  - a confusion matrix, TPR, and TNR show which errors are hidden by one aggregate number.
- Display the kappa definition:

  ```text
  κ = (pₒ − pₑ) / (1 − pₑ)
  ```

- Do not turn kappa into an unsupported universal adjective threshold. Interpret it with the label distribution, confidence interval, disagreement examples, and operational risk.

#### Slide 11 — Derived QPO example

- Use `output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/runs/s4-repeat-r3-3/semantic_comparison.json`.
- Clearly label every value below as a derived presentation statistic, not a metric currently emitted by the harness:
  - observed agreement: `43 / 53 = 81.13%`;
  - Wilson 95% interval for agreement: approximately `68.64%–89.41%`;
  - unweighted four-class Cohen's kappa: approximately `0.713`;
  - paired-row bootstrap 95% interval for kappa with 20,000 deterministic resamples, LCG seed `0x12345678`, and percentile endpoints at `floor(p × (B − 1))`: approximately `0.549–0.858`.
- Explain the decision lesson: "Above an 80% point threshold" is not equivalent to "precisely known and operationally trustworthy."
- Include the exact source path and derivation note in presenter notes and the appendix.

### Act III — Use controlled evidence to make a QPO decision

#### Slide 12 — How the QPO simplification experiments were bounded

- Explain the shared comparison frame:
  - BCIN-8194;
  - the same frozen Jira, Confluence, GitHub/PR, Figma, wiki, and XF input families;
  - the same source snapshot identity where applicable;
  - a 53-scenario candidate reference;
  - deterministic structural gates;
  - semantic comparison;
  - repeated trials for v5 and v6; and
  - time, call, token-source, and artifact evidence.
- State prominently that the 53 scenarios remain a candidate reference, so official scores are `unscored` until human promotion.

#### Slide 13 — Consolidated leaderboard

Use a table whose columns distinguish retention, provisional analyst score, generation/evaluation calls, wall time, token provenance, structural result, and interpretation.

| Workflow | Retention | Analyst score | Calls | Wall time | Token record | Interpretation |
|---|---:|---:|---:|---:|---|---|
| Production control | 100% reference | 97/100 | 20 generation | 1h 59m 25s | 60,049 estimated | Quality ceiling |
| Dynamic-template v5 | 72.12% median | 85/100 | 4 generation | 31m 2.675s median | 31,597 estimated median | Best reduced workflow; repair used in 3/3 repeats |
| Static S4 v6 | 56.60% median | 52.94/100 median | 4 generation + 2 evaluation | 56m 12.656s median | 75,009 estimated median | Best v6 profile, but failed declared gates |
| Dynamic v4 | 48.98% | 62/100 | 2 generation | 7m 20s | unmeasured, not zero | Fast and auditable, but structurally flat |
| Template-only | 46.10% | 55/100 | 1 generation | 5m 37s | unmeasured, not zero | Fastest route; title gate and coverage failed |

The slide must visibly mark `analyst score` and `candidate reference` as provisional. It must not imply directly comparable token accounting when evaluators are included for one arm and absent or unmeasured for another.

#### Slide 14 — What each simplified candidate taught us

- Ablation v4:
  - template-only used one call and finished fastest but retained 46.10%, covered only three coarse layers, and failed the title contract;
  - dynamic v4 used two calls and retained 48.98%, but still had three coarse layers and no Journey Synthesis Table.
- Dynamic-template v5:
  - retained 72.12% at the median;
  - reproduced six source families, ten layers, nine coverage-lens dispositions, and Journey Synthesis;
  - used all four calls in all three repeats, so review/refactor was not obsolete.
- Static streamlined v6:
  - no profile was selected;
  - S4 was the best experimental skeleton at 56.60% median retention;
  - S5 and S6 suffered severe canonical serialization/parser failures;
  - additional general audit calls did not repair output binding.
- Link the three requested experiment roots from the slide.

#### Slide 15 — Why the current QPO workflow remains responsibility-complete

Present a responsibility matrix:

| Responsibility | Current disposition | Evidence-led reason |
|---|---|---|
| Six-family intake | Retain | Source removal was not tested. |
| Coverage spine | Retain | Exact matrices and low-level contracts remained missing. |
| Coverage ledger | Retain with deterministic rendering | Generic lenses did not expand all per-value/per-interaction obligations. |
| Canonical grouping | Make deterministic | Freeform serialization repeatedly failed. |
| XF audit | Retain | The empty frozen reservoir cannot prove the responsibility obsolete. |
| Review/refactor | Retain and conditionally route | V5 used repair in 3/3; no v6 profile passed after repair. |
| Checkpoint and quality governance | Retain | Generated prose is not accountable evidence approval. |
| Mechanical finalization | Automate deterministically | Digests, trace closure, completeness, and reporting do not need freeform generation. |

End with the primary conclusion: "Simplify contracts before deleting responsibilities."

#### Slide 16 — DeepSeek V4 Pro + Grok 4.6 per document

Treat this as a proposed experiment, not as a result already supported by the inspected QPO runs.

For every frozen source document, execute the same bounded task independently with DeepSeek V4 Pro and Grok 4.6:

```text
document
  ├─ DeepSeek V4 Pro → facts, risks, obligations, citations, unknowns
  └─ Grok 4.6       → facts, risks, obligations, citations, unknowns
                         ↓
              deterministic diff + human labels
                         ↓
          per-document and cross-document evaluation
```

The experiment reports:

- obligation recall against human-approved document labels;
- citation precision and unsupported-claim rate;
- disagreement taxonomy;
- raw agreement and Cohen's kappa against humans;
- confidence intervals;
- cost, latency, and token provenance; and
- performance by document family and document length.

The same model identity, prompt digest, document digest, and runtime receipt must be captured for every row. Current Grok dispatch behavior inherits `grok-4.6` only when that is the parent model and writes parent-attested runtime receipts. No existing DS Pro result is presented as evidence.

#### Slide 17 — Brief introduction to DeepSeek Harness

- Link [从0到1带你速通 DeepSeek Harness](https://mp.weixin.qq.com/s/xkC1aenHFNSH2BxyzLDfcA).
- Introduce the article's organizing equation: `Agent = Model + Harness`.
- Summarize the described design:
  - "everything is a plugin";
  - the Cordis kernel focuses on plugin loading, unloading, and dependency management;
  - temporal composability concerns undoing a removed plugin's effects;
  - spatial composability concerns dynamically resolving dependencies as plugins change;
  - sessions are represented as append-only event logs from which model-visible history is derived;
  - Standard, PTC, Minimal, and Creation modes expose different harness compositions.
- Relate these ideas to QPO without claiming equivalence: explicit capability contracts, runtime identity, trace evidence, and auditable event history are shared design concerns.
- Omit volatile pricing claims and treat the article's product judgments as the author's perspective.

#### Slide 18 — The expanded equation

- Build from `Agent = Model + Harness` to:

  ```text
  Reliable agent = Model + Harness + Evaluation + Human governance
  ```

- Map each term to the presentation:
  - Model: DeepSeek V4 Pro, Grok 4.6, or the runtime-selected model;
  - Harness: skills, tools, subagents, workflow, state, and receipts;
  - Evaluation: frozen cases, deterministic gates, judge calibration, kappa, and confidence intervals;
  - Human governance: golden promotion, review decisions, checkpoints, and accountable sign-off.

#### Slide 19 — Decisions and next actions

- Human-review and promote the QPO reference obligations before calling scores official.
- Add confidence intervals and Cohen's kappa to cohort reporting while retaining the confusion matrix and raw agreement.
- Run the paired per-document DeepSeek V4 Pro/Grok 4.6 experiment.
- Maintain one consolidated, provenance-aware leaderboard.
- Keep the current QPO responsibilities until a replacement passes retention, structural, stability, audit-closure, and human-approval gates.
- Repeat all five required links and the three experiment paths in a compact reference panel.

## Appendix

The presentation includes four appendix views reachable from the overview but skipped during the normal 25–30 minute flow:

1. **Statistics derivation** — confusion matrix definition, Wilson agreement interval method, kappa formula, bootstrap method, and the exact `s4-repeat-r3-3` source path.
2. **Run Trace demonstration checklist** — the L0→L3 click path and the fields to verify at each level.
3. **Knowledge Ops demonstration checklist** — Inventory, Review Center, Evaluations, Golden Plans, and Retrieval Lab checks.
4. **Experiment evidence map** — committed final reports, cohort summaries, and mutable output roots for v4, v5, and v6.

## Visual system

The visual direction is a refined evaluation lab notebook rather than a generic card dashboard.

- Canvas: warm white `#F6F4ED`.
- Primary ink: `#121212`.
- Evidence blue: `#1457D9`.
- Signal orange: `#F05A28`.
- Supporting gray: `#6D6A63` and hairlines derived from it.
- Typography: reuse repository-local Bricolage Grotesque for display/body and Source Code Pro for evidence coordinates.
- Composition: asymmetric editorial grids, numbered margins, thin evidence rules, compact tables, trace ladders, and restrained annotations.
- Motion: one staged entrance per slide and purposeful transitions for builds; respect `prefers-reduced-motion`.
- Every external or local source control uses a consistent `source ↗` treatment and opens in a new tab.
- Charts use labels and values directly; color is never the only carrier of meaning.

## Interaction design

- Full-screen 16:9 slide stage on desktop.
- Responsive reading mode below the presentation breakpoint; content scrolls vertically instead of shrinking below legibility.
- Keyboard controls:
  - ArrowLeft/ArrowRight and PageUp/PageDown navigate;
  - Space advances;
  - Home/End jump to first/last slide;
  - `O` opens the overview;
  - Escape closes overview or presenter notes.
- Visible previous/next controls remain available for pointer and touch users.
- A progress rail shows the current slide and total.
- The overview grid allows direct slide selection.
- Presenter notes contain speaking prompts, evidence caveats, and demo instructions; they are hidden from the normal audience view.
- Link activation never also advances the slide.

## Implementation boundaries

The presentation is a dependency-free static artifact with focused files:

```text
docs/presentations/evals-qpo-teammate/
├── index.html              # semantic stage shell and accessible controls
├── styles.css              # small local-import entry point
├── styles/
│   ├── tokens.css          # fonts, palette, and shared custom properties
│   ├── base.css            # reset, typography, links, and focus treatment
│   ├── layout.css          # stage, rails, slide grid, and shell geometry
│   ├── components.css      # evidence, metrics, tables, callouts, and notes
│   ├── diagrams.css        # flows, traces, schematics, and comparison visuals
│   ├── overlays.css        # overview, dialogs, and presenter controls
│   ├── responsive.css      # mobile reading and reduced-motion behavior
│   └── print.css           # landscape one-slide-per-page output
├── src/
│   ├── content.js          # immutable slide registry, source, and evidence data
│   ├── deck.js             # navigation, overview, notes, and URL state
│   └── statistics.js       # pure derivations used by tests and rendered evidence
└── test/
    ├── content.test.mjs    # required sources, slide facts, and provisional labels
    ├── deck.test.mjs       # pure navigation state transitions
    ├── statistics.test.mjs # agreement, Wilson interval, kappa, and seeded bootstrap
    └── fixtures/
        └── s4-repeat-r3-3-pairs.json # digest-bound paired verdict fixture
```

No substantial CSS or JavaScript is embedded in `index.html`. The presentation does not depend on a CDN, framework, build system, or external font request.

Each CSS module stays within the repository's 200-line module gate. On mobile, JavaScript and CSS cooperate: all slides are visible and exposed to the accessibility tree, while returning to desktop restores the single-active-slide state.

## Data and claim boundaries

- Slide body content is authored as semantic sections in `index.html`, so the complete presentation remains readable without JavaScript. `content.js` provides the immutable slide registry, source URLs, leaderboard records, evidence-status labels, and derived-statistic inputs used by enhancement code and tests.
- Leaderboard values are copied from committed evidence reports and cohort summaries, not scraped from mutable dashboards at page load.
- The statistical example is derived by tested pure functions from an embedded 53-row paired-verdict fixture copied from the named persisted comparison artifact. The fixture records its source digest.
- The HTML never reads arbitrary local files and never calls either dashboard API.
- Live console links are optional demonstration affordances. Fallback schematics keep the presentation complete when the local ports are unavailable.
- Official, provisional, derived, and proposed labels are visually distinct and appear in text, not color alone.

## Error and unavailable states

- If a linked local console is unavailable, the presentation remains usable and the presenter follows the fallback schematic.
- If JavaScript fails, all slide content remains present in document order and readable by scrolling.
- Unknown or unmeasured tokens render as `unmeasured, not zero`.
- Candidate reference scores render as `unscored` even when a provisional analyst score is shown nearby.
- The presentation never fabricates a DS Pro result, token count, model identity, or official leaderboard rank.

## Accessibility and responsive requirements

- Use semantic headings, sections, tables, navigation landmarks, and link text.
- Maintain visible keyboard focus and logical tab order.
- Preserve a minimum 4.5:1 contrast ratio for normal text.
- Provide text alternatives for every diagram through adjacent descriptions or accessible labels.
- Do not trap keyboard focus in the overview or notes panel.
- Verify representative desktop at 1440×900 and mobile reading mode at 390×844.
- Verify with reduced motion enabled.

## Verification strategy

Automated verification must cover:

- all five required URLs are present exactly and clickable;
- all three requested output paths are present;
- all 19 slides and four appendix entries render;
- provisional/derived/proposed labels accompany the relevant claims;
- leaderboard facts match the committed evidence fixtures;
- navigation state handles first, middle, last, overview, and notes transitions;
- agreement, Wilson interval, kappa, and deterministic bootstrap outputs match the declared example; and
- the page has no external script, stylesheet, or font dependency.

Browser verification must cover:

- desktop slide navigation, overview, presenter notes, and source links;
- mobile reading mode and touch-sized controls;
- keyboard-only navigation and focus visibility;
- reduced-motion behavior;
- no clipping or overflow on the leaderboard and responsibility matrix; and
- screenshots saved under `output/playwright/evals-qpo-teammate/` and visually inspected.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Narrative order | Evidence → method → QPO decision | Theory-first or demo-first | Low; reorder immutable slide records |
| Session length | 25–30 minutes plus appendix | 15-minute summary or 45-minute workshop | Medium; copy density and builds would need re-editing |
| DS Pro/Grok interpretation | Both models analyze every frozen document independently | Assign different pipeline roles to the two models | Medium; experiment diagram, metrics, and claims change |
| Runtime | Dependency-free static HTML/CSS/JS | Reveal.js, React, or hosted deck framework | Medium; controls and tests would be replaced |
| Console representation | Live links plus stable fallback schematics | Embedded iframes or screenshots only | Low; slides can swap the visual treatment |
| Statistics | Tested derived example labeled non-official | Discuss concepts without a local example | Low; remove one slide and appendix fixture |

## Out of scope

- Modifying either local dashboard.
- Running QPO, changing the current QPO workflow, or publishing a new official benchmark.
- Computing or committing a repository-wide leaderboard outside the presentation.
- Running the proposed DeepSeek V4 Pro/Grok 4.6 experiment.
- Installing DeepSeek Harness or any plugin.
- Publishing or hosting the presentation outside the repository.
- Editing, approving, or promoting Knowledge Ops records.

## Approval criterion

The design is ready for implementation when the reviewer agrees that:

- the 19-slide narrative fits a 25–30 minute teammate session;
- the paired per-document interpretation of DeepSeek V4 Pro and Grok 4.6 is correct;
- the leaderboard and statistical example are labeled with the right evidence status; and
- the white lab-notebook visual direction is appropriate.
