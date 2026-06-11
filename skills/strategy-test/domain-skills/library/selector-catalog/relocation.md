**Purpose:** Library 26.07 — relocating and copying any selector subtype: Duplicate / Copy To / Move (all on the `[aria-label="Context Menu"]` hover-button), the target- and format-preservation rules, re-find-by-trait, the FilterBox-scoped has-targets check, layout-mode placement, and transient-error retry.
**Related:** [../selector-catalog.md](../selector-catalog.md), [./advanced-subtypes.md](./advanced-subtypes.md), [../dashboard-authoring/panel-stack.md](../dashboard-authoring/panel-stack.md), [../dashboard-authoring/information-window.md](../dashboard-authoring/information-window.md)

## Duplicate / Copy To / Move — all live on the `[aria-label="Context Menu"]` hover-button

Every selector subtype's relocation ops live on the FilterBox `[aria-label="Context Menu"]` hover-button menu (a direct child of the widget root) — the **same** button that carries `Delete`. The full menu carries `Duplicate`, `Copy to`, `Edit Targets…`, `Format`, `Copy Formatting`, `Paste Formatting`, `Delete`, z-order, plus subtype config items (`Display Style`, `Edit Target Panel Stack` for Panel Selectors, `Unset Selector` / `Allow Multiple Selections` for AM Selectors).

- The **body right-click** menu only ever shows `Format / Copy Formatting / Paste Formatting` — no Duplicate, Copy to, or Delete.
- **`Ctrl+D` / `Cmd+D` are confirmed no-ops** for every selector subtype.
- Some menu items (notably `Duplicate` and the `Copy to ▸ New Panel` submenu item, especially inside Information Windows) require a **framework `.click()`** — a pixel click at the item's center silently misses and leaves the menu open. Open the menu with `btn.click()`, then `.click()` the matched `.mstrmojo-ui-Menu-item`.

```bash
playwright-cli --raw eval '() => { const fb = document.querySelector(".mstrmojo-FilterBox"); fb.querySelector(":scope > [aria-label=\"Context Menu\"]").click(); }'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Duplicate").click()'
```

### Duplicate — born un-targeted, container-scoped, source preserved

A Duplicate lands in the **same container** as the source (page-level → same page; in-panel → same panel/stack; nested → same parent panel stack; in-Information-Window → same in-window panel stack) and is **born un-targeted** (`.btn-select-targets` present, renders `Select Target`). The **original keeps its committed target** (`.btn-select-targets` absent) — **no silent retarget** of the original or any neighbour viz was ever observed. Verify target-preservation on the **ORIGINAL**, not the copy.

> **Exception — page-level Parameter Selector:** its Duplicate **retains** the target binding on **both** copies (the duplicate is NOT born un-targeted), because a Value-param's binding is parameter-driven, not target-viz-driven. An in-panel Parameter Selector duplicate likewise keeps its param/source binding.

### Copy To — destinations and remap rule

The `Copy to` item is a `.pop` submenu (hover the parent `.item.pop` to expand a separate `.mstrmojo-ui-Menu-item` container — it anchors to the LEFT of the menu):

| Selector location | Copy-to destinations |
|---|---|
| Page-level | other pages in the current chapter (**current page excluded**) + `New Page` + other chapters by name + `New Chapter` |
| In-panel / nested | `New Panel` only (plus sibling panels if they exist) |
| In Information Window | the window's other panels (`Panel 2`, …) + `New Panel` — **NOT** pages/chapters |

