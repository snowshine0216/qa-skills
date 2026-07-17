**Purpose:** Core concepts behind MicroStrategy prompt objects — types, lifecycle, execution flow, and object model. Useful for understanding how prompts behave at runtime and how to reason about prompt resolution during testing.
**Related:** [./report-editor.md](./report-editor.md), [../bi-web/prompt-authoring.md](../bi-web/prompt-authoring.md), [../bi-web/report-authoring.md](../bi-web/report-authoring.md)

> Source: internal doc "Usage of Prompts" (Confluence page 863566326), extracted 2026-05-07.

---
## Save-As 'and use current answers as default' bakes the current answers into the NEW object's own prompt defaults (object-level, applies on a fresh open) - it is NOT the per-user personal-answer mechanism and needs no 'Set as Default' checkbox.

```text
# Save As with prompt defaults, then verify object-level (not per-user) defaults:
# dialog: 'Keep this report prompted'=true + '.item' radio 'and use current answers as default'=true
# oracle A (request):  playwright-cli network --filter saveAs --request-body
#   => promptOptions.saveAsWithAnswers:true   <- 'use current answers as default'
# oracle B (truth):    open the NEW objId consumption URL fresh; the prompt re-opens PRE-FILLED:
playwright-cli --raw eval '() => ({ pulldown:(document.querySelector(".mstrListPulldownCellContent")||{}).textContent, value:(document.querySelector("#id_mstr46_txt")||{}).value })'
# oracle C (end-to-end): click 'div.mstrPromptEditorButtonRun' with defaults UNTOUCHED -> same rows as source;
#   confirm via the REPORT FILTERS bar text, which prints each resolved answer.
```

Evidence: Library 26.08. Ran QA-ExprConst-Prompt-Report with distinctive answers (value prompt: Profit Margin / 0.25; metric-qual prompt: Profit Margin >= 0.01) -> 5 rows. File > Save As... with 'Keep this report prompted' = true and 'and use current answers as default' = true -> POST /api/model/reports/<src>/instances/saveAs => 201, body promptOptions {saveAsWithAnswers:true, saveAsFilterWithPrompts:true, saveAsTemplateWithPrompts:true}. Opened the NEW object (3A588A93D14F269A30EEA685972BE07D) FRESH via its consumption URL: it re-prompted (correct for keep-prompted) and BOTH answers were PRE-FILLED as defaults - pulldown 'Profit Margin', #id_mstr46_txt value '0.25', Selected row 'Profit Margin / Greater than or equal to / 0.01 at level Default'. Applying the untouched defaults reproduced the source data EXACTLY (same 5 rows; REPORT FILTERS bar read 'Profit Margin [greater than or equal to 0.01] || Profit Margin [greater than 0.25]'). No 'Set as Default' / 'Save this answer' / 'Remember this answer' personal-answer control was ever shown or used, and no personal answer was saved.
## Save As 'and use current answers as default' preserves the FULL nested-prompt DEPENDENCY CHAIN, not just flat leaf answer strings: on fresh re-open the inner prompt's Available/Selected pool is genuinely re-computed from the restored outer answer, re-restricting to exactly the gated element set.

```text
Prompt dialog per-prompt Apply pattern: listbox 'Prompts list' shows only prompt N+1 after prompt N's Apply commits; inner Available+Selected total count (e.g. '1 - 2 of 2') is the reliable oracle for the gated pool size, distinguishing chain-preserved-restricted from chain-lost-unrestricted.
```

Evidence: RPT_NestedPrompt (Region-gates-CallCenter chain) Save-As to BCIN8324_S39_NestedDefaults with 'and use current answers as default': fresh re-open + Resume pre-filled outer Region prompt to the saved answer (Southeast), and clicking Apply on that untouched default advanced to the inner Call Center prompt showing Available=[Miami] Selected=[Atlanta] (pool '1 - 2 of 2' = exactly {Atlanta, Miami}), matching the Southeast restriction -- NOT the full unrestricted Call Center list and NOT {Boston, New York} from an intervening live re-prompt probe (outer=Northeast) that was deliberately never saved. Grid re-ran to the same 1-row Atlanta/$1,052,108 result as the original Save-As. No instance-mismatch error; all network calls (200/204) referenced the NEW object id after the fresh re-open.
## A runtime 'Set as Default' PER-USER default rides on the shared PROMPT object and therefore pre-fills on EVERY Save-As copy regardless of promptOptions.saveAsWithAnswers - so a Save-As-default-survival test on a report whose prompt carries a per-user default PASSES TRIVIALLY and does NOT prove object-level default persistence. Discriminate with a saveAsWithAnswers:false discard probe.

```text
# The standard anti-trivial-pass (diverge live -> fresh-nav) is NOT sufficient when a per-user
# default exists: both mechanisms deliver the same answer. Add a DISCARD probe:
#   File > Save As... -> flip radio 'and discard current answers' (aria-checked, NBSP in label)
#   => POST .../instances/saveAs body promptOptions.saveAsWithAnswers:false
# fresh-nav the probe + Resume, then read:
playwright-cli --raw eval '() => { const r=document.querySelector(".mstrPromptEditor"); return (r.querySelector(".mstrListCartCellSelectedView")||{}).innerText; }'
# Selected:(none)  => object-level Save-As default was the deliverer (cf. scenario-21)
# Selected:<answer> => PER-USER 'Set as Default' answer is the deliverer (attached to the prompt object)
```

