---
title: MicroStrategy Web Prompt SDK Model Reference
type: domain
tags: [prompt, web-sdk, report, dashboard, authoring, api, reference, resolution, token]
source: strategy-test/prompt-reference
source_files: []
status: draft
created_at: 2026-06-16T00:00:00.000Z
updated_at: 2026-06-16T00:00:00.000Z
---

Reference model for MicroStrategy prompts as exposed by the Web SDK: the five prompt types (`EnumWebPromptType`), the `WebPrompt` base interface and its per-type sub-interfaces, the programmatic answer patterns (per-prompt, all-at-once, by-PIN, via XML, chained), runtime resolution lifecycle, and the `{&PromptN&}` token behaviour that drives Library dashboards. Use when creating prompts, adding prompts to report filters, pre-answering via the SDK/URL, or verifying prompt resolution. The browser/URL-level operational equivalent (passing answers via URL parameters) lives in the strategy-test domain-skills `bi-web/url-api-prompt-answers.md`.

## Key Facts

- **Five prompt types** (`EnumWebPromptType`): Constant (`WebConstantPrompt`, String), Elements (`WebElementsPrompt`, attribute elements), Expression (`WebExpressionPrompt`, filter expression), Objects (`WebObjectsPrompt`, object picker → `WebFolder`), Dimty (`WebDimtyPrompt`, dimensionality). `WebPromptTypeUnsupported` → skip.
- **Cast by type:** all types extend `WebPrompt` (which extends `WebObjectInfo`); use `getPromptType()` to pick the sub-interface.
- **Answer all prompts in ONE round-trip:** prefer `WebPrompts.answerPrompts()` over per-prompt `WebPrompt.answerPrompt()` — individual submits risk synchronisation failures on multi-prompt reports.
- **XML pre-answer path:** `prompts.populateAnswers(xml)` → `validate()` → `answerPrompts()`; capture a user's answers with `getShortAnswerXML()` (plain) / `getShortAnswerXML(true)` (URL-encoded), store, replay later.
- **Closed/Cancel state machine** governs whether a call is made to Intelligence Server (Closed=true → no call; Closed=false → sends answer or cancellation).
- **Chained prompts are async** — poll `pollStatus()` until `DssXmlStatusPromptXML` before answering the next set.
- **Document/dashboard resolution pre-answers child report prompts** — answering once at dashboard level resolves `{&PromptN&}` across all panels.
- **`{&PromptN&}` tokens are 1-based positional references** that resolve to the text of the user's answer; an unanswered prompt or N beyond the count leaves the raw `{&PromptN&}` placeholder (a test failure; verified BCFR-3695: all tokens must resolve).

## Prompt types — EnumWebPromptType

| Enum Value | Interface | Answer Type | Description |
|---|---|---|---|
| `WebPromptTypeConstant` | `WebConstantPrompt` | `String` | User enters a text, date, number, or boolean value |
| `WebPromptTypeElements` | `WebElementsPrompt` | `WebElements` | User picks one or more attribute elements (e.g. regions, years) |
| `WebPromptTypeExpression` | `WebExpressionPrompt` | `WebExpression` | User constructs a filter expression (attribute qual, metric qual, hierarchy qual) |
| `WebPromptTypeObjects` | `WebObjectsPrompt` | `WebFolder` | User picks one or more MicroStrategy objects (attributes, metrics, reports, filters) |
| `WebPromptTypeDimty` | `WebDimtyPrompt` | `WebDimty` | User specifies dimensionality |
| `WebPromptTypeUnsupported` | None | None | Unsupported — skip |

## WebPrompt (base interface)

All prompt types extend `WebPrompt` (which itself extends `WebObjectInfo`). Cast to the specific sub-interface using `getPromptType()`.

**Properties:** `PromptType` (→ `EnumWebPromptType`), `CurrentAnswer`, `DefaultAnswer`, `PreviousAnswer`, `hasOriginalAnswer`, `hasDefaultAnswer`, `hasPreviousAnswer`, `Closed`, `Cancel`, `Minimum`, `Maximum`, `PIN` (position assigned by Intelligence Server).

**Methods:** `getAnswer()`, `getDefaultAnswer()`, `getPreviousAnswer()`, `setAnswer(value)` (copies the object except for constant prompts), `getAnswerXML()`, `getShortAnswerXML()`, `getShortAnswerXML(true)` (URL-encoded), `populateAnswer(xml)`, `validate()`, `answerPrompt()` (submits this prompt individually).

