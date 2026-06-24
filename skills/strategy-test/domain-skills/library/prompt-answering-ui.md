**Purpose:** End-user UI flows for answering all prompt types when running a prompted report or dashboard in MicroStrategy Web/Library — panels, controls, button names, search syntax, validation rules, personal answers, and file import. Use this as the browser interaction guide when a prompt dialog appears during test execution.
**Related:** [./prompt-concepts.md](./prompt-concepts.md), [../bi-web/prompt-authoring.md](../bi-web/prompt-authoring.md), [../bi-web/url-api-prompt-answers.md](../bi-web/url-api-prompt-answers.md)
> Web SDK prompt-type model + programmatic answer patterns: strategy-knowledge wiki article `library-web-prompt-sdk-model-reference`.

> Source: MicroStrategy Web Help docs (www2.microstrategy.com/producthelp/Current/MSTRWeb), extracted 2026-05-07.

---
## Element-list cart prompt: distinguish Available/Selected by x-position, use REAL dblclick to move, watch the pre-highlighted default item; Run = div.mstrPromptEditorButtonRun

```text
const items=[...document.querySelectorAll('div.mstrListBlockItem,div.mstrListBlockItemSelected')]; const el=items.find(it=>it.getBoundingClientRect().x<800 && /Electronics/.test(it.textContent)); el.setAttribute('data-qa-tag','x'); /* then */ playwright-cli dblclick "[data-qa-tag='x']"; /* run */ playwright-cli click 'div.mstrPromptEditorButtonRun'
```

Evidence: On QA-ElemList-Prompt-Report (Library 26.x, tec-l-1183620) the element-list (shopping-cart) prompt renders Available/Selected as two .mstrListBlockItem columns distinguishable ONLY by x-position (left Available x~579, right Selected x~956); there is no per-list ancestor selector. A real Playwright dblclick on a .mstrListBlockItem MOVES it across; a synthetic dispatchEvent('dblclick') does NOT register. The PRE-HIGHLIGHTED item (class mstrListBlockItemSelected) is the one that moves when you dblclick a *different* row's name, so to answer with exactly 'Electronics' you must (1) clear any default by dblclicking the right-column item back, then (2) dblclick the left-column Electronics row. Verify by reading body innerText slices between 'Available:' and 'Selected:'. Run button is div.mstrPromptEditorButtonRun (text 'Apply').
## Element-list cart prompt can be answered deterministically with single-click-row + Add button (span.mstrBGIcon_tbAdd) instead of the dblclick recipe; verify via body innerText 'Selected:' slice. Pre-highlighted default (mstrListBlockItemSelected) is just a highlight, not a Selected-column member.

```text
items=[...document.querySelectorAll('div.mstrListBlockItem,div.mstrListBlockItemSelected')]; click target row; playwright-cli click 'span.mstrBGIcon_tbAdd'; assert /Selected: Electronics/.test(body.innerText); run: playwright-cli click 'div.mstrPromptEditorButtonRun'
```

Evidence: On QA-ElemList-Prompt-Report (tec-l-1183620, Library 26.x) the element-list prompt initially rendered all 4 elements (Books/Electronics/Movies/Music) in the Available column at the SAME x (439); 'Books' carried class mstrListBlockItemSelected as a pre-highlight only (Selected text = '(none)'). A single playwright-cli click on the Electronics row moved its highlight off Books, but did NOT move it to Selected; clicking the toolbar Add button (span.mstrBGIcon_tbAdd, title='Add') then moved exactly Electronics into Selected ('Selected: Electronics', Available='Books Movies Music'). Apply = div.mstrPromptEditorButtonRun (text 'Apply').
## Overview — prompt types at runtime

| User-facing type | What the user does | Underlying prompt type |
|---|---|---|
| List selection | Pick items from Available → Selected panels | Attribute Element / Object prompt |
| Typed value | Enter a date, number, or text in a field | Value (Constant) prompt |
| Attribute filter | Build a filter qualification on an attribute | Hierarchy / Attribute Qualification prompt |
| Metric filter | Build a filter qualification on a metric | Metric Qualification prompt |

---

## Common prompt page structure

- Prompts are presented **sequentially** — one prompt or a group per page
- **Next** button advances to the next prompt when more remain
- **Run Report** / **Run Document** button appears on the last prompt or the summary page
- Bottom of prompt page: optional **Report Message Name** field — renaming here affects only your personal History List copy, not the source object
- **Reprompt** icon on the Standard toolbar: re-opens the prompt dialog after a report has run, allowing new answers without navigating away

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

## File import for attribute filter prompts

Supported for: **Hierarchy prompts** and **Attribute Qualification prompts** only.

**Supported formats:** `.txt` or `.csv` (comma-separated values, e.g. `"Southeast, Central"`)

### Steps
1. In the **Selected** pane, choose the attribute to filter on
2. Click the **Import** button above the pane
3. Click **Browse…** → navigate to your file → click **Open**
4. Click **Import** to preview file contents
5. Click **OK** — the Selected pane updates with imported values

---

## Personal (saved) prompt answers

Designers must enable this feature. When enabled, users can save, reuse, rename, and delete named answer sets.

### Saving

**Single answer (simple re-use):**
- Check **"Remember this answer"** — the answer auto-applies on all future runs of this report

**Multiple named answers:**
1. Check **"Save this answer when the report is run"**
2. Enter a label in the **Name** field
3. Optionally check **"Set as Default"** for automatic application
4. Click **Run Report** / **Run Document**

### Reusing
1. Open the prompted report/document
2. Click **Load Answers**
3. Pick the desired saved answer set from the list
4. Click **Run Report** / **Run Document**

*(Single-answer saves apply automatically — no manual selection needed)*

### Renaming
1. Click **Load Answers** → **More Options**
2. Select the target answer → click the **Rename** icon
3. Enter new label → **OK**

### Deleting
1. Click **Load Answers** → **More Options**
2. Select the target answer → click the **Delete** icon
3. Confirm with **OK**

---

## Testing checklist — prompt answering UI

- [ ] Prompt dialog appears immediately after clicking a prompted report/dashboard
- [ ] Correct prompt type rendered for each prompt (list / text field / attribute filter / metric filter)
- [ ] Default answers pre-populate where configured
- [ ] Required prompts block execution and show an error when unanswered
- [ ] List search syntax works: `*`, `"exact"`, `%`, `[Form]:value`
- [ ] **Next** navigates between multiple prompts; **Run Report** fires after the last
- [ ] After running: **Reprompt** icon re-opens the dialog
- [ ] Personal answers: **Load Answers** button appears when feature is enabled; saved answers are selectable
- [ ] For `{&PromptN&}` token scenarios: each prompt answer appears resolved in dashboard content after execution; no raw `{&PromptN&}` strings remain