Evidence: scenario-42, Library 26.08 (11.6.0800), tec-l-1183620, RPT_DefaultAnswerPrompt (F6DAB4724E4CCCC0681B6E907459B6C6) -> BCIN8324_S42_DefaultAnswerCopy (8EE12C267F468C1BC48D87B66DCA53AB) + discard probe BCIN8324_S42_DiscardProbe (C2EF9D0D5944AD652A9C678BB6431D1B).
## What is a prompt?

A typed question which allows part of the definition of an object to be defined by the answer given at runtime. Prompts decouple report/filter/metric *structure* from the specific values used in any given execution.

**Why prompts exist:**
- Let untrained users "specify" a report instance without touching metadata
- Let power users run the same report with different values each time
- Prevent metadata bloat (one prompted object vs. many near-identical objects)
- Can be shared across multiple objects

---

## Prompt object model (IDSSPrompt)

### Prompt Object (standalone DSS object, type `DSSTypePrompt`)

| Property | Description |
|----------|-------------|
| `Type` | Distinguishes prompt data type: Number, String, element collection, object collection |
| `Reuse` | How to behave when re-encountering a prompt from a previous execution — prompt again, or reuse previous/default value |
| `Title` | Short string introducing the question (shown to user) |
| `Meaning` | Extended explanation of what the question means |
| `Default` | Default answer if no answer is known; can be overridden per usage site |
| `Validation Properties` | Type-specific restrictions on acceptable answers |

### Prompt Instance (prompt added to another DSS object)

A prompt instance is a reference to a prompt object placed on an application object (Filter, Template, Metric).

| Property | Description |
|----------|-------------|
| `Reference` | Points to the standalone prompt object |
| `Index` | Position index — needed when the same prompt appears multiple times in one object |
| `Merge` | Whether to ask once or twice if the same prompt appears multiple times |
| `IsDormant` | Boolean — tells resolution server whether this prompt is active |
| `Default / Title / Meaning` | Can override the prompt object's values at the instance level |

### Prompt Question (the actual question + answer at runtime)

| Property | Description |
|----------|-------------|
| `Answer` | The value chosen by the user |
| `Previous Answer` | Answer from a prior resolution object, if provided |
| `Closed` | `true` when the prompt has been answered |
| `Used` | `true` if the prompt is actually used in the report instance (vs. stored for future re-use) |
| `Incomplete` | Some prompts cannot be answered until other prompts are answered first |
| `Locked` | Answer cannot be changed once set |
| `HasPrevious` | `true` if a previous value exists |

---

## Prompt lifecycle

```
1. Create a Prompt object (standalone or embedded)
2. Select the PromptType
3. Fill in definition: Validation properties, Title, Meaning, Reuse, Default
4. Place the prompt on a prompt site of another DSS object (Filter, Template, Metric)
5. Resolve the object → generates a PromptQuestion for each prompt
6. Answer the prompt (user interaction or pre-answer)
7. Apply resolution → DSS object is modified with the answer
```

---

## Execution flow

### Reports

1. Run the report → pass the report instance to the **ResolutionServer**
2. ResolutionServer resolves the report definition → populates the Resolution with prompt questions
3. User answers prompts (or they are pre-answered)
4. **Re-resolve** in case answers introduced new prompts — repeat until all prompts are answered
5. Check cache
6. If cache miss → apply resolution to get the resolved report
7. Continue execution — the engine expects no unanswered prompts at this point

### Documents / Dashboards

1. Resolve the Document Definition using the Document Instance's resolution
2. Answer all prompts
3. Re-resolve until complete
4. Create a job for each report in the document
5. **Pre-answer** all prompts in each report instance using the document's resolution answers
6. Run each report — they should have no unanswered prompts

> **Key insight for testing:** When a dashboard contains multiple reports that share the same prompt, the dashboard's resolution pre-answers those prompts before each report runs. This is why `{&PromptN&}` tokens in a dashboard resolve to the answers given at the dashboard level, not the individual report level.

---

## IDSSResolution

- Every report/document instance has exactly one Resolution object
- A Resolution is a **collection of PromptQuestions**
- Can be used to resolve/apply prompt answers to any object
- Contains logic to serialize/deserialize prompts to/from XML
- Allows **pre-answering** prompts before execution
- Contains comparison logic used by the **report cache**

---

## IDSSResolutionServer

| Method | Description |
|--------|-------------|
| `Resolve()` | Identifies all prompt questions that need answers; populates the Resolution object |
| `Apply()` | Takes an object + Resolution; returns the object with prompts replaced by answers |
| `ExecuteInstance()` | Entry point for a report instance — equivalent to `Resolve()` then `Apply()` |

---

## Where prompts can be placed (prompt sites)

Prompts can be placed on **application objects**: Filter, Template, Metric.

- The application object contains the substitution logic (`IDSSObjectInfo::Substitute()`)
- ResolutionServer calls `Substitute()` to pass answers into the object
- Application objects also report their prompt dependents via `ResolveDependents()` — ResolutionServer uses this to walk the dependency tree

---

## Saved answers / re-use pattern

- Answers given to all prompts in a report can be **saved**
- Saved answers from one report can be **applied to a different report**
- A saved answer can be flagged to be used **without re-prompting** the user — the prompt is answered silently using the stored value