**Closed / Cancel state machine:**

| Closed | Cancel | Behaviour |
|---|---|---|
| `false` | `false` | Sends answer (or empty) to Intelligence Server; marks closed on success |
| `false` | `true` | Requests cancellation; marks closed on success |
| `true` | — | No call made to Intelligence Server |

## WebConstantPrompt

Simple prompt accepting basic data types as strings. `DataType` = `EnumDSSXMLDataType`.

| Prompt sub-type | DataType constant |
|---|---|
| String | `DSSXmlDataTypeChar` |
| Boolean | `DSSXmlDataTypeBool` |
| Long / Integer | `DSSXmlDataTypeLong` |
| Double / Decimal | `DSSXmlDataTypeDouble` |
| Date | `DSSXmlDataTypeDate` |

`setAnswer` stores the answer as the text value of an XML node, validates it is convertible to the declared `DataType`, and checks `Minimum`/`Maximum` range when set.

## WebElementsPrompt

User picks attribute elements from a designer-defined source attribute. Properties: `Origin` (read-only source attribute), `FilterRestriction` (narrows the visible element list; user-modifiable), `blockBegin`, `blockCount` (paging window into the element source). Designer may supply suggested answers; otherwise users retrieve elements from the source directly.

## WebExpressionPrompt

User constructs a filter expression. Properties: `Origin` (`WebSearch` | `WebFolder` | `WebAttribute` | `WebDimension` | `WebMetric` — objects available for building the expression), `DefaultForm` (optional; only when Origin is a single `WebAttribute`).

Expression sub-types (`EnumDSSXMLExpressionType`): `DSSXmlFilterSingleMetricQual` (metric qual), `DSSXmlFilterAttributeIDQual` (attribute ID qual), `DSSXmlFilterAttributeDESCQual` (attribute description qual), `DSSXmlFilterAllAttributeQual` (all-attribute qual).

**Default Origin:** if absent, defaults to a search returning all dimensions/folders under Data Explorer ("all hierarchies").

## WebObjectsPrompt

User picks one or more MicroStrategy objects (attributes, metrics, reports, filters, etc.). Answer type is `WebFolder` — a collection of `WebObjectInfo` items.

## WebPrompts (collection interface)

| Method | Description |
|---|---|
| `findPromptByPIN(int pin)` | Looks up a specific prompt by its PIN value |
| `answerPrompts()` | **Preferred** — submits all prompt answers simultaneously |
| `populateAnswers(xml)` | Populates all prompt answers from an XML string |
| `validate()` | Validates all answers |

> ⚠️ Use `answerPrompts()` not `answerPrompt()` for multi-prompt reports — per-prompt submits risk synchronisation failures when not all prompts are answered in the same round-trip.

## Programmatic answer pattern (Web SDK)

### Standard flow — answer all prompts

```java
// 1. Get factory
WebObjectsFactory factory = WebObjectsFactory.getInstance();
WebReportSource reportSource = factory.getReportSource();

// 2. Get report instance
WebReportInstance reportInstance = reportSource.getInstance(messageID, stateID);
WebPrompts prompts = reportInstance.getPrompts();

// 3. Iterate and answer each prompt
for (int i = 0; i < prompts.size(); i++) {
    WebPrompt prompt = prompts.get(i);
    switch (prompt.getPromptType()) {
        case EnumWebPromptType.WebPromptTypeConstant:
            WebConstantPrompt cp = (WebConstantPrompt) prompt;
            cp.setAnswer("2024");
            break;
        case EnumWebPromptType.WebPromptTypeObjects:
            WebObjectsPrompt op = (WebObjectsPrompt) prompt;
            WebObjectInfo obj = factory.getObjectSource().getObject(objectID, objectType);
            op.getAnswer().add(obj);
            op.validate();
            break;
        // handle other types as needed
    }
}

// 4. Submit ALL answers at once
prompts.answerPrompts();
```

### Answer via XML (all prompt types — URL / pre-answer pattern)

```java
prompts.populateAnswers(answerXml);
prompts.validate();
prompts.answerPrompts();
```

### Answering a specific prompt by PIN

