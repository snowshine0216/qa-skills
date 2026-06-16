**Purpose:** Create a new prompt object in BI Web Design Mode — value/numeric prompts, element list prompts, and expression prompts. Covers UI flow and task-API approach.
**Related:** [./README.md](./README.md), [./report-authoring.md](./report-authoring.md), [./url-api-prompt-answers.md](./url-api-prompt-answers.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Prompt types

> ⚠️ **Correction:** The BI Web `promptType` URL parameter does NOT map 1→Value, 2→Expression, 3→Object, 4→ElementList. The actual mapping (verified live 2026-04-25) is below.

| `promptType` | `promptExpressionType` | UI Name | Use case |
|---|---|---|---|
| `1` | `14` (constDataType) | Value Prompt | User enters a text, date, or number at runtime |
| `2` | — | Attribute Element List | User picks elements of an attribute (e.g. regions, categories) |
| `3` | `17` | Attribute Qualification Prompt | User qualifies on an attribute's ID, description, or form |
| `3` | `16` | Hierarchy Qualification Prompt | User qualifies on attributes/elements from a hierarchy |
| `3` | `10` | Metric Qualification Prompt | User qualifies on one or more metrics |
| `4` | — | Object Prompt | User picks one or more objects (attributes, metrics, etc.) |

**Direct-navigation URLs (faster than the wizard):**

```bash
# Value Prompt
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb?evt=3004&src=mstrWeb.3004&target=editPrompt&promptType=1&constDataType=14"
# Attribute Element List
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb?evt=3004&src=mstrWeb.3004&target=editPrompt&promptType=2"
# Attribute Qualification Prompt
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb?evt=3004&src=mstrWeb.3004&target=editPrompt&promptType=3&promptExpressionType=17"
# Object Prompt
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb?evt=3004&src=mstrWeb.3004&target=editPrompt&promptType=4"
```

## Create prompt — UI flow (primary browser path)

**Shortcut:** The BI Web Home page has a `Create Prompt` link (look for it in the Quick Actions / shortcuts panel). This is faster than Data → Manage Prompts. Alternatively, navigate directly to a specific prompt type using the URLs in the table above.

```bash
# After logging into MicroStrategy Tutorial project:
playwright-cli snapshot  # find the "Create Prompt" link in Quick Actions section
playwright-cli click "text=Create Prompt"
# Prompt type selection page loads — 6 types shown as icon+link
# OR navigate directly via URL (fastest, skips type-selection page)
```

### Step 1 — Set the prompt title (`#p_title`)

The title field (`#p_title`) lives on the **General tab**, not the Definition tab (which opens by default). Clicking the General tab via `span.mstrTabSetTab:has-text('General')` is unreliable — the selector sometimes fails to match. Use JS eval instead:

```bash
# Write JS to a temp file to avoid zsh history-expansion errors with ! characters
cat > /tmp/set_title.js << 'JSEOF'
() => {
  const el = document.querySelector('#p_title');
  if (!el) return 'not found';
  el.value = 'My Prompt Name';
  el.dispatchEvent(new Event('input', {bubbles: true}));
  el.dispatchEvent(new Event('change', {bubbles: true}));
  return el.value;
}
JSEOF
playwright-cli --raw eval "$(cat /tmp/set_title.js)"
```

> Use `--raw eval` (not plain `eval`) when you expect a small JSON result — plain `eval` appends page metadata that can bury the return value.

### Step 2 — Per-type required fields (validation blocks Save)

Each prompt type requires filling in specific fields before the Save/Save As dialog will open. Skipping them shows "Select an object before continuing." — dismiss with the OK button, then complete the required step.

| Prompt type | Required before Save | How |
|---|---|---|
| Value (Type 1) | Select a value sub-type (Numeric is pre-selected) | Click the Numeric radio on the Definition tab |
| Attribute Element List (Type 2) | Select an attribute | Click **Select Attribute…** → search → click result → **OK** |
| Attribute Qualification (Type 3) | Select an attribute | Click **Choose an attribute:** radio (enables the button) → **Select Attribute…** → search → click result → **OK** |
| Object (Type 4) | Add at least one object | Click **Use a predefined list of objects:** radio → **Add…** → navigate (e.g. Schema Objects) → search → click result → **Add** img → **OK** |

### Step 3 — Save As to target folder

```bash
playwright-cli click "link[text='Save As... Save As...']"  # or use snapshot ref, e.g. e32
# Dialog opens showing Shared Reports at root
# Navigate: click "_strategy-test" → click "prompt"
# Then fill Name: field and click OK
playwright-cli fill "textbox[name='Name:']" "My Prompt Name"
playwright-cli click "button[name='OK']"
```

**Known constraint — wizard dropdowns:** The prompt type and data type dropdowns require `isTrusted` events. `playwright-cli click` on the dropdown element fires a native trusted event and should work. If the dropdown does not respond, use the `captureDomEvent` approach:

```javascript
// captureDomEvent for a select/dropdown that ignores synthetic events
const el = document.querySelector('<selector for the dropdown>');
let widget = null;
for (const k of Object.keys(mstrmojo.all)) {
  const w = mstrmojo.all[k];
  if (w && w.domNode && w.domNode.contains(el)) { widget = w; break; }
}
if (widget) widget.captureDomEvent('change', el, { type: 'change', target: el });
```

> This follows the same pattern as right-clicking object browser items. See [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md) for the full `captureDomEvent` reference.

> **Status:** `captureDomEvent` path for prompt wizard dropdowns is not yet live-verified — if it works or fails, capture the result in `../../drafts/inbox.md`.

## Create prompt — task API (last resort, requires user confirmation)

> ✅ **Verified 2026-04-25:** All 4 prompt types (Value, Element List, Attribute Qualification, Object) can be created via the browser UI path above. The task API is not needed for normal prompt creation.

> ⚠️ **Guardrail:** This approach calls `fetch()` against a REST endpoint and is **forbidden by default** in browser tests. Only use it if the browser UI is completely broken AND you have received explicit user confirmation. See SKILL.md § Non-negotiables.

```javascript
// 1. Build the prompt XML (Value / Numeric prompt)
const promptXML = `<prompts>
  <prompt>
    <title>My Value Prompt</title>
    <type>1</type>
    <restriction>
      <dataType>numeric</dataType>
    </restriction>
    <answers>
      <answer><value>0</value></answer>
    </answers>
  </prompt>
</prompts>`;

// 2. Save to a folder via taskProc
const params = new URLSearchParams({
  taskId: 'savePrompt',
  taskEnv: 'xhr',
  taskContentType: 'json',
  promptXML: promptXML,
  objectName: 'My Value Prompt',
  parentFolderID: '6E677589CC42E49F55AEBF90AF9129B4',  // prompt folder from env.json
  projectID: '',   // resolved from mstrApp.projects[0].id
  sessionState: '' // resolved from mstrApp.sessionState
});
const resp = await fetch('/MicroStrategy/servlet/taskProc', {
  method: 'POST', body: params,
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
});
const data = await resp.json();
// data.taskResponse.objectID → the new prompt's object ID
```

```javascript
// Helper: get projectID and sessionState from the page
const projectID = mstrApp.projects[0].id;
const sessionState = mstrApp.sessionState;
```

## Check if a prompt already exists (re-use pattern)

Before creating, check the prompt folder via the browser object browser UI, or use the task API as a last resort (requires user confirmation — see guardrail above).

```bash
# Browser path: navigate to the prompt folder in BI Web and read the list
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb"
# Navigate: File > Open > navigate to Shared Reports > _strategy-test > prompt
# Read snapshot to see existing prompt names
ls -t .playwright-cli/*.yml | head -1 | xargs grep -E 'link|item|title' | grep -i prompt | head -10
```

> Task-API alternative (last resort, requires user confirmation):
> `taskId=folderBrowse`, `folderID=6E677589CC42E49F55AEBF90AF9129B4`, `objectTypes=6`

## Known env.json keys

- `promptFolderPath`: `Shared Reports > _strategy-test > prompt`
- `promptFolderId`: `6E677589CC42E49F55AEBF90AF9129B4`

## Capture anything new

Append to `../../drafts/inbox.md` if a new prompt type, a new task parameter, or a new wizard quirk is discovered.
