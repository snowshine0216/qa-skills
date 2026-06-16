**Purpose:** Comprehensive reference for MicroStrategy prompt types, interfaces, properties, runtime behaviour, and programmatic answer patterns — synthesised from the Web SDK documentation and internal architecture docs. Use this when creating prompts, adding prompts to report filters, or verifying prompt resolution in Library.
**Related:** [./prompt-concepts.md](./prompt-concepts.md), [../bi-web/prompt-authoring.md](../bi-web/prompt-authoring.md), [../bi-web/report-authoring.md](../bi-web/report-authoring.md), [./report-editor.md](./report-editor.md)

> Sources: MicroStrategy Web SDK docs (www2.microstrategy.com/producthelp/Current/WebSDK), internal "Usage of Prompts" doc (Confluence 863566326), extracted 2026-05-07.

---

## Prompt types — EnumWebPromptType

| Enum Value | Interface | Answer Type | Description |
|---|---|---|---|
| `WebPromptTypeConstant` | `WebConstantPrompt` | `String` | User enters a text, date, number, or boolean value |
| `WebPromptTypeElements` | `WebElementsPrompt` | `WebElements` | User picks one or more attribute elements (e.g. regions, years) |
| `WebPromptTypeExpression` | `WebExpressionPrompt` | `WebExpression` | User constructs a filter expression (attribute qual, metric qual, hierarchy qual) |
| `WebPromptTypeObjects` | `WebObjectsPrompt` | `WebFolder` | User picks one or more MicroStrategy objects (attributes, metrics, reports, filters) |
| `WebPromptTypeDimty` | `WebDimtyPrompt` | `WebDimty` | User specifies dimensionality |
| `WebPromptTypeUnsupported` | None | None | Unsupported — skip |

---

## WebPrompt (base interface)

All prompt types extend `WebPrompt` (which itself extends `WebObjectInfo`). Cast to the specific sub-interface using `getPromptType()`.

### Properties

| Property | Description |
|---|---|
| `PromptType` | Returns `EnumWebPromptType` — use to determine which sub-interface to cast to |
| `CurrentAnswer` | The active answer; initialised from prompt definition if available |
| `DefaultAnswer` | Designer-specified default; optional |
| `PreviousAnswer` | Prior answer from a previous execution; optional |
| `hasOriginalAnswer` | Whether prompt XML from Intelligence Server contained an answer |
| `hasDefaultAnswer` | Whether a default answer exists |
| `hasPreviousAnswer` | Whether a previous answer exists |
| `Closed` | `true` when the prompt has been resolved / answered |
| `Cancel` | `true` to request cancellation of this prompt |
| `Minimum` | Optional lower bound for answer validation |
| `Maximum` | Optional upper bound (e.g. max number of objects allowed) |
| `PIN` | Position of prompt in its container as assigned by Intelligence Server |

### Methods

| Method | Description |
|---|---|
| `getAnswer()` | Returns current answer — always returns an object |
| `getDefaultAnswer()` | Returns designer-specified default |
| `getPreviousAnswer()` | Returns prior answer |
| `setAnswer(value)` | Sets answer; creates a copy of the provided object (except for constant prompts) |
| `getAnswerXML()` | Returns this prompt's answer as XML |
| `getShortAnswerXML()` | Returns shortened answer XML |
| `getShortAnswerXML(true)` | Returns URL-encoded shortened answer XML |
| `populateAnswer(xml)` | Populates answer for this specific prompt from XML |
| `validate()` | Validates the current answer against constraints |
| `answerPrompt()` | Submits this prompt's answer to Intelligence Server individually |

### Closed / Cancel state machine

| Closed | Cancel | Behaviour |
|---|---|---|
| `false` | `false` | Sends answer (or empty) to Intelligence Server; marks closed on success |
| `false` | `true` | Requests cancellation; marks closed on success |
| `true` | — | No call made to Intelligence Server |

---

## WebConstantPrompt

Simple prompt accepting basic data types as strings.

| Property | Description |
|---|---|
| `DataType` | `EnumDSSXMLDataType` — defines the expected data type |

### Supported data types

| Prompt sub-type | DataType constant |
|---|---|
| String | `DSSXmlDataTypeChar` |
| Boolean | `DSSXmlDataTypeBool` |
| Long / Integer | `DSSXmlDataTypeLong` |
| Double / Decimal | `DSSXmlDataTypeDouble` |
| Date | `DSSXmlDataTypeDate` |

### setAnswer behaviour
- Stores the answer as the text value of an XML node
- Validates that the string is convertible to the declared `DataType`
- If `Minimum`/`Maximum` are set, also checks range

---

## WebElementsPrompt

User picks attribute elements from a source attribute defined by the designer.

| Property | Description |
|---|---|
| `Origin` | Read-only; the source attribute set by the prompt designer |
| `FilterRestriction` | Filters the available element list; can be modified by the user |
| `blockBegin` | Starting position of the available list from the element source |
| `blockCount` | Number of elements to retrieve from the element source |