```java
WebPrompt prompt = reportInstance.getPrompts().findPromptByPIN(pin);
prompt.populateAnswer(promptAnswerXml);

if (prompt.getPromptType() == EnumWebPromptType.WebPromptTypeObjects) {
    WebObjectsPrompt objPrompt = (WebObjectsPrompt) prompt;
    WebObjectInfo object = factory.getObjectSource().getObject(objectID, objectType);
    objPrompt.getAnswer().add(object);
    objPrompt.validate();
    objPrompt.answerPrompt();
}
```

### Chained / embedded prompts

After submitting, execution is **asynchronous** — poll for completion:

```java
while (reportInstance.pollStatus() != DssXmlStatusPromptXML) {
    Thread.sleep(500);
}
// Then answer the next set of prompts
```

## Capturing user-supplied answers at runtime

To capture what a user answered (e.g. to replay on another report):

```java
ReportBean rb = (ReportBean) pageComponent;
if (rb.getObjectID().equals(reportID) && rb.getStatus() == WebBeanRequestSuccessful) {
    WebPrompts prompts = rb.getReportInstance().getPrompts();
    for (int i = 0; i < prompts.size(); i++) prompts.get(i).setClosed(false);   // open to read
    String answerXml        = prompts.getShortAnswerXML();       // plain XML
    String answerXmlEncoded = prompts.getShortAnswerXML(true);   // URL-encoded
    for (int i = 0; i < prompts.size(); i++) prompts.get(i).setClosed(true);    // restore
}
```

The resulting XML can be stored and passed to `populateAnswers()` on a future execution.

## Prompt lifecycle (runtime)

```
1. Report/dashboard execution starts
2. ResolutionServer.Resolve() → identifies all unanswered prompts → populates Resolution
3. Prompts presented to user (or pre-answered programmatically)
4. ResolutionServer.Resolve() again — repeat if answers introduced new prompts
5. All prompts closed → ResolutionServer.Apply() → resolved object passed to engine
6. Engine executes with no unanswered prompts
```

**Documents/dashboards:** the document-level Resolution pre-answers all child report prompts before each report runs — which is why answering a prompt once at the dashboard level resolves `{&PromptN&}` tokens across all panels.

## {&PromptN&} token behaviour (Library dashboards)

- `{&Prompt1&}`…`{&PromptN&}` are **positional references** — N is the 1-based index of the prompt in the dashboard's prompt sequence.
- Tokens resolve to the **text of the user's answer** after the dashboard's prompts are answered.
- Resolution happens at the document/dashboard level — child reports receive pre-answered prompts.
- An unanswered prompt, or N beyond the prompt count, leaves the raw `{&PromptN&}` placeholder.
- Verified (BCFR-3695): all five tokens must resolve to their respective answers; any unresolved placeholder is a test failure.

## Testing checklist for prompted objects

- [ ] Prompt dialog appears when opening the report/dashboard
- [ ] Each prompt shows the correct title and type
- [ ] Default answers (if configured) are pre-filled
- [ ] Answering all prompts and running resolves all `{&PromptN&}` tokens in content
- [ ] No unresolved `{&PromptN&}` placeholders remain after execution
- [ ] Re-running with different answers produces different resolved content
- [ ] Cancelling a prompt returns to the prompt dialog (or cancels execution)

## Related

- [[prompt-file-import-datatransfer]] — file-import prompt element investigation (operational)
- strategy-test domain-skills `bi-web/url-api-prompt-answers.md` — URL-parameter answering (`valuePromptAnswers`, `elementsPromptAnswers`, `objectsPromptAnswers`, `promptsAnswerXML`) — the browser/URL-level equivalent of `populateAnswers()`
- strategy-test domain-skills `library/prompt-concepts.md`, `library/prompt-answering-ui.md`, `bi-web/prompt-authoring.md` — UI-level prompt authoring/answering

## Evidence

- MicroStrategy Web SDK docs (www2.microstrategy.com/producthelp/Current/WebSDK) + internal "Usage of Prompts" doc (Confluence 863566326), extracted 2026-05-07.
- **BCFR-3695** — `{&PromptN&}` token resolution: all five tokens must resolve; unresolved placeholder = failure.
- Migrated verbatim from strategy-test `domain-skills/library/prompt-reference.md` (2026-06-16 domain-skills knowledge/operational split).