There is **no literal "This Page" entry** — same-place copy is the separate `Duplicate` item; map any spec wording of "Copy to This Page" onto `Duplicate`. Clicking `New Page` / `New Chapter` / a page name **auto-navigates** the editor to the destination; **copy-to an existing page does NOT navigate** (title/URL stay stale — verify by the destination's content, not the URL).

**Target-remap rule** — Copy To carries the source/object binding but remaps the **target** only when a compatible grid already exists at the destination or is co-copied:
- **Cleared (born un-targeted)** on `New Page` / `New Chapter` / a fresh `New Panel` (no compatible target co-copied) — this is the common case for a lone selector.
- **Remapped** when copying to an **existing page that already holds a compatible grid** (e.g. an AM Selector auto-renames `Selector 1 → Selector 2` and binds onto the destination grid), or when the whole group is co-copied (Group Copy To remaps to the copied grid).
- **Trap:** even when `Copy to ▸ New Panel` co-copies a structural grid into the new panel, a **single** selector's target still **clears** (the grid lands empty/unbound — no auto-remap). Only Group Copy remaps to a co-copied grid.

#### C1 invariant gate — lone-selector "born un-targeted" is intended behavior

The **Cleared (born un-targeted)** outcome on `New Page` / `New Chapter` / a fresh `New Panel` (no compatible grid co-copied) is **documented-correct behavior** for a lone selector — it is **not a defect**.

The C1 association-parity invariant (`xf_association_type_parity_across_remapping_on_copy_or_move`) covers whether the association type is preserved when a selector is copied/moved and its target is remapped. This invariant must therefore be **gated on the runtime predicate `co_copied`**:

- **Assert association parity** ONLY when a compatible target was co-copied (`co_copied=true`): either an existing-grid destination (the selector lands on a page that already holds a compatible grid) or a Group Copy (the whole group is co-copied together).
- **Do not assert** when `co_copied=false` (the lone-selector born-un-targeted case) — the invariant is **intent-only** in that context. No defect is raised.

This is the design §10/§13 "0 false defects on the lone-selector control" guarantee. In the executor, `evaluateRuntimeGate('co_copied', {co_copied:false, group_vs_lone:'lone'})` returns `false`, preventing the assertion from firing.

`inv_id` for this invariant is minted from the article frontmatter as `sha1(pattern_id + ':' + invariant_index)` — stable across runs and independent of the auditor's per-run filled text. Cross-reference: `skills/qa-browser-test/scripts/lib/invariantOracle.mjs`.

### Format-preserve across Duplicate and Copy To

Where a selector has any authorable format, **both Duplicate and Copy To preserve it** (format-preserve and target-preserve are independent — copies inherit formatting but reset target binding). Two verification traps:

- **Format lands on inner nodes, not the FilterBox root.** Text colour/weight/font live on `.mstrmojo-DocSelector` / `.content` / option labels (`.item-wrapper`); container fill lives on the `.mstrmojo-TextBox` or FilterBox root. A `getComputedStyle(filterBox).color` check reads the default and falsely reports "format lost" — fingerprint the union of `[box, ...box.querySelectorAll('*')]` filtered to `offsetHeight>0`, or read the Format pane values.
- **Selection-state white-text false negative.** A freshly Duplicated/Copied selector renders all options in the `item selected` highlight (white-on-blue), masking the custom text colour at render time. Read text colour from a **non-selected** option, or trust the Format pane.
- **Read-back via the Format pane** when the copy is un-targeted (a born-un-targeted Panel Selector renders `Select Target` with no LinkBar labels to sample): open `Format` from the Context Menu, switch to the `Text and Form` sub-tab, and read the font dropdown / size input value.
- **Copy Formatting → Paste Formatting carries only the visual format layer, NOT `Display Style`** — a Button-Bar source pasted onto a Link-Bar target stays Link Bar. Duplicate (full clone) preserves Display Style; Copy/Paste Formatting does not. Tests must not treat Display Style as a "format" for Copy/Paste-Formatting verification.

The selector's Format pane has up to 3 sub-tabs (`[aria-label="Selector Options"]` = Style/Selections, `[aria-label="Text and Form"]` = General Font/B-I-U/size/text-colour/Border + Selection Fill, `[aria-label="Title and Container"]` = Container Fill/Border/Radius/Shadow). For AM and Panel Selectors the Format pane is reached via the FORMAT menubar `Format Selected Container` (they have no data EDITOR pane); for E/V and Parameter selectors via the Context Menu `Format` item. See [../../_shared/dashboard-formatting.md](../../_shared/dashboard-formatting.md) for the AntD font-size / color-picker gotchas.

### Re-find widgets by trait, never by cached id

Widget `mstrNNNN` ids **re-instantiate after every format edit, Duplicate, Copy To, Style change, and page navigation**. Never cache an id across an operation — re-find by class + trait (selected state, computed style, panel membership, has-targets).

### Has-targets check must be FilterBox-scoped

The committed-target signal is `.btn-select-targets` **removed** from the **real (non-overlay)** widget. While a selector is selected, the Format pane renders a **ghost** `.btn-select-targets` (parent `.mstrmojo-VIPanelContents` / `.overlay`) that inflates any global count. Scope to the non-overlay box via a `:scope` query:

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-AMSelectorBox")).filter(v => v.offsetHeight>0 && !v.className.includes("overlay")).map(s => ({ targeted: !s.querySelector(".btn-select-targets") }))'
```

> **Value-param Parameter Selectors have NO functional `.btn-select-targets`** (one exists at rect 0,0 doing nothing). For this subtype the has-targets indicator does not apply — check **value-input presence** (`!!fb.querySelector("input")`) + parameter source binding instead.

### Layout mode governs duplicate placement, not a literal 20px offset

On **free-form** pages a duplicate lands at a free-form offset (observed +16 to +468px across runs, not a flat 20px) on the same page/panel; on **Auto (responsive)** pages it **reflows/stacks** into the auto-flow (offsets like -54px, or auto-positioned above the original). Same-container placement and target-preservation invariants hold regardless of layout mode — the spec's "20px" is a label nuance.

### Transient server errors during Copy/Duplicate — dismiss and retry once

- A `Copy to <page>` can surface a transient `An error has occurred … no healthy upstream` mojoAlert (Envoy/Istio gateway, NOT a Copy-To defect). Its `.mstrmojo-Editor-curtain` then **intercepts all pointer events** (including page nav) until OK is clicked — dismiss the `[id^=mojoAlert]` OK button first, then retry.
- **Parameter Selector Duplicate** is occasionally intermittent (generic `An error has occurred` dialog on first attempt) — dismiss OK, sleep ~4s, retry once; it duplicates cleanly.

See [../../../interaction-skills/waits.md](../../../interaction-skills/waits.md) for the editor-pacing rule and the "session may have timed out" transient.
