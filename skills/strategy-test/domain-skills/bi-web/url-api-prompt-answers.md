**Purpose:** Pass prompt answers via MicroStrategy URL API parameters — covers all four prompt parameter types, XML generation for nested prompts, and the `promptAnswerMode` flag.
**Related:** [./prompt-authoring.md](./prompt-authoring.md), [./report-authoring.md](./report-authoring.md), [./README.md](./README.md)

## Overview

Four URL parameters handle prompt answers. Use the simplest one that fits the prompt type:

| Parameter | Prompt Type |
|---|---|
| `valuePromptAnswers` | Value prompts (ordered, positional) |
| `elementsPromptAnswers` | Element list prompts (matched by AttributeID) |
| `objectsPromptAnswers` | Object prompts (ordered, positional) |
| `promptsAnswerXML` | Any/all prompt types via XML (required for nested prompts) |

---

## Separator reference

| Separator | Meaning |
|---|---|
| `%5e` | Caret `^` — delimiter between successive prompt answers |
| `%1B` | Delimiter between multiple objects within one object prompt |
| `;` | Delimiter between multiple elements within one element prompt |
| `,` | Delimiter between multiple element prompt groups |

---

## 1. Value Prompts (`valuePromptAnswers`)

Answers are positional — order must match prompt page order.

```
valuePromptAnswers=value1%5evalue2%5evalue3
```

**Skip a prompt:** `%5e` alone skips the first prompt; `%5e%5e` skips a middle prompt. Empty string answers are not possible via URL.

**Example** — three prompts (PayRate=30, EmployeeName=Sam Hill, EmployeeID=25354):
```
valuePromptAnswers=30%5eSam Hill%5e25354
```

**Full sample URL:**
```
http://webserver/MicroStrategy/servlet/mstrWeb?evt=4001&src=mstrWeb.4001
  &reportID=4CF6D88A...&reportViewMode=1
  &valuePromptAnswers=South%5e1/1/2003
```

---

## 2. Element List Prompts (`elementsPromptAnswers`)

Format per prompt: `AttributeID;ElementID%5eDisplayName`

- Matched by AttributeID — order does not matter.
- Multiple elements for one prompt → separate with `;`.
- Multiple prompts → separate with `,`.
- DisplayName is optional but needed for the prompt details pane.

**Intent → format reference:**

| Intent | Format |
|---|---|
| Specific elements | `AttrID;AttrID:ElemID^Name;AttrID:ElemID^Name` |
| Use current selection | `AttrID` (no semicolon — omit everything after AttrID) |
| Leave unanswered / empty | `AttrID;` (trailing semicolon, no element) |

> ⚠️ "Use current selection" (`AttrID` alone) and "leave unanswered" (`AttrID;`) are distinct. Using `AttrID;` when you mean current selection produces a broken URL.

**Single element:**
```
elementsPromptAnswers=54BABC83...;54BABC83...:3%5eConnecticut
```

**Two prompts, three elements + one element:**
```
elementsPromptAnswers=AttrID1;ElemID1a%5eName1a;ElemID1b%5eName1b;ElemID1c%5eName1c,AttrID2;ElemID2%5eName2
```

**Two prompts — first with specific elements, second using current selection:**
```
elementsPromptAnswers=8D679D4F...%3B8D679D4F...%3A11%5EArt%20%26%20Architecture%3B8D679D4F...%3A13%5ELiterature,8D679D37...
```

**Leave optional prompt unanswered** (AttributeID + semicolon, no element):
```
elementsPromptAnswers=54BABC83...;
```

**Compound attribute ID** (when attribute has multiple ID parts joined by `:`):
```
elementsPromptAnswers=8D679D52...;8D679D52...:1:2%5eSeattle
```

**Constructing from JSON response:** The `dssid` field encodes `AttributeID:ElementID`; `container.dssid` is the AttributeID for the whole prompt group.
```
{ "dssid": "8D679D3711D3E4981000E787EC6DE8A4:3", "n": "Movies" }
//           └── AttributeID ──────────────────┘ └ ElementID
// → 8D679D3711D3E4981000E787EC6DE8A4;8D679D3711D3E4981000E787EC6DE8A4:3^Movies
```

