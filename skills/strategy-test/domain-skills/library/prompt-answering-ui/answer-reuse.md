**Purpose:** Answering a prompt from something other than typing — **file import** for attribute-filter prompts, and **personal (saved) answers** (save, reuse, rename, delete).
**Related:** [../prompt-answering-ui.md](../prompt-answering-ui.md), [./README.md](./README.md), [./prompt-types.md](./prompt-types.md), [../report-authoring/prompts.md](../report-authoring/prompts.md)

> Source: MicroStrategy Web Help docs (www2.microstrategy.com/producthelp/Current/MSTRWeb), extracted 2026-05-07.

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
