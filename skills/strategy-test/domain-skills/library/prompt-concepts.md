**Purpose:** Core concepts behind MicroStrategy prompt objects — types, lifecycle, execution flow, and object model. Useful for understanding how prompts behave at runtime and how to reason about prompt resolution during testing.
**Related:** [./report-editor.md](./report-editor.md), [../bi-web/prompt-authoring.md](../bi-web/prompt-authoring.md), [../bi-web/report-authoring.md](../bi-web/report-authoring.md)

> Source: internal doc "Usage of Prompts" (Confluence page 863566326), extracted 2026-05-07.

---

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