> ⚠️ Element IDs should be retrieved programmatically (e.g. from the running report), not constructed manually.

---

## 3. Object Prompts (`objectsPromptAnswers`)

Format per answer: `objectID~type~name`

- Positional — order must match prompt page order.
- Multiple prompts → separate with `%5e`.
- Multiple objects for one prompt → separate with `%1B`.
- Name is optional but needed for the prompt details pane.
- Skipping works the same as value prompts.

**Single object prompt:**
```
objectsPromptAnswers=4C051DB6...~4~Profit
```

**Two object prompts (one object each):**
```
objectsPromptAnswers=4C051770...~4~Revenue%5e8D679D37...~12~Category
```

**Two objects in first prompt, one in second:**
```
objectsPromptAnswers=4C051770...~4~Revenue%1B4C051DB6...~4~Profit%5e8D679D37...~12~Category
```

---

## 4. All Prompts via XML (`promptsAnswerXML`)

Pass a single XML block that answers all prompts. Required for nested prompts (prompts embedded inside other prompts).

**Minimal XML structure:**
```xml
<rsl>
  <pa pt="4" pin="0" did="9948DC5C..." tp="10">BB:8D679D4A...:1:2:0:2:1:3:20044:2004 Q4</pa>
</rsl>
```

### Generating the XML for nested prompts

Manual construction is error-prone. Use this approach instead:

1. Add the prompted report to a Report Services document.
2. Insert the auto-text `{&PROMPTXML}` anywhere in the document body.
3. Execute the document and answer the prompts as desired.
4. The rendered document displays the full XML string — copy it.
5. Use the copied XML as the `promptsAnswerXML` URL parameter value.

---

## 5. `promptAnswerMode` Parameter

Controls how prompts are handled globally. Combine with the answer parameters as needed.

| Value | Constant | Behavior |
|---|---|---|
| `0` | `DO_NOT_PASS_PROMPT_ANSWERS` | No prompt answers passed |
| `1` | `ALL_PROMPTS_USE_DEFAULT_ANSWER` | All prompts use their default answers |
| `2` | `OPTIONAL_PROMPTS_USE_EMPTY_ANSWER` | All optional prompts closed with empty answers |
| `4` | `USE_SOURCE_ANSWERS_FOR_PROMPT_IN_PROMP` | Use user-supplied answers |

**Example — close all optional prompts silently:**
```
&promptAnswerMode=2
```

---

## Library surface URL structure

The Library surface uses path-based URLs instead of query params. The prompt parameters (`valuePromptAnswers`, `elementsPromptAnswers`, etc.) and their encoding rules are identical to BI Web.

```
https://<host>/MicroStrategyLibrary/app/<projectID>/<objectID>/<pageKey>?elementsPromptAnswers=...
```

- `<pageKey>` follows a `K##--K##` pattern (e.g. `K53--K46`)
- Prompt parameters are appended as a standard query string

**Example:**
```
https://host/MicroStrategyLibrary/app/BDC3377F.../B88B1A49.../K53--K46/?elementsPromptAnswers=8D679D4F...%3B8D679D4F...%3A11%5EArt%20%26%20Architecture,8D679D37...
```

---

## Core URL parameters for report/document execution

| Parameter | Value / Description |
|---|---|
| `evt` | `4001` = runReport, `2048001` = executeRWDocument |
| `src` | Page component handling the action (mirrors `evt`, e.g. `mstrWeb.4001`) |
| `reportID` | GUID of the report |
| `documentID` | GUID of the document |
| `reportViewMode` | `1`=Grid, `2`=Graph, `3`=Both |
| `currentViewMedia` | `2`=DHTML, `8`=Flash, `16`=Excel, `32`=PDF |

---

## Source

MicroStrategy Web SDK documentation — [Passing Prompt Answers Using the URL API](https://www2.strategy.com/producthelp/Current/websdk/content/topics/urlapi/Passing_Prompt_Answers_Using_the_URL_API.htm)
