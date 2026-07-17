**Purpose:** The **four prompt types** as they render at runtime — list selection, typed value, attribute filter, metric filter — with their panels, step flows, search syntax, and validation rules.
**Related:** [../prompt-answering-ui.md](../prompt-answering-ui.md), [./README.md](./README.md), [./answer-reuse.md](./answer-reuse.md), [../prompt-concepts.md](../prompt-concepts.md), [../../bi-web/prompt-authoring.md](../../bi-web/prompt-authoring.md)

> Source: MicroStrategy Web Help docs (www2.microstrategy.com/producthelp/Current/MSTRWeb), extracted 2026-05-07.

---

## Type 1 — List selection prompt (Attribute Element / Object)

### Panels
- **Available** panel (left): all items available to select from
- **Selected** panel (right): items chosen as the answer

### Steps
1. In the **Available** panel, click to select items (`CTRL`+click for multi-select)
2. Click the **right-arrow** icon to move items to **Selected**
3. To remove: select in **Selected**, click the **left-arrow** icon
4. Reorder answers using **Move an Answer Up** / **Move an Answer Down** icons
5. Click **Next** (more prompts) or **Run Report** / **Run Document**

### Search syntax (for large Available lists)

| Pattern | Syntax | Example |
|---|---|---|
| Starts with | `word*` | `south*` |
| Ends with | `*word` | `*west` |
| Exact match | `"word"` | `"South"` |
| Starts + ends | `s*th` | `s*th` |
| Contains | `s%th` | `s%th` |
| By attribute form | `[Form Name]:value` | `[First Name]:Maxwell` |

### Notes
- Default answers may pre-populate — modify as needed
- If the designer configured **required** answers, the report will not run until the field is filled

---

## Type 2 — Typed value prompt (Constant / Value)

### Steps
1. Type your answer directly into the text field
2. For **date prompts**: click the calendar icon to open the date picker; check **"Display time picker"** to include a timestamp (unchecked by default)
3. Click **Next** or **Run Report** / **Run Document**

### Field types and validation

| Prompt data type | Valid input | Constraint |
|---|---|---|
| Date | Date value or calendar picker | e.g. `8/14/2008` |
| Numeric | Integers or decimals | Up to 15 digits |
| Text | Any string | Alphabetic or string |
| Big Decimal | Integers or decimals | Up to 38 digits |
| Long | Integers only | Up to 10 digits |

### Notes
- Required prompts show an error and block execution if unanswered
- Cleared default answers reappear if the user reprompts

---

## Type 3 — Attribute filter prompt (Hierarchy / Attribute Qualification)

### Panels
- **Available** pane: browse attributes and attribute elements
- **Selected** pane: active filter conditions
- **Qualify** / **Select** drop-downs: define filter type per condition

### Steps
1. Check the **Selected** pane for existing answers; keep, modify, or add conditions — then click **Next** to skip, or proceed to build
2. In the **Available** pane, pick an attribute or element:
   - Non-underlined items: click to select, double-click to move
   - Underlined items: hover to highlight, click the highlighted area to select
   - Multi-select: `SHIFT` or `CTRL`, then click **Add**
3. Choose filter type from the first drop-down:

   **Option A — Qualify on attribute form:**
   - Select **"Qualify"** → pick form (`ID`, `DESC`, or custom form)
   - Choose an operator (e.g. `Greater than`, `Equals`)
   - Click **Value** → type values or **Import** from file (see file import section below)

   **Option B — Qualify on attribute elements:**
   - Select **"Select"** → choose `In List` or `Not in List`
   - Click **Empty** to open element picker
   - Add elements via the **Add** icon → click **OK**

4. Click **Next** (more prompts) or **Run Report** / **Run Document**

---

## Type 4 — Metric filter prompt (Metric Qualification)

### Controls in the Set Qualification pane

| Step | Control | Action |
|---|---|---|
| 1 | Right pane | Click inside to begin |
| 2 | **Output Level** + `...` | Optionally select metric calculation level |
| 3 | **Metric** field + `...` | Type or browse to the target metric → **OK** |
| 4 | **Function** drop-down | Choose: `Metric Value`, `Rank`, or `Percent` |
| 5 | **Operator** drop-down | Pick operator (e.g. `Greater Than`, `Less Than`) |
| 6 | **Value** field | Enter the threshold number |
| 7 | **OK** button | Closes the Set Qualification pane |

### Steps
1. Build the metric qualification using the controls above
2. Click **Next** (more prompts) or **Run Report** / **Run Document**

---
