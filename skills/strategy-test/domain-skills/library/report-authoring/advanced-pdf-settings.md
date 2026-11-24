**Purpose:** Report Properties > Export Options > **Advanced PDF Settings** in the Library report editor: how to open it, what Done and File > Save send, where to read the stored values without your own REST call, the Auto-Text `{` picker (keyboard or mouse depending on the build), the unnamed Apply All select, and the decimal-entry trap. Product behaviour (orientation swap, Apply all semantics, token resolution, owner-ruled limitations) lives in the knowledge article `knowledge/domain/library-report-pdf-export-limitations-BCVE-11350.md`.
**Related:** [./README.md](./README.md), [./save-commit-oracle.md](./save-commit-oracle.md), [./export-macros.md](./export-macros.md), [./template-and-certify.md](./template-and-certify.md), [../export-url-allowlist.md](../export-url-allowlist.md), [../preferences.md](../preferences.md), [../../webstation/project-settings.md](../../webstation/project-settings.md), [../../../interaction-skills/browser-session-routing.md](../../../interaction-skills/browser-session-routing.md)

## Open Report Properties from the File menu in one shell call; the toolbar button can be inert

Advanced PDF Settings is a second view inside the dialog's Export Options tab (Back / Done / Cancel). The File menu closes between `playwright-cli` calls, so open it and click the item in the same bash call. Clicking the menu item's `data-feature-id` wrapper does not open the dialog: click the inner control, `role=menuitem[name="Report Properties"]` (or the inner `button "Report Properties"` ref from a fresh snapshot). On web 11.6.1200.00598J the editor toolbar's "Report Properties" button did nothing; the File-menu path worked on 00554J and 00598J, so use it on every build.

```bash
playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; sleep 3; playwright-cli click 'role=menuitem[name="Report Properties"]'; sleep 5
playwright-cli click 'role=dialog >> text=Export Options'
playwright-cli click 'role=dialog >> text=Advanced PDF Settings'
```

## Done applies to the open instance only; File > Save persists

Done sends `PUT /api/model/reports/<id>?showExpressionAs=tree&showAdvancedProperties=true` to the editor instance. Nothing reaches metadata until File > Save (`POST /api/model/reports/<id>/instances/save` 201; one click with no User Comments dialog on 00554J, see [./save-commit-oracle.md](./save-commit-oracle.md)). The toolbar Save never looks disabled, so it says nothing about unsaved changes: File > Close raising "Do you want to save your report?" does. Done-applied and saved are different test states (knowledge `xf_apply_commit_split_state_by_entry_point_matrix`).

```bash
playwright-cli network --clear
# change a field, click Done
playwright-cli network --filter 'showAdvancedProperties'   # PUT => applied to the session only
# File > Save
playwright-cli network --filter 'instances/save'           # POST 201 => persisted
```

## Read stored values from the editor-load response the page already makes

The editor load issues `GET /api/model/reports/<id>?showExpressionAs=tree&showAdvancedProperties=true`; its advanced properties carry every `[ExportPDFSettings].[*]` value, inherited or stored. Arm the wait in the same `run-code` as the navigation, with a long timeout (the response can take 30 s or more). Header and footer tokens are stored as HTML, `<P>{&amp;Token}</P>`, so compare against the escaped form.

```bash
playwright-cli run-code "async page => { const r = page.waitForResponse(x => x.request().method() === 'GET' && x.url().includes('/api/model/reports/<id>?') && x.url().includes('showAdvancedProperties=true'), { timeout: 120000 }); await page.goto('<editor-url>'); const s = await (await r).text(); return [...s.matchAll(/ExportPDFSettings[^{}]{0,300}/g)].map(m => m[0]).slice(0, 40); }"
```

## Auto-Text `{` picker: keyboard on older builds, mouse from react-report-editor v1.2612.194

Pressing `{` in a header or footer field opens `ul.mstr-TextAssistant-suggestions.pdf-auto-text-suggestions` (press the key, do not `type` it; see [../consumption-view.md](../consumption-view.md)).

- **Before RRE v1.2612.194** (seen on web 11.6.1200.00554J and 00598J): the list is z-index 999, behind `.ant-modal-wrap` (1000). Mouse clicks land on the modal. Insert with ArrowDown + Enter.
- **From RRE v1.2612.194** (web-dossier 11.6.1200.00787, react-report-editor PR #1908): the list and the insert-image `.pdf-image-popover` are z-index 1600 and take mouse clicks.
- **Every build:** Enter or Tab on the open list inserts the highlighted token (the first, `{&Page}`, if you did not move). To type a literal brace, press Escape before continuing.

Run the stacking oracle first instead of assuming the build:

```bash
# true => mouse works; false => keyboard only; "closed" => the list is not open
playwright-cli --raw eval '() => { const li = document.querySelector("ul.pdf-auto-text-suggestions li"); if (!li) return "closed"; const b = li.getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest("li") === li; }'
# mouse (newer builds): click the item centre by text
playwright-cli run-code "async page => { const li = page.locator('ul.pdf-auto-text-suggestions li', { hasText: 'Execution Date' }).first(); const b = await li.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }"
# keyboard (older builds)
playwright-cli press ArrowDown; playwright-cli press Enter
```

## The Apply All select has no accessible name and its options get no snapshot refs

"Apply all" at the top of Advanced PDF Settings (26.12: Inherit project-level settings / On / Off) is an unlabelled `.ant-select`. Open it with a `run-code` locator click, then choose by title (or ArrowDown + Enter).

```bash
playwright-cli run-code "async page => { await page.getByRole('dialog').locator('.ant-select').filter({ hasText: /^(Inherit project-level settings|On|Off)$/ }).first().click(); await page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)').getByTitle('On', { exact: true }).click(); }"
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=dialog] .ant-select-selection-item")].map(e => e.textContent)'
```

## Do not type decimals when the UI language uses a decimal comma

On 00554J, an account whose Library language was German saved typed size and margin decimals without the separator (1.5 became 15). Pool accounts can carry another session's language ([../../../interaction-skills/browser-session-routing.md](../../../interaction-skills/browser-session-routing.md)): read `html lang` after login, and switch the account to English or enter whole numbers before testing numeric fields.

```bash
playwright-cli --raw eval '() => document.documentElement.lang'   # anything but "en" => no typed decimals
```

Evidence: BCVE-11350 qa-test-run 20261118-1132 and verify runs on tec-l-1183620 (web 11.6.1200.00554J and 00598J, 2026-11-18/19); BCVE-11756 verify on RRE v1.2612.194 / web-dossier 11.6.1200.00787 (2026-11-19, `elementFromPoint` returned the list item).