**Behaviour:** Designer may supply suggested answers. If none, users retrieve elements from the source attribute directly. `FilterRestriction` narrows what elements are visible.

---

## WebExpressionPrompt

User constructs a filter expression as the answer.

| Property | Description |
|---|---|
| `Origin` | Provides the objects available for building the expression — can be `WebSearch`, `WebFolder`, `WebAttribute`, `WebDimension`, or `WebMetric` |
| `DefaultForm` | Optional; highlights a default attribute form (only relevant when Origin is a single `WebAttribute`) |

### Expression sub-types (EnumDSSXMLExpressionType)

| Enum Value | Meaning |
|---|---|
| `DSSXmlFilterSingleMetricQual` | Metric qualification |
| `DSSXmlFilterAttributeIDQual` | Attribute ID qualification |
| `DSSXmlFilterAttributeDESCQual` | Attribute description qualification |
| `DSSXmlFilterAllAttributeQual` | All-attribute qualification |

**Default Origin behaviour:** If `Origin` is absent, it defaults to a search returning all dimensions/folders under Data Explorer — effectively "all hierarchies."

---

## WebObjectsPrompt

User picks one or more MicroStrategy objects (attributes, metrics, reports, filters, etc.).

**Answer type:** `WebFolder` — a collection of `WebObjectInfo` items.

---

## WebPrompts (collection interface)

| Method | Description |
|---|---|
| `findPromptByPIN(int pin)` | Looks up a specific prompt by its PIN value |
| `answerPrompts()` | **Preferred** — submits all prompt answers simultaneously to Intelligence Server |
| `populateAnswers(xml)` | Populates all prompt answers from an XML string |
| `validate()` | Validates all answers |

> ⚠️ **Use `answerPrompts()` not `answerPrompt()` for multi-prompt reports.** Calling `WebPrompt.answerPrompt()` individually on each prompt risks synchronisation failures when all prompts are not answered in the same round-trip.

---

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
// Populate from XML string then submit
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

After submitting, execution is **asynchronous**. Poll for completion:

```java
// Poll until prompt XML is available for next round
while (reportInstance.pollStatus() != DssXmlStatusPromptXML) {
    Thread.sleep(500);
}
// Then answer the next set of prompts
```

---

## Capturing user-supplied answers at runtime

To capture what a user answered (e.g. to replay answers on another report):

```java
ReportBean rb = (ReportBean) pageComponent;
if (rb.getObjectID().equals(reportID)
    && rb.getStatus() == WebBeanRequestSuccessful) {

    WebPrompts prompts = rb.getReportInstance().getPrompts();

    // Open prompts to read answers
    for (int i = 0; i < prompts.size(); i++) {
        prompts.get(i).setClosed(false);
    }

    String answerXml        = prompts.getShortAnswerXML();       // plain XML
    String answerXmlEncoded = prompts.getShortAnswerXML(true);   // URL-encoded

    // Restore closed state
    for (int i = 0; i < prompts.size(); i++) {
        prompts.get(i).setClosed(true);
    }
}
```

The resulting XML can be stored and passed to `populateAnswers()` on a future execution.

---

## Prompt lifecycle (runtime)

```
1. Report/dashboard execution starts
2. ResolutionServer.Resolve() → identifies all unanswered prompts → populates Resolution
3. Prompts presented to user (or pre-answered programmatically)
4. ResolutionServer.Resolve() again — repeat if answers introduced new prompts
5. All prompts closed → ResolutionServer.Apply() → resolved object passed to engine
6. Engine executes with no unanswered prompts
```

**Documents/dashboards:** The document-level Resolution pre-answers all child report prompts before each report runs. This is why answering a prompt once at the dashboard level resolves `{&PromptN&}` tokens across all panels.

---

## {&PromptN&} token behaviour (Library dashboards)

- `{&Prompt1&}` through `{&PromptN&}` are **positional references** — N is the 1-based index of the prompt in the dashboard's prompt sequence
- Tokens resolve to the **text of the user's answer** after the dashboard's prompts are answered
- Resolution happens at the document/dashboard level — child reports receive pre-answered prompts
- If a prompt is unanswered or N exceeds the prompt count, the token remains unresolved (shows raw `{&PromptN&}` string)
- Verified behaviour (BCFR-3695): all five tokens must resolve to their respective answers; any unresolved placeholder is a test failure

---

## Testing checklist for prompted objects

- [ ] Prompt dialog appears when opening the report/dashboard
- [ ] Each prompt shows the correct title and type
- [ ] Default answers (if configured) are pre-filled
- [ ] Answering all prompts and running resolves all `{&PromptN&}` tokens in content
- [ ] No unresolved `{&PromptN&}` placeholders remain after execution
- [ ] Re-running with different answers produces different resolved content
- [ ] Cancelling a prompt returns to the prompt dialog (or cancels execution)
