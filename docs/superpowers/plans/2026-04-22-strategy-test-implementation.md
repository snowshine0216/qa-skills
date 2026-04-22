# strategy-test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a pure-knowledge skill at `skills/strategy-test/` containing `SKILL.md`, `workflows/`, `domain-skills/{library,webstation,bi-web}/`, `interaction-skills/`, `drafts/`, and `benchmarks/` — seeded from six `knowledge/operational/*.md` articles per the design spec, with no runtime code.

**Architecture:** Markdown-only. Every file opens with a one-line `purpose` and a `Related:` line (on lines 1–2 of the body), body is snippet-first, and each file stays ≤ ~200 lines. Consumers (e.g. future `strategy-browser-test`) invoke via `Skill({ skill: "strategy-test" })`, scan the Topic Map in `SKILL.md`, and read files lazily. Self-owned evolution loop via gitignored `drafts/inbox.md` — nothing in `drafts/` is ever committed.

**Tech Stack:** Markdown only. Runtime reference is `playwright-cli` (already installed at `.claude/skills/playwright-cli/`). No Node, Python, or tests at the skill level — validation is the 10-item acceptance checklist in spec §11.

**Spec:** [docs/superpowers/specs/2026-04-22-strategy-test-design.md](docs/superpowers/specs/2026-04-22-strategy-test-design.md) — authoritative source of truth. All content rules (§4a Topic Map, §5 File Conventions, §6 Seeding, §7 Evolution) are locked in the spec; this plan translates them into concrete file-by-file tasks.

---

## Notes for the executor

- **CLAUDE.md's TDD rule does not apply here.** strategy-test ships zero executable code in v1 — no `.mjs`, no `.py`, no scripts. Validation is content-shape, not behavior. The per-task "verify" step uses `head`, `wc -l`, and `rg` to check structure instead of `vitest`.
- **All file paths are relative to the worktree root**: `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/interesting-tharp-9a4d13/`. Never write to the main repo path (see HANDOFF.md §"What Didn't Work").
- **Naming**: under `domain-skills/<surface>/`, files are named by FEATURE (`custom-application-banner.md`), NOT by SPA (`admin-modeling.md`). See HANDOFF.md §"What Didn't Work".
- **Commit cadence**: one commit per logical group (after each task batch). Messages use `feat(strategy-test): ...` per the repo's existing convention (check `git log --oneline -n 5` if unclear).
- **Source articles** live at `knowledge/operational/`. Keep the originals untouched — strategy-test is a fresh copy, not a move.
- **Cross-link syntax**: inside a topic/interaction file, the `Related:` line lists relative paths from THAT file's perspective. Example from `library/system-status-banner.md`:
  ```markdown
  **Related:** [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md), [./api-patterns.md](./api-patterns.md), [../webstation/application-url-pattern.md](../webstation/application-url-pattern.md)
  ```
  A workflow file links into its linked targets the same way (`../domain-skills/webstation/...`, `../interaction-skills/...`).

---

## File structure

Final tree (32 committed files + 1 gitignored placeholder):

```
skills/strategy-test/
├── SKILL.md                                               # entry point — Topic Map
├── .env.example                                           # credential contract with concrete slot names
├── workflows/
│   └── custom-application-banner.md                       # 5-step BCIN-2681 recipe
├── domain-skills/
│   ├── library/
│   │   ├── README.md
│   │   ├── system-status-banner.md                        # seeded from BCIN-2681 (rendering parts)
│   │   ├── api-patterns.md                                # seeded from BCIN-2681 (REST API parts)
│   │   ├── report-editor.md                               # seeded from report-editor-selectors.md
│   │   └── preferences.md                                 # seeded from language-preference-requires-relogin.md
│   ├── webstation/
│   │   ├── README.md
│   │   ├── custom-application-banner.md                   # seeded from BCIN-2681 (editor-UI parts)
│   │   └── application-url-pattern.md                     # seeded from admin-modeling-application-url.md
│   └── bi-web/
│       └── README.md
├── interaction-skills/
│   ├── cdp-attach.md                                      # from-scratch stub
│   ├── login.md                                           # from-scratch stub
│   ├── waits.md                                           # from-scratch stub
│   ├── dialogs.md                                         # seeded from BCIN-2681 (User Comments modal)
│   ├── screenshots.md                                     # from-scratch stub
│   ├── tabs.md                                            # from-scratch stub
│   ├── iframes.md                                         # seeded from BCIN-2681 (iframe boundary)
│   ├── dropdowns.md                                       # seeded from BCIN-2681 (virtualized list)
│   ├── uploads.md                                         # seeded from prompt-file-import-datatransfer.md
│   ├── downloads.md                                       # from-scratch stub
│   └── session-handling.md                                # seeded from session-timeout-handling.md
├── drafts/
│   └── .gitkeep                                           # only committed file in drafts/
└── benchmarks/
    └── README.md                                          # TODO stub
```

---

## Task 1: Scaffolding — directories, .gitignore, .gitkeep

**Files:**
- Create: `skills/strategy-test/drafts/.gitkeep`
- Modify: `.gitignore` (append rules)

- [ ] **Step 1: Create the skill folder tree**

Run:

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/interesting-tharp-9a4d13
mkdir -p skills/strategy-test/{workflows,domain-skills/library,domain-skills/webstation,domain-skills/bi-web,interaction-skills,drafts,benchmarks}
```

Expected: no output, exit 0. Verify: `ls skills/strategy-test/` shows 6 directories.

- [ ] **Step 2: Create the drafts .gitkeep**

Write `skills/strategy-test/drafts/.gitkeep` with empty content (zero bytes). Just create the file:

```bash
: > skills/strategy-test/drafts/.gitkeep
```

Verify: `ls -la skills/strategy-test/drafts/` shows `.gitkeep` with 0 bytes.

- [ ] **Step 3: Append .gitignore rules for drafts/**

Modify `.gitignore` at the repo root. Append these two lines to the end of the file (after the existing `/HANDOFF.md` rule):

```
# strategy-test session scratch — never committed, except the .gitkeep placeholder
skills/strategy-test/drafts/*
!skills/strategy-test/drafts/.gitkeep
```

Verify:

```bash
tail -3 .gitignore
```

Expected output: the three lines above (comment + two rules).

- [ ] **Step 4: Verify the gitignore rule is effective**

Run:

```bash
touch skills/strategy-test/drafts/test-ignored.md
git status --porcelain skills/strategy-test/drafts/
```

Expected: `.gitkeep` is untracked (will show as `?? skills/strategy-test/drafts/.gitkeep`) but `test-ignored.md` is NOT in the output. Then clean up:

```bash
rm skills/strategy-test/drafts/test-ignored.md
```

- [ ] **Step 5: Commit**

```bash
git add .gitignore skills/strategy-test/drafts/.gitkeep
git commit -m "feat(strategy-test): scaffold skill tree and gitignore drafts/"
```

Verify: `git log -1 --stat` shows 2 files changed.

---

## Task 2: SKILL.md — front-matter, Topic Map, capture/consolidate sections

**Files:**
- Create: `skills/strategy-test/SKILL.md`

The spec (§4a, §5, §7) specifies exactly which sections SKILL.md must have, in this order: front-matter, Quick start, Credential contract, Topic Map, Capture & consolidate, Non-negotiables, Contribute back.

- [ ] **Step 1: Write SKILL.md**

Write `skills/strategy-test/SKILL.md` with the following content. This is the complete file — copy it verbatim.

````markdown
---
name: strategy-test
description: Knowledge skill for driving playwright-cli against MicroStrategy Library, Webstation, and BI Web surfaces. Snippet-first markdown only — no runtime code. Consumers (e.g. strategy-browser-test) invoke via Skill() and read topics lazily via the Topic Map below.
---

# strategy-test

Pure knowledge skill. Teaches agents how to drive `playwright-cli` against MicroStrategy's three browser surfaces: **Library**, **Webstation** (admin-modeling SPA), and **BI Web**. No CLI wrapper, no stage pipeline, no credentials persistence. Every topic file is copy-pasteable snippets plus Why/Gotcha notes.

## Quick start

```bash
# 1. Attach to the user's running Chrome (default)
playwright-cli attach --cdp=chrome

# 2. On attach failure, consult interaction-skills/cdp-attach.md, then escalate
# 3. Scan the Topic Map (below), read only what the scenario touches
# 4. Capture durable findings in drafts/inbox.md during the run (§ Capture)
# 5. Consolidate drafts/inbox.md into real files before exiting (§ Consolidate)
```

The runtime is `playwright-cli` + bash. Everything below tells the agent which markdown file to read for a given surface or UI mechanic. **Do not bundle the whole tree into context — read lazily.**

## Credential contract

Inherits the slot-based convention from `qa-browser-test`:

```
QA_<ROLE>_<SLOT>_URL     # e.g. QA_LIBRARY_DEFAULT_URL
QA_<ROLE>_<SLOT>_USER    # e.g. QA_LIBRARY_DEFAULT_USER
QA_<ROLE>_<SLOT>_PASS    # e.g. QA_LIBRARY_DEFAULT_PASS
```

`<ROLE>` ∈ `LIBRARY` | `WEBSTATION` | `BI`. `<SLOT>` is caller-defined (`DEFAULT`, `ADMIN`, `TESTUSER`, etc.). This skill never prompts for or persists credentials. Missing env vars → stop and escalate to the user.

## Topic map (read lazily — only what the scenario touches)

### By workflow (cross-surface — read the workflow FIRST, then its linked files)
- [workflows/custom-application-banner.md](workflows/custom-application-banner.md) — edit custom app in Webstation → open in Library → verify banner / locale / timezone / schedule

### By surface (read the README when the scenario touches this surface)
- [domain-skills/library/README.md](domain-skills/library/README.md)     — `/MicroStrategyLibrary/app/...`
- [domain-skills/webstation/README.md](domain-skills/webstation/README.md)  — `/MicroStrategyLibrary/apps/admin-modeling`
- [domain-skills/bi-web/README.md](domain-skills/bi-web/README.md)      — `/MicroStrategy`

### By UI mechanic (read when a step hits it)
- [interaction-skills/cdp-attach.md](interaction-skills/cdp-attach.md) — attach to Chrome, diagnose connection failures
- [interaction-skills/login.md](interaction-skills/login.md) — login flow, credential slot usage
- [interaction-skills/waits.md](interaction-skills/waits.md) — waits that `wait_for_load` misses
- [interaction-skills/dialogs.md](interaction-skills/dialogs.md) — modal dialogs (including parent-document modals from iframe SPAs)
- [interaction-skills/screenshots.md](interaction-skills/screenshots.md) — snapshot vs screenshot, when to use which
- [interaction-skills/tabs.md](interaction-skills/tabs.md) — new tab for constructed URLs, preserving session
- [interaction-skills/iframes.md](interaction-skills/iframes.md) — admin-modeling iframe boundary, locale isolation
- [interaction-skills/dropdowns.md](interaction-skills/dropdowns.md) — virtualized dropdowns, text-append combobox
- [interaction-skills/uploads.md](interaction-skills/uploads.md) — hidden file input + DataTransfer injection
- [interaction-skills/downloads.md](interaction-skills/downloads.md) — download handling
- [interaction-skills/session-handling.md](interaction-skills/session-handling.md) — 30-min timeout, JSESSIONID, re-auth

## Capture & consolidate (self-owned evolution)

strategy-test owns its own evolution loop. Nothing flows through a consumer's `lessons_learned.md`.

### Entry check (every session)

Before starting any work, check `drafts/inbox.md`. If it exists and has entries, run the **Consolidate** step below first. Leftover entries are prior-session debris — do not stack new captures on top.

```bash
test -s skills/strategy-test/drafts/inbox.md && echo "Consolidate leftovers before starting new captures"
```

### Capture (during the session — default stance: liberal)

When you encounter a potentially durable finding (a quirky selector, a site-specific wait, a framework trap), append a structured entry to `skills/strategy-test/drafts/inbox.md`. Create the file on first capture.

Template (copy-paste, fill in the fields):

```markdown
---
captured_at: <ISO 8601 timestamp, e.g. 2026-04-22T16:55:00Z>
type: selector | quirk | workflow | url | api | stale
surface: library | webstation | bi-web | cross-surface
proposed_destination: <relative path, e.g. domain-skills/webstation/custom-application-banner.md>
evidence: <ticket id / run id / 1-line context>
---

**Finding:** <1–3 sentences describing what was observed>
**Snippet:**
```bash
<copy-pasteable command or js block>
```
**Why:** <1–2 lines on why this isn't obvious from existing files>

```

**When in doubt, capture.** Capture is cheap; a lost finding costs the next agent hours. The bar is applied at consolidation, not here.

### Consolidate (before exiting — mandatory)

1. Read `drafts/inbox.md`.
2. For each entry, apply the promotion bar:
   - **Durable** — applies beyond this ticket / scenario / lab env.
   - **Non-obvious** — not derivable from existing files.
   - **Actionable** — includes a concrete snippet, not just prose.
   - **Scoped** — maps to one file per the routing rules (§6 of the spec); cross-surface goes to `workflows/`.
3. For qualifying entries:
   - Edit the real target file per the conventions below (snippet-first, `Related:` line, Why/Gotcha).
   - Update `Related:` cross-links on every sibling file now connected.
   - Update the Topic Map in this file (`SKILL.md`) if a new workflow or top-level topic is added.
   - If the edited file now exceeds ~200 lines, apply the Topic Growth Rule (promote to a sub-folder in the same diff — see §5 of the spec).
4. Remove consolidated entries from `drafts/inbox.md`. Leftover below-bar entries stay for next-session triage OR are deleted after explicit review.
5. Stage the edits for a PR. The PR contains **only real file edits** — never `drafts/inbox.md` (it's gitignored).

## Non-negotiables

- **Never commit `drafts/inbox.md`** — the root `.gitignore` enforces this. Review the rule at PR time.
- **No mid-run writes to real files.** Editing `domain-skills/`, `interaction-skills/`, `workflows/`, or `SKILL.md` during a scenario is forbidden — only during the explicit consolidation step.
- **No raw pixel coordinates** in any file. Describe how to locate the target (selector, `aria-label`, visible text).
- **No run narration** or step-by-step of a specific task you just did. Capture the durable shape, not the diary.
- **No secrets, cookies, or session tokens** anywhere under `skills/strategy-test/`. This tree is shared.
- **Every topic file opens with `purpose` + `Related:`** on lines 1–2 of the body. Body is snippet-first. ≤ ~200 lines. Over-cap → promote to sub-folder (spec §5 Topic Growth Rule).
- **Workflow files never duplicate selector or API content.** Every detail is a link.

## Contribute back

If the scenario taught you something durable about a site, capture it in `drafts/inbox.md` as you go, then consolidate before exit. The skill gets better only because agents file what they learn. Default to capturing during a session, and always consolidate before you exit.
````

- [ ] **Step 2: Verify shape**

```bash
head -5 skills/strategy-test/SKILL.md
wc -l skills/strategy-test/SKILL.md
rg -n "^## " skills/strategy-test/SKILL.md
```

Expected:
- `head -5` shows the YAML front-matter (`---`, `name:`, `description:`, `---`, blank).
- `wc -l` reports somewhere in the 100–170 line range (≤ ~150 goal; some slack is fine for the capture template inside a fence).
- `rg -n "^## "` shows these sections in order: `Quick start`, `Credential contract`, `Topic map`, `Capture & consolidate`, `Non-negotiables`, `Contribute back`.

- [ ] **Step 3: Create `.env.example`**

Write `skills/strategy-test/.env.example` to make the credential contract concrete for consumers:

```bash
# strategy-test credential contract — copy to .env and fill in your values
# ROLE ∈ LIBRARY | WEBSTATION | BI
# SLOT is caller-defined; DEFAULT and ADMIN are the conventional starting points

# Library surface
QA_LIBRARY_DEFAULT_URL=https://<host>/MicroStrategyLibrary
QA_LIBRARY_DEFAULT_USER=mstr1
QA_LIBRARY_DEFAULT_PASS=

QA_LIBRARY_ADMIN_URL=https://<host>/MicroStrategyLibrary
QA_LIBRARY_ADMIN_USER=Administrator
QA_LIBRARY_ADMIN_PASS=

# Webstation surface (admin-modeling SPA)
QA_WEBSTATION_DEFAULT_URL=https://<host>/MicroStrategyLibrary/apps/admin-modeling
QA_WEBSTATION_DEFAULT_USER=Administrator
QA_WEBSTATION_DEFAULT_PASS=

# BI Web surface
QA_BI_DEFAULT_URL=https://<host>/MicroStrategy
QA_BI_DEFAULT_USER=mstr1
QA_BI_DEFAULT_PASS=
```

Verify:

```bash
head -5 skills/strategy-test/.env.example
```

Expected: comment lines starting with `#`.

- [ ] **Step 4: Commit**

```bash
git add skills/strategy-test/SKILL.md skills/strategy-test/.env.example
git commit -m "feat(strategy-test): add SKILL.md with Topic Map, capture/consolidate loop, and .env.example"
```

---

## Task 3: Three surface READMEs — library, webstation, bi-web

**Files:**
- Create: `skills/strategy-test/domain-skills/library/README.md`
- Create: `skills/strategy-test/domain-skills/webstation/README.md`
- Create: `skills/strategy-test/domain-skills/bi-web/README.md`

Each README is short (≤ ~60 lines), opens with `purpose` + `Related:`, and covers URL shape + entry page + credential slot + a cross-link list to the surface's topic files.

- [ ] **Step 1: Write library/README.md**

Write `skills/strategy-test/domain-skills/library/README.md`:

````markdown
**Purpose:** Map of the MicroStrategy Library surface (`/MicroStrategyLibrary/app/...`) — URL shapes, entry page, credential slot, and links to the Library-specific topic files.
**Related:** [./system-status-banner.md](./system-status-banner.md), [./api-patterns.md](./api-patterns.md), [./report-editor.md](./report-editor.md), [./preferences.md](./preferences.md), [../webstation/README.md](../webstation/README.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)

## URL shapes

```
# Library home (renders the built-in "Strategy" app — NOT the custom app)
https://<host>/MicroStrategyLibrary/app

# Rendered custom application (banners/locale/theme live here)
https://<host>/MicroStrategyLibrary/app/config/<application-id>

# Login page (server redirects here when the session is missing)
https://<host>/MicroStrategyLibrary/auth/ui/loginPage?applicationId=<id>
```

**Gotcha:** The default home does NOT render your custom app's System Status banner. Application-scoped UI lives only on `/app/config/<id>`. See [../webstation/application-url-pattern.md](../webstation/application-url-pattern.md) for the construction pattern.

## Credential slot

```
QA_LIBRARY_<SLOT>_URL    # usually matches the host root + /MicroStrategyLibrary
QA_LIBRARY_<SLOT>_USER
QA_LIBRARY_<SLOT>_PASS
```

`<SLOT>` is caller-defined (`DEFAULT`, `ADMIN`, etc.). See [../../interaction-skills/login.md](../../interaction-skills/login.md) for the login flow.

## Topic files

- [system-status-banner.md](./system-status-banner.md) — application-scoped banner rendering surface, DOM selector, iframe-isolation quirks. Source: BCIN-2681.
- [api-patterns.md](./api-patterns.md) — `/api/auth/login` + `X-MSTR-AuthToken`, GET-modify-PUT roundtrip, TZ validation, `objectVersion` staleness. Source: BCIN-2681.
- [report-editor.md](./report-editor.md) — stable selectors for Report Editor (grid / design view, save dialog, filter panel). Source: report-editor-selectors.
- [preferences.md](./preferences.md) — Language preference requires re-login; inspect API for save confirmation.
````

- [ ] **Step 2: Write webstation/README.md**

Write `skills/strategy-test/domain-skills/webstation/README.md`:

````markdown
**Purpose:** Map of the Webstation surface (admin-modeling SPA at `/MicroStrategyLibrary/apps/admin-modeling`) — iframe structure, entry page, credential slot, and cross-links to editor-UI topics.
**Related:** [./custom-application-banner.md](./custom-application-banner.md), [./application-url-pattern.md](./application-url-pattern.md), [../library/README.md](../library/README.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## URL shape

```
# Admin-modeling SPA root (Applications list)
https://<host>/MicroStrategyLibrary/apps/admin-modeling

# Editor for a specific application (hash route inside the SPA)
https://<host>/MicroStrategyLibrary/apps/admin-modeling#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...
```

**Gotcha:** Direct navigation to `#/application/<id>/edit` does NOT render the editor — the hash route must match the full `windowId=...&editorCtx=...` shape. Prefer entering via **right-click an app row → Edit** from the Applications list, or **New Application**.

## Iframe boundary

The admin-modeling SPA runs inside its own iframe. Locale formatting, time-picker state, and modal parents all respect this boundary:

- The **User Comments save modal** is rendered in the PARENT document, not inside the iframe. Query it via `document.querySelectorAll` — see [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md).
- Locale display inside the editor does NOT inherit from the Library shell — see [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md).

## Credential slot

```
QA_WEBSTATION_<SLOT>_URL    # usually /MicroStrategyLibrary/apps/admin-modeling
QA_WEBSTATION_<SLOT>_USER
QA_WEBSTATION_<SLOT>_PASS
```

In most labs, Library and Webstation share the same admin user — caller can reuse the same slot or define both explicitly. See [../../interaction-skills/login.md](../../interaction-skills/login.md).

## Topic files

- [custom-application-banner.md](./custom-application-banner.md) — editor UI for the System Status banner: STATUS MESSAGE section on General tab, TZ dropdown, schedule time inputs, required-field UI gaps. Source: BCIN-2681.
- [application-url-pattern.md](./application-url-pattern.md) — constructing `/app/config/<id>` after Save; where to find the application ID; why editor URLs don't render the published app. Source: admin-modeling-application-url.
````

- [ ] **Step 3: Write bi-web/README.md**

Write `skills/strategy-test/domain-skills/bi-web/README.md`:

````markdown
**Purpose:** Map of the BI Web surface (`/MicroStrategy`) — URL shape, entry page, credential slot. No topic files yet.
**Related:** [../library/README.md](../library/README.md), [../webstation/README.md](../webstation/README.md), [../../interaction-skills/login.md](../../interaction-skills/login.md)

## URL shape

```
https://<host>/MicroStrategy
```

BI Web is the legacy task-oriented UI (reports, documents, folders). Shares the same MicroStrategy Intelligence Server session as Library, so credentials and `JSESSIONID` carry over.

## Credential slot

```
QA_BI_<SLOT>_URL
QA_BI_<SLOT>_USER
QA_BI_<SLOT>_PASS
```

## Topic files

None yet. When automation against BI Web starts producing durable findings, capture them in `drafts/inbox.md` during the run and consolidate into per-feature topic files under this folder (named by FEATURE, not by surface).

## TODO

- [ ] Login flow specific to BI Web (if it differs from Library).
- [ ] Folder navigation selectors.
- [ ] Report prompt interaction.
- [ ] Export / share surfaces.
````

- [ ] **Step 4: Verify all three READMEs open correctly**

```bash
for f in skills/strategy-test/domain-skills/library/README.md skills/strategy-test/domain-skills/webstation/README.md skills/strategy-test/domain-skills/bi-web/README.md; do
  echo "=== $f ==="
  head -2 "$f"
  echo "---"
done
wc -l skills/strategy-test/domain-skills/*/README.md
```

Expected: every file's line 1 starts with `**Purpose:**` and line 2 starts with `**Related:**`. Line counts all well under 200.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-test/domain-skills/*/README.md
git commit -m "feat(strategy-test): add three surface READMEs (library, webstation, bi-web)"
```

---

## Task 4: webstation/custom-application-banner.md — editor-UI seed from BCIN-2681

**Files:**
- Create: `skills/strategy-test/domain-skills/webstation/custom-application-banner.md`

Source: `knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md`, the **"Admin-Modeling Editor UI"** subsection (lines 37–48) — copy the bulleted findings, reshape them into snippet-first mini-sections. The rendering parts (lines 17–22) and API parts (lines 24–29) go to other files; keep this file focused on the editor.

- [ ] **Step 1: Write webstation/custom-application-banner.md**

Write `skills/strategy-test/domain-skills/webstation/custom-application-banner.md`:

````markdown
**Purpose:** Admin-modeling editor UI for the System Status banner (Webstation surface) — STATUS MESSAGE section, TZ dropdown, schedule time inputs, required-field UI gaps. Sibling of `system-status-banner.md` (which covers rendering) and the `/api-patterns.md` fallback.
**Related:** [./application-url-pattern.md](./application-url-pattern.md), [../library/system-status-banner.md](../library/system-status-banner.md), [../library/api-patterns.md](../library/api-patterns.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## Where the editor lives

**STATUS MESSAGE section** lives on the **General** tab of the application editor — NOT on Home Screen or More Settings. It contains: message text, `Show message on schedule` toggle, timezone combobox, start/end date+time, range (home/all screens), position, `Allow users to close this message`.

**Editor navigation.** The admin-modeling SPA is iframe-isolated. Editor URL hash pattern:

```
https://<host>/MicroStrategyLibrary/apps/admin-modeling#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...
```

**Gotcha:** direct navigation to `#/application/<id>/edit` does NOT render the editor. Right-click an app row in the Applications list → `Edit` from context menu, or click `New Application`.

## Timezone dropdown — virtualized + text-append

The TZ dropdown entries render as `(ABBR) Friendly Name, UTC ±N`. IANA IDs are NOT in the visible label — typing `Asia/Shanghai` or `Europe/London` yields No results. Storage remains IANA per API (see [../library/api-patterns.md](../library/api-patterns.md)). sc-20 documents the deviation from the expected `IANA (ABBR ±HH:MM)` format.

```javascript
// Selector for the dropdown list wrapper
document.querySelector('.mstr-rc-3-dropdown__list-wrapper');
// Visible option nodes at any moment (virtualized — ~11–12 only)
document.querySelectorAll('.mstr-rc-3-dropdown__list-wrapper [role="option"]');
```

**Gotcha — virtualized list.** Only ~11–12 `[role=option]` nodes exist in DOM at a time. Scroll the list wrapper to count / observe full contents; never assert on list length without scrolling. See [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md).

**Gotcha — combobox APPENDS text.** The TZ combobox appends to the existing selection when typed into directly. To re-search cleanly, clear via the native setter + dispatch an `input` event first:

```javascript
const input = document.querySelector('input[role="combobox"]'); // locate via aria role
const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
setter.call(input, '');
input.dispatchEvent(new Event('input', { bubbles: true }));
// now type the query
```

**Why:** React controlled inputs ignore direct `.value =` writes without a dispatched `input` event.

**TZ swap preserves local times.** Switching the TZ dropdown preserves displayed local start/end date-times; the stored UTC instant recomputes implicitly (verified EST -5 → CTT +8, local values stayed `06/15/2026 12:00 AM` / `06/16/2026 12:00 AM`).

## Schedule time inputs — readonly until committed

Time inputs carry the class `home-screen-general-system-status-time-input`. They are **readonly** and activate only after a date is set + `Tab` commits. Time can only be picked via the dropdown popup's hour/minute options + OK button. `JS .value=` does not take effect. The `Now` button is broken. After date + Tab, time auto-defaults to `12:00 AM`.

```javascript
// DOM query (for assertions — NOT for setting value)
document.querySelectorAll('input.home-screen-general-system-status-time-input');
```

**Gotcha — minute column off-viewport.** Minute-column options in the time picker often render outside the viewport. Use `element.click()` via JS eval instead of native click:

```bash
# Via playwright-cli (example — adapt the exact ref after snapshot)
playwright-cli eval "el => el.click()" e<minute-option-ref>
```

## Live validation — invalid time window

An invalid time window (start ≥ end) adds class `home-screen-general-system-status-time-input--error` (red border) to BOTH time inputs live (no Save click required); Save button disables. NO inline text error message is shown.

```javascript
// Check for the live-validation error state
document.querySelectorAll('.home-screen-general-system-status-time-input--error').length > 0;
```

## Save modal — User Comments (renders in PARENT document)

Clicking Save in the application editor opens a `User Comments` modal rendered in the **PARENT document** (outside the admin-modeling iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`. The comment field is optional; empty + OK commits.

```javascript
// From the parent frame (NOT from inside the iframe)
document.querySelectorAll('[role="dialog"] button'); // find OK by visible text
```

See [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md) for the parent-document-modal pattern in full.

## Required-field UI gap — API fallback

The admin-modeling form blocks clearing certain required fields (banner text, schedule window) through the UI alone. To regression-test the empty-value path, fall back to the API GET-modify-PUT pattern with an empty string in the relevant slot — see [../library/api-patterns.md](../library/api-patterns.md).

## Evidence

BCIN-2681 (sc-01, sc-07, sc-14, sc-20, sc-21, sc-22, sc-25).
````

- [ ] **Step 2: Verify**

```bash
head -2 skills/strategy-test/domain-skills/webstation/custom-application-banner.md
wc -l skills/strategy-test/domain-skills/webstation/custom-application-banner.md
rg -n "^## " skills/strategy-test/domain-skills/webstation/custom-application-banner.md
```

Expected: purpose + Related on lines 1–2; file under 200 lines; section headings reflect the mini-sections above.

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/domain-skills/webstation/custom-application-banner.md
git commit -m "feat(strategy-test): seed webstation/custom-application-banner.md (BCIN-2681 editor UI)"
```

---

## Task 5: webstation/application-url-pattern.md — URL construction seed

**Files:**
- Create: `skills/strategy-test/domain-skills/webstation/application-url-pattern.md`

Source: `knowledge/operational/admin-modeling-application-url.md`. The article is already well-structured; keep most content, drop the front-matter, rephrase into snippet-first mini-sections where prose dominates.

- [ ] **Step 1: Write webstation/application-url-pattern.md**

Write `skills/strategy-test/domain-skills/webstation/application-url-pattern.md`:

````markdown
**Purpose:** After creating or editing an application in admin-modeling, the URL bar shows the EDITOR route — not the rendered app. This file gives the two ways to reach the rendered app and the trap that makes tests mis-verify.
**Related:** [./custom-application-banner.md](./custom-application-banner.md), [../library/system-status-banner.md](../library/system-status-banner.md), [../../interaction-skills/tabs.md](../../interaction-skills/tabs.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## The trap

The URL bar after Save shows the **editor**, not the running app:

```
https://<host>/MicroStrategyLibrary/apps/admin-modeling#/application/<id>/edit
```

Navigating back to that URL reopens the editor — not the published app. Tests that assume "after Save, the same URL shows the running app" will mis-verify every banner, layout, or behavior change.

**Second trap:** the default Library home (`/MicroStrategyLibrary/app` with no application ID) renders the built-in "Strategy" app, not the custom application you just edited. Application-scoped settings (banners, locales) live on the CUSTOM app only.

## (a) Construct the URL directly (preferred)

Pattern:

```
<library-url>/app/config/<application-id>
```

Example:

```
https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/config/575DA7C1A1864C3F92A27F72B5D6142F
```

Deterministic, clipboard-free, and reproducible across sessions. The server redirects to `/auth/ui/loginPage?applicationId=<id>` if no session; returns to the app after login.

## (b) Hover-copy from the Applications list (fallback)

```
1. After Save, return to the Applications list in admin-modeling.
2. Hover the row of the application you just edited.
3. A copy-link affordance (icon or context menu) appears — copy that link.
4. Open a NEW tab (do NOT navigate the current tab — the admin-modeling SPA may swallow the navigation).
5. Paste the copied URL.
```

**Gotcha — copy affordance is automation-hostile.** Uses `document.execCommand('copy')` and the Clipboard API `readText()` is typically denied in automation contexts. If you need to intercept the copied URL programmatically, hook the `copy` event or read the link from the button's DOM attribute rather than `navigator.clipboard.readText()`.

## Where to get the application ID

- **From the admin-modeling editor URL** after Save — embedded in the hash (e.g. `#/application/<id>/edit`).
- **From `GET /api/v2/applications`** — returns each application's ID plus its systemStatus / locale / theme — see [../library/api-patterns.md](../library/api-patterns.md).
- **From the Applications list DOM** — the copy-link button usually exposes the ID as a `data-*` attribute or in its href.

## Rules for browser automation

- **Do not** capture the URL from `window.location` after Save and expect it to be the test surface — it points at the editor.
- **Do not** click an inline "Open" or "Preview" button without checking the resulting URL — many of these stay inside the admin SPA.
- **Do not** assume the default Library home shows the custom app's banner — it does not.
- **Use a fresh tab** so the user-session cookie is exercised cleanly and dismissal/locale state from the admin tab does not contaminate observation. See [../../interaction-skills/tabs.md](../../interaction-skills/tabs.md).
- **Record both the application ID AND the constructed URL** in test output so subsequent steps and resume runs can navigate directly without re-traversing admin-modeling.

## End-to-end pattern

```
1. Admin: create/edit application → Save → capture application ID
2. Construct URL: <library-url>/app/config/<id>
3. Open URL in new tab → log in if redirected to /auth/ui/loginPage
4. Observe rendered application (banner, locale, theme, etc.)
5. Persist <id> and URL to scenario notes for later steps / resume runs
```

Fallback to hover-copy only when the application ID is not obtainable from the admin flow or API.

## Evidence

BCIN-2681 sc-01 — editor URL after Save did NOT show the System Status banner; constructed URL `/app/config/575DA7C1A1864C3F92A27F72B5D6142F` resolved through `/auth/ui/loginPage?applicationId=...` → `/app/config/<id>?continue` and rendered the banner `Maintenance: 14:00–16:00 UTC` inside `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`.
````

- [ ] **Step 2: Verify**

```bash
head -2 skills/strategy-test/domain-skills/webstation/application-url-pattern.md
wc -l skills/strategy-test/domain-skills/webstation/application-url-pattern.md
```

Expected: purpose + Related on lines 1–2; file under 200 lines.

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/domain-skills/webstation/application-url-pattern.md
git commit -m "feat(strategy-test): seed webstation/application-url-pattern.md"
```

---

## Task 6: library/system-status-banner.md — rendering seed from BCIN-2681

**Files:**
- Create: `skills/strategy-test/domain-skills/library/system-status-banner.md`

Source: `knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md`, the **"Rendering Surface and DOM"** (lines 17–22) + **"Timezone and Schedule Storage"** (lines 31–35) + **"Locale and Framework Boundaries"** subsection (lines 50–53). This file focuses on what renders on `/app/config/<id>` and why; editor UI is in webstation/, API is in `api-patterns.md`.

- [ ] **Step 1: Write library/system-status-banner.md**

Write `skills/strategy-test/domain-skills/library/system-status-banner.md`:

````markdown
**Purpose:** System Status banner rendering on the Library surface (`/app/config/<id>`) — DOM selector, application-scoped rendering rules, schedule-window semantics, locale/timezone display.
**Related:** [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md), [./api-patterns.md](./api-patterns.md), [../webstation/application-url-pattern.md](../webstation/application-url-pattern.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## Rendering surface (application-scoped)

The banner only renders on:

```
https://<host>/MicroStrategyLibrary/app/config/<application-id>
```

**Gotcha:** NEVER renders on the admin-modeling editor URL, and NEVER on the default Library home (`/MicroStrategyLibrary/app`, which serves the built-in "Strategy" app). Verify on the **constructed URL**, not on `window.location` after Save. See [../webstation/application-url-pattern.md](../webstation/application-url-pattern.md) for how to construct it.

## DOM selector

Verified stable in this lab:

```javascript
// Presence check
document.querySelector('div.mstrd-SystemStatusBar');

// Message text
document.querySelector('div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content').textContent;
```

Use `div.mstrd-SystemStatusBar` as the most reliable "is the banner present?" hook.

## Schedule-window behavior (render-time, not live-tick)

**No client-clock-skew recalculation happens without a page reload** (sc-25 FAIL). Banner appearance/disappearance at the configured start/end times requires the user to reload or re-navigate; the page does not poll its own clock to re-evaluate the window.

**Why it matters for tests:** if your scenario crosses a scheduled start/end boundary, you MUST reload the tab. Waiting with a simple `setTimeout` and re-asserting without reload will fail.

## Schedule-trio semantics

The `systemStatus` object has **NO `scheduleEnabled` boolean**. Schedule is implicit via presence/absence of the trio `scheduleStartUtc` / `scheduleEndUtc` / `scheduleTimezone`.

| State | Result |
|---|---|
| All three null + `enabled: true` | Server DROPS the keys → banner renders unconditionally on `/app/config/<id>` |
| Expired window + `enabled: true` | Banner HIDDEN (confirms gating distinction — presence of the trio gates the banner) |
| Active window + `enabled: true` | Banner rendered during the window |

See the GET-modify-PUT pattern in [./api-patterns.md](./api-patterns.md) for constructing these states.

## Timezone — IANA, not offset

The stored `systemStatus.scheduleTimezone` is an IANA zone name (e.g. `Europe/London`), NOT an abbreviation (`BST`) or offset (`+01:00`). Tests that assert on the stored value should match `"Europe/London"`.

**Display vs storage.** The banner respects the viewer's locale for display, but the stored field is the zone name.

## Locale boundary — iframe isolation

Locale formatting inside the admin-modeling editor runs in its OWN iframe and does NOT inherit from the Library shell (sc-21 FAIL). Date/time display **inside the picker** can disagree with the same value rendered **on the banner**. This is by design of the iframe boundary, not a bug in either surface. See [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md).

## Timezone picker list — match by name, not by index

Timezone picker list count and ordering deviated from the canonical IANA list during the run (sc-22 FAIL). Do not hard-code list-position assertions; match by zone name string.

## Pre-m2021 client coverage

Pre-m2021 client coverage is not exercisable in this lab (sc-31 BLOCKED) — no pre-m2021 client available. Mark this as environment-bounded, not a product gap.

## Evidence

BCIN-2681 sc-01 (PASS), sc-21 (FAIL locale), sc-22 (FAIL ordering), sc-25 (FAIL no live-tick), sc-30 (PASS null-trio drops keys), sc-31 (BLOCKED).
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/domain-skills/library/system-status-banner.md
wc -l skills/strategy-test/domain-skills/library/system-status-banner.md
git add skills/strategy-test/domain-skills/library/system-status-banner.md
git commit -m "feat(strategy-test): seed library/system-status-banner.md (BCIN-2681 rendering)"
```

Expected: purpose + Related on lines 1–2; under 200 lines.

---

## Task 7: library/api-patterns.md — REST API seed from BCIN-2681

**Files:**
- Create: `skills/strategy-test/domain-skills/library/api-patterns.md`

Source: `knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md`, the **"Authentication and API Patterns"** subsection (lines 24–29). This file covers the REST API — auth, GET-modify-PUT, TZ validation, `objectVersion` staleness.

- [ ] **Step 1: Write library/api-patterns.md**

Write `skills/strategy-test/domain-skills/library/api-patterns.md`:

````markdown
**Purpose:** MicroStrategy Library REST API patterns — auth + X-MSTR-AuthToken, GET-modify-PUT roundtrip, timezone validation, objectVersion staleness. Use this file as the API fallback when the admin-modeling UI blocks required-field clearing.
**Related:** [./system-status-banner.md](./system-status-banner.md), [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## Auth — POST /api/auth/login

Direct API writes require a token + session cookies. The cookie is set by the server on the login response and tied to the token.

```http
POST /api/auth/login HTTP/1.1
Host: <library-host>
Content-Type: application/json

{ "username": "<u>", "password": "<p>", "loginMode": 1 }
```

Response: HTTP 204 + `X-MSTR-AuthToken` response header. Combine that token with the session cookies for subsequent calls.

```bash
# Example via curl (for ad-hoc probes — production callers should reuse the browser session)
curl -s -i -c cookies.txt -H "Content-Type: application/json" \
  -d '{"username":"mstr1","password":"123456","loginMode":1}' \
  https://<host>/MicroStrategyLibrary/api/auth/login
# Read X-MSTR-AuthToken from the response headers; use with subsequent -b cookies.txt calls.
```

**Why it matters:** This single discovery unblocked nine BCIN-2681 scenarios (sc-17 through sc-31 cleanup) where the UI could not clear required fields — see [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md).

## GET-modify-PUT roundtrip (application config)

```
GET /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL
# mutate the returned JSON in place, preserving fields you don't intend to change
PUT /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL
```

**Always include both `outputFlag` query params on PUT.** Omitting either silently drops locale or ACL state.

## Stale `objectVersion` → HTTP 500

Repeating `PUT /api/v2/applications/<id>` without a fresh `GET` between calls returns HTTP 500 because `objectVersion` is stale.

**Pattern:** always re-GET before the next PUT.

```
GET  -> use returned objectVersion
PUT  (succeeds)
GET  -> returns a new objectVersion
PUT  (succeeds, uses the NEW version)
```

## Server-side TZ validation — ERR006

`PUT /api/v2/applications/<id>` with a non-IANA `systemStatus.scheduleTimezone` returns:

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json

{ "code": "ERR006", "message": "Invalid IANA timezone: <value>", "ticketId": "<uuid>" }
```

Verified against XSS, path traversal, SQL injection, and arbitrary non-zone strings. The malicious value is reflected but NOT interpreted; rejection is atomic (no partial write); `ticketId` correlates to server logs.

## `systemStatus` object — schedule-trio shape

No `scheduleEnabled` boolean. Schedule is implicit via the trio:

```jsonc
"systemStatus": {
  "enabled": true,
  "message": "Maintenance: 14:00–16:00 UTC",
  "scheduleStartUtc": "2026-04-18T14:00:00Z",   // optional
  "scheduleEndUtc":   "2026-04-18T16:00:00Z",   // optional
  "scheduleTimezone": "Europe/London"           // optional (IANA zone name)
}
```

| Trio state | Server result | Banner |
|---|---|---|
| All three null + `enabled: true` | Keys DROPPED | Renders unconditionally |
| Expired window + `enabled: true` | Keys kept | Hidden |
| Active window + `enabled: true` | Keys kept | Rendered during window |

See [./system-status-banner.md](./system-status-banner.md) for how the banner resolves these on the render side.

## Required-field UI gap → API fallback

When the admin-modeling UI blocks clearing a required field (banner text, schedule window), use GET-modify-PUT with the empty string in the relevant slot. This is the fallback the editor cannot provide — see [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md) § Required-field UI gap.

## Session expiry

Session cookies behave per [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md). 30-min inactivity → 401 on API calls → re-login.

## Evidence

BCIN-2681 sc-17 (auth discovery), sc-17 cleanup (ERR006 against malicious TZ values), sc-30 (null-trio key drop), all API-fallback scenarios (sc-05, sc-06, sc-12, sc-15).
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/domain-skills/library/api-patterns.md
wc -l skills/strategy-test/domain-skills/library/api-patterns.md
git add skills/strategy-test/domain-skills/library/api-patterns.md
git commit -m "feat(strategy-test): seed library/api-patterns.md (BCIN-2681 REST API)"
```

Expected: purpose + Related on lines 1–2; under 200 lines.

---

## Task 8: library/report-editor.md — selector seed

**Files:**
- Create: `skills/strategy-test/domain-skills/library/report-editor.md`

Source: `knowledge/operational/report-editor-selectors.md`. Small source (44 lines); keep content as-is but reshape to snippet-first, drop front-matter, add `Related:`.

- [ ] **Step 1: Write library/report-editor.md**

Write `skills/strategy-test/domain-skills/library/report-editor.md`:

````markdown
**Purpose:** Verified CSS selectors for the MicroStrategy Library Report Editor — grid/design view, save dialog, filter panel, attribute elements. Stable across the tested environment version.
**Related:** [../../interaction-skills/uploads.md](../../interaction-skills/uploads.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [./system-status-banner.md](./system-status-banner.md)

## Core selectors

```javascript
// Editor container
document.querySelector('div.mstr-report-editor');

// View toggles
document.querySelector('button[data-testid="grid-view-toggle"]');
document.querySelector('button[data-testid="design-view-toggle"]');

// Save
document.querySelector('button.mstr-save-btn');       // primary
document.querySelector('[data-action="save"]');       // attribute variant

// Save As dialog
document.querySelector('div.mstr-save-as-dialog');
document.querySelector('input[name="reportName"]');   // name input inside Save As

// Report body
document.querySelector('div.mstr-report-filter-panel');
document.querySelectorAll('ul.mstr-attribute-elements > li');
document.querySelectorAll('td.mstr-metric-cell');
document.querySelectorAll('th.mstr-column-header');
document.querySelector('div.mstr-context-menu');      // appears on right-click
```

## Stability notes

- `data-testid` attributes are the **most stable** — explicitly added for testing. Prefer over class-based selectors where both exist.
- Class-based selectors (`mstr-*`) are **moderately stable** but can change across MicroStrategy releases.
- **Avoid XPath by text content** — fragile across i18n changes.
- **Virtualized grid.** Only visible rows have DOM elements. Scroll the grid container to materialize rows you need to assert on; never count `ul.mstr-attribute-elements > li` without scrolling through the full list.

## Growth TODO

When this file outgrows ~200 lines, promote to `library/report-editor/` per the Topic Growth Rule (spec §5) — split by sub-panel: `grid-view.md`, `design-view.md`, `save-dialog.md`, `filter-panel.md`, `context-menu.md`, etc. NOT by concern (no `selectors.md` + `flows.md`).

## Evidence

BCIN-2681 — selectors extracted from browser test execution.
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/domain-skills/library/report-editor.md
wc -l skills/strategy-test/domain-skills/library/report-editor.md
git add skills/strategy-test/domain-skills/library/report-editor.md
git commit -m "feat(strategy-test): seed library/report-editor.md"
```

---

## Task 9: library/preferences.md — language re-login seed

**Files:**
- Create: `skills/strategy-test/domain-skills/library/preferences.md`

Source: `knowledge/operational/language-preference-requires-relogin.md`. Small source (40 lines); keep all content, drop front-matter, add `Related:`.

- [ ] **Step 1: Write library/preferences.md**

Write `skills/strategy-test/domain-skills/library/preferences.md`:

````markdown
**Purpose:** User preferences on the Library surface — specifically the language preference quirk that does NOT apply to the active session without re-login.
**Related:** [../../interaction-skills/login.md](../../interaction-skills/login.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)

## Language preference — requires re-login

Changing the user's language preference in MicroStrategy Library does **NOT** apply to the active session. The server persists the new preference immediately on save, but the UI continues rendering in the previously-loaded language bundle until the user signs out and signs back in.

## Where to toggle

MicroStrategy Library → user menu → **Preferences** → **Language** → select language → **Save**.

## Expected behavior (after Save)

- API reflects the new preference on subsequent auth calls.
- The current browser session keeps the old language bundle. Menus, buttons, labels, and error messages continue to render in the previous language.

## Required action for the preference to take effect

```
1. Save the language change.
2. Sign out of MicroStrategy Library.
3. Sign back in with the same user.
4. Verify the UI is now in the new language.
```

See [../../interaction-skills/login.md](../../interaction-skills/login.md) for the login flow.

## Testing guidance

- **Do not** assert new-language UI text immediately after saving — the save succeeds but the labels stay in the old language.
- **Explicitly script** sign-out + sign-in after the preference change; then resume verification.
- When the scenario only needs to confirm the preference was saved, **inspect the user-profile API response** instead of the UI.

## Evidence

Observed during qa-browser-test runs against Admin Modeling application scenarios. Confirmed across Library 2021+ builds.
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/domain-skills/library/preferences.md
wc -l skills/strategy-test/domain-skills/library/preferences.md
git add skills/strategy-test/domain-skills/library/preferences.md
git commit -m "feat(strategy-test): seed library/preferences.md (language requires re-login)"
```

---

## Task 10: interaction-skills/iframes.md — iframe boundary seed from BCIN-2681

**Files:**
- Create: `skills/strategy-test/interaction-skills/iframes.md`

Source: `knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md`, the **"Locale and Framework Boundaries"** subsection (lines 50–53) + the editor-navigation note about iframe isolation (line 39) and the save-modal-parent-doc note (line 48). This file documents the iframe boundary as a GENERAL UI mechanic — why locale doesn't inherit, why modals render in the parent.

- [ ] **Step 1: Write interaction-skills/iframes.md**

Write `skills/strategy-test/interaction-skills/iframes.md`:

````markdown
**Purpose:** Cross-origin/iframe isolation in MicroStrategy SPAs — the admin-modeling editor runs inside its own iframe, which breaks naive assumptions about locale inheritance, modal parentage, and `contentDocument` access.
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [./dialogs.md](./dialogs.md), [../domain-skills/library/system-status-banner.md](../domain-skills/library/system-status-banner.md)

## The boundary

The admin-modeling SPA at `/MicroStrategyLibrary/apps/admin-modeling` renders its editor UI **inside its own iframe**. The Library shell wraps it but does not share JS execution context, locale state, or event listeners with it.

## Locale does NOT inherit

Locale formatting inside the admin-modeling editor runs in its own iframe and does **NOT** pick up the Library shell's locale (BCIN-2681 sc-21 FAIL). Date/time display inside the picker can disagree with the same value rendered on the banner in the parent Library surface. This is by design of the iframe boundary.

**Rule:** don't assert cross-frame locale equality. If a test needs to verify the banner's displayed date format, read from the banner DOM (parent frame), not from the picker inside the editor.

## Modal dialogs can render in the PARENT document

Not every modal triggered from inside the iframe lives inside the iframe. The **User Comments save modal** in the application editor renders in the **parent document**:

```javascript
// Correct: query the parent document
document.querySelectorAll('[role="dialog"]');

// WRONG — the modal is NOT inside the iframe
document.querySelector('iframe').contentDocument.querySelectorAll('[role="dialog"]');
```

See [./dialogs.md](./dialogs.md) for the full pattern.

## Accessing the iframe from the parent

```javascript
const ifr = document.querySelector('iframe'); // adjust selector per page
const idoc = ifr.contentDocument;
idoc.querySelector('<your-selector>');
```

**Gotcha — same-origin only.** If the iframe is cross-origin, `contentDocument` access is blocked by the browser. For same-origin iframes (Library + admin-modeling are same-origin), this works. Coordinate-level clicks via `playwright-cli` pass through regardless of origin; prefer those when the target is visually reachable.

## When to reach into the iframe vs use coordinate clicks

- **Coordinate clicks** (`playwright-cli click x y` or refs from `snapshot` that include iframe content) — default, pass through the compositor.
- **Reach into `contentDocument`** — only when you need to query hidden state (e.g., inspecting a readonly input's attributes) that coordinate clicks can't get at.

## TODO

- [ ] BI Web iframe structure (if it differs from Library).
- [ ] Cross-origin iframe scenarios (none observed so far).

## Evidence

BCIN-2681 sc-21 (locale iframe isolation), sc-01 (User Comments modal in parent doc).
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/interaction-skills/iframes.md
wc -l skills/strategy-test/interaction-skills/iframes.md
git add skills/strategy-test/interaction-skills/iframes.md
git commit -m "feat(strategy-test): seed interaction-skills/iframes.md (BCIN-2681 iframe boundary)"
```

---

## Task 11: interaction-skills/dropdowns.md — virtualized dropdown seed

**Files:**
- Create: `skills/strategy-test/interaction-skills/dropdowns.md`

Source: BCIN-2681 TZ-dropdown findings (lines 41–43): virtualization, text-append combobox, swap preserves local times.

- [ ] **Step 1: Write interaction-skills/dropdowns.md**

Write `skills/strategy-test/interaction-skills/dropdowns.md`:

````markdown
**Purpose:** Virtualized dropdowns and text-append comboboxes — the MicroStrategy `.mstr-rc-3-dropdown__list-wrapper` only renders ~11–12 `[role=option]` nodes at a time; some comboboxes append text on type instead of replacing.
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [./waits.md](./waits.md)

## Virtualized list — ~11–12 options in DOM

The MicroStrategy dropdown list wrapper renders only a small window of options:

```javascript
// Total visible (virtualized) options at any moment
document.querySelectorAll('.mstr-rc-3-dropdown__list-wrapper [role="option"]').length;
// Typically 11–12 regardless of the underlying list size.
```

**Rule:** never assert on list length without scrolling through the full list. To count or find a specific entry, scroll the list wrapper and re-query:

```javascript
const wrapper = document.querySelector('.mstr-rc-3-dropdown__list-wrapper');
wrapper.scrollTop = wrapper.scrollHeight;
// then re-query — the window of rendered rows has shifted
```

## Text-append combobox

Some comboboxes (e.g. the timezone combobox in the System Status editor) **APPEND** typed text to the existing selection instead of replacing. Typing `Asia/Shanghai` on top of an existing `Europe/London` yields `Europe/LondonAsia/Shanghai`, which matches nothing.

**Fix — clear via the native setter before typing:**

```javascript
const input = document.querySelector('input[role="combobox"]'); // locate via aria role
const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
setter.call(input, '');
input.dispatchEvent(new Event('input', { bubbles: true }));
// now type the query
```

**Why:** React controlled inputs ignore direct `.value =` writes without a dispatched `input` event. The native setter bypasses React's synthetic-event wrapper.

## Search matches labels, not IDs

The TZ dropdown displays `(ABBR) Friendly Name, UTC ±N` (e.g. `(GMT) Greenwich Mean Time, UTC +0`). IANA IDs are NOT in the visible label — typing `Asia/Shanghai` or `Europe/London` yields No results. Storage remains IANA per the API (see [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md)).

## Ordering and count are NOT canonical

Timezone list count and ordering deviated from the canonical IANA list during BCIN-2681 (sc-22 FAIL). **Match by zone-name string, never by index.**

## TZ swap preserves local times

Switching the TZ dropdown preserves displayed local start/end date-times; the stored UTC instant recomputes implicitly (verified EST -5 → CTT +8, local values stayed `06/15/2026 12:00 AM` / `06/16/2026 12:00 AM`).

## TODO

- [ ] Non-MicroStrategy dropdown patterns (once we hit one).

## Evidence

BCIN-2681 sc-07, sc-20, sc-22.
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/interaction-skills/dropdowns.md
wc -l skills/strategy-test/interaction-skills/dropdowns.md
git add skills/strategy-test/interaction-skills/dropdowns.md
git commit -m "feat(strategy-test): seed interaction-skills/dropdowns.md (BCIN-2681 virtualized list)"
```

---

## Task 12: interaction-skills/dialogs.md — User Comments modal seed

**Files:**
- Create: `skills/strategy-test/interaction-skills/dialogs.md`

Source: BCIN-2681 save modal finding (line 48) + live-validation error (line 47). This file covers modal dialogs as a general mechanic, centered on the parent-document pattern.

- [ ] **Step 1: Write interaction-skills/dialogs.md**

Write `skills/strategy-test/interaction-skills/dialogs.md`:

````markdown
**Purpose:** Modal dialogs in MicroStrategy SPAs — the User Comments save modal renders in the PARENT document (outside the admin-modeling iframe), and live-validation dialogs exist only as CSS class changes on inputs (no toast/inline text).
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [./iframes.md](./iframes.md)

## User Comments save modal — renders in PARENT document

Clicking Save in the application editor opens a `User Comments` modal rendered in the **PARENT document** (outside the admin-modeling iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`.

```javascript
// Correct — from the parent frame
document.querySelectorAll('[role="dialog"] button');
// Then find OK by visible text ("OK" in the default locale; may vary after language change)

// WRONG — modal is NOT inside the iframe
document.querySelector('iframe.admin-modeling').contentDocument.querySelector('[role="dialog"]');
```

**Comment field is optional.** Empty comment + OK commits the save.

**Why it matters:** If your test runs `playwright-cli snapshot` and only looks at refs inside the editor iframe, it will miss the dialog entirely. Take a fresh snapshot at the parent-frame level to pick up the OK button.

## Live-validation error state — CSS class, not a dialog

In the System Status editor, an invalid time window (start ≥ end) adds the class `home-screen-general-system-status-time-input--error` to BOTH time inputs live (no Save click required). The Save button disables. **NO inline text error message, no toast, no dialog** — only the CSS class change.

```javascript
// Check for the live-validation error state
document.querySelectorAll('.home-screen-general-system-status-time-input--error').length > 0;
```

**Rule:** when an assertion expects an error message, check the input's class list first — the "error message" may just be a red border.

## Generic modal-handling pattern

1. After clicking the action that should open the modal, take a screenshot + `playwright-cli snapshot` to confirm visibility.
2. Find the dialog via `[role="dialog"]` at the parent level (safe default).
3. Commit or cancel with a coordinate click or `playwright-cli click <ref>` on the OK/Cancel button.
4. Re-snapshot after dismissal to ensure the form state saved.

## Escalation

If the dialog does not match any of the above patterns, capture to `drafts/inbox.md` with `type: quirk`, surface: the affected page, and a snippet for how you detected the dialog. See `SKILL.md` § Capture & consolidate.

## TODO

- [ ] Confirm/cancel pattern for legacy BI Web modals.
- [ ] Native `window.confirm` / `alert` handling (via `playwright-cli dialog-accept` / `dialog-dismiss`).

## Evidence

BCIN-2681 sc-01 (User Comments modal in parent doc), sc-14 (live-validation error class, no inline text).
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/interaction-skills/dialogs.md
wc -l skills/strategy-test/interaction-skills/dialogs.md
git add skills/strategy-test/interaction-skills/dialogs.md
git commit -m "feat(strategy-test): seed interaction-skills/dialogs.md (BCIN-2681 User Comments modal)"
```

---

## Task 13: interaction-skills/uploads.md — DataTransfer seed

**Files:**
- Create: `skills/strategy-test/interaction-skills/uploads.md`

Source: `knowledge/operational/prompt-file-import-datatransfer.md`. Keep all content, drop front-matter, add `Related:`.

- [ ] **Step 1: Write interaction-skills/uploads.md**

Write `skills/strategy-test/interaction-skills/uploads.md`:

````markdown
**Purpose:** Upload files into MicroStrategy Library via JavaScript DataTransfer injection — the prompt "Import file..." file input is hidden and not interactable via standard browser automation.
**Related:** [../domain-skills/library/report-editor.md](../domain-skills/library/report-editor.md), [./session-handling.md](./session-handling.md)

## Why not native file picker

The prompt "Import file..." button opens a hidden `<input type="file">`. `playwright-cli upload` and standard coordinate clicks cannot reliably interact with it — the input is display:none / off-screen and the OS-level picker is the usual path. Neither works in headless CDP.

**Solution:** inject the File via JavaScript `DataTransfer` and dispatch the `change` event.

## Pattern

```javascript
// 1. Find the hidden file input element
const fi = document.getElementById('id_mstr65_file');

// 2. Build a File object from your content string
const file = new File([content], 'name.ext', { type: 'text/plain' });

// 3. Inject via DataTransfer
const dt = new DataTransfer();
dt.items.add(file);
fi.files = dt.files;

// 4. Dispatch change event to trigger the upload handler
fi.dispatchEvent(new Event('change', { bubbles: true }));
```

## Key details

- **Element ID**: `id_mstr65_file` — the hidden `<input type="file">` in the prompt panel. May vary by feature; use this as the first guess.
- **File type string**: match the extension being tested:
  - `text/plain` for `.txt`
  - `text/csv` for `.csv`
  - `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` for `.xlsx`
- **`bubbles: true`** is required on the `change` event — the handler is registered on an ancestor element.
- After dispatching, **wait for the Data Preview popup** to appear before interacting with it (e.g., wait for the textarea to be populated). See [./waits.md](./waits.md).

## Via `playwright-cli eval`

```bash
playwright-cli eval "
const fi = document.getElementById('id_mstr65_file');
const file = new File(['value1\\nvalue2\\nvalue3'], 'test_values.txt', {type:'text/plain'});
const dt = new DataTransfer();
dt.items.add(file);
fi.files = dt.files;
fi.dispatchEvent(new Event('change', {bubbles: true}));
"
```

Then wait for the Data Preview popup and proceed with OK/Cancel.

## Gotcha — session expiry during async upload

Large uploads that span the 30-minute session timeout will fail with 401. See [./session-handling.md](./session-handling.md) for re-auth.

## TODO

- [ ] Upload in other surfaces (Webstation, BI Web) once a case shows up.
- [ ] Binary file injection (e.g. images) — same pattern with correct MIME.

## Evidence

Manual operational note; pattern used in BCIN-2681-adjacent automation work.
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/interaction-skills/uploads.md
wc -l skills/strategy-test/interaction-skills/uploads.md
git add skills/strategy-test/interaction-skills/uploads.md
git commit -m "feat(strategy-test): seed interaction-skills/uploads.md (DataTransfer injection)"
```

---

## Task 14: interaction-skills/session-handling.md — session timeout seed

**Files:**
- Create: `skills/strategy-test/interaction-skills/session-handling.md`

Source: `knowledge/operational/session-timeout-handling.md`. Keep content, drop front-matter, add `Related:`.

- [ ] **Step 1: Write interaction-skills/session-handling.md**

Write `skills/strategy-test/interaction-skills/session-handling.md`:

````markdown
**Purpose:** Session lifecycle on the MicroStrategy Intelligence Server — 30-min inactivity timeout, `JSESSIONID` cookie, session-expired modal selector, re-auth pattern.
**Related:** [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md), [./login.md](./login.md), [./uploads.md](./uploads.md)

## Lifecycle

- Session timeout is **30 minutes by default** (configurable in MicroStrategy admin).
- The `JSESSIONID` cookie is set by the MicroStrategy Intelligence Server on login.
- In production environments the cookie is `HttpOnly` and `Secure` — not accessible to JS, which is correct behavior (session tokens must not leak via XSS).
- When a session expires mid-test, all API calls return **HTTP 401** and the browser shows a modal: "Session expired. Please log in again."

## Selector for the session-expired modal

```javascript
document.querySelector('div.mstr-session-expired-dialog');
```

Verified stable in BCIN-2681.

## Recovery pattern

```
1. Catch 401 response (on an API call) OR detect the session-expired modal.
2. Re-authenticate via /api/auth/login (see ../domain-skills/library/api-patterns.md).
3. Retry the failed operation.
4. After re-login, the previous page state may be lost — navigate back to the feature under test.
```

## Long-running operations

Imports, report runs, and other long-running actions are vulnerable to session timeout — a 40-minute import that started successfully will fail partway through. For these cases, factor in a **proactive re-auth** before the 30-minute window elapses, or run the operation via the API with a fresh token.

## Why you can't read the cookie from JS

`document.cookie` won't show `JSESSIONID` because of the `HttpOnly` flag. This is intentional — don't try to work around it. If you need the cookie for an API call, rely on the browser's automatic cookie attachment (same origin) or fetch it via the CDP `Network.getCookies` from inside playwright-cli.

## TODO

- [ ] BI Web session behavior (if it differs from Library).
- [ ] Webstation session scope vs Library session — same `JSESSIONID` in the tested lab; confirm across deployments.

## Evidence

BCIN-2681 — 214 lines of operational knowledge; session-expired-dialog selector verified.
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/interaction-skills/session-handling.md
wc -l skills/strategy-test/interaction-skills/session-handling.md
git add skills/strategy-test/interaction-skills/session-handling.md
git commit -m "feat(strategy-test): seed interaction-skills/session-handling.md"
```

---

## Task 15: Six from-scratch interaction-skills stubs

**Files:**
- Create: `skills/strategy-test/interaction-skills/cdp-attach.md`
- Create: `skills/strategy-test/interaction-skills/login.md`
- Create: `skills/strategy-test/interaction-skills/waits.md`
- Create: `skills/strategy-test/interaction-skills/screenshots.md`
- Create: `skills/strategy-test/interaction-skills/tabs.md`
- Create: `skills/strategy-test/interaction-skills/downloads.md`

Each stub is ≤ ~50 lines: `purpose` + `Related:` + minimum-viable snippet + `## TODO` section with explicit items. Spec §6: "created from scratch with minimum-viable snippets covering the default flow and a clearly marked `## TODO` section for future contributions."

- [ ] **Step 1: Write cdp-attach.md**

Write `skills/strategy-test/interaction-skills/cdp-attach.md`:

````markdown
**Purpose:** Attach `playwright-cli` to the user's already-running Chrome via CDP — the default entry point for every strategy-test scenario.
**Related:** [../SKILL.md](../SKILL.md), [./login.md](./login.md)

## Default attach

```bash
playwright-cli attach --cdp=chrome
```

Reuses the user's running Chrome process. No separate browser launch. Any open tabs and the user's session cookies remain available.

## On failure

1. Check Chrome is running with remote debugging enabled. Chrome 144+ serves `DevToolsActivePort` (not `/json/version` on `chrome://inspect/#remote-debugging`).
2. If Chrome is running without remote-debugging, the user must restart with `--remote-debugging-port=9222` (or an equivalent port).
3. If the attach hangs, Chrome may be showing an `Allow` dialog for CDP access — tell the user to approve it.
4. On macOS, if Chrome is already running, the user's normal profile may be behind a profile picker; tell them to pick the profile first, then approve CDP.

If attach still fails after these steps, report the exact error from `playwright-cli` and stop. Do not launch a separate Chrome — it would have no session cookies and would force the user to log in again.

## TODO

- [ ] Fallback to a separate launched browser when CDP isn't available (only if explicitly requested by the caller).
- [ ] Link-safety rule: when following a link from email / messages, prefer browser-MCP or verify URL first — tie this in once we have a concrete recipe.
````

- [ ] **Step 2: Write login.md**

Write `skills/strategy-test/interaction-skills/login.md`:

````markdown
**Purpose:** Logging into MicroStrategy Library / Webstation / BI Web via the login page, using slot-based env credentials from the SKILL.md credential contract.
**Related:** [../SKILL.md](../SKILL.md), [./cdp-attach.md](./cdp-attach.md), [./session-handling.md](./session-handling.md), [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md)

## Slot-based credentials

Read from env (see SKILL.md § Credential contract):

```bash
: "${QA_LIBRARY_DEFAULT_URL:?set QA_LIBRARY_DEFAULT_URL}"
: "${QA_LIBRARY_DEFAULT_USER:?set QA_LIBRARY_DEFAULT_USER}"
: "${QA_LIBRARY_DEFAULT_PASS:?set QA_LIBRARY_DEFAULT_PASS}"
```

Missing env vars → stop and escalate. strategy-test never prompts for or persists credentials.

## Default UI flow

```bash
playwright-cli goto "$QA_LIBRARY_DEFAULT_URL"
playwright-cli snapshot
# Fill username + password from the snapshot refs (e.g. e5 + e6)
playwright-cli fill e5 "$QA_LIBRARY_DEFAULT_USER"
playwright-cli fill e6 "$QA_LIBRARY_DEFAULT_PASS" --submit
```

On success, the Library home (or the application URL from `/auth/ui/loginPage?applicationId=<id>`) renders and the `JSESSIONID` cookie is set.

## After language change — full re-login required

Changing a user's language preference does NOT take effect until the user signs out and signs back in. See [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md).

## TODO

- [ ] Login API fallback (POST /api/auth/login) when the UI is not reachable — see [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md).
- [ ] SSO flows (SAML / OIDC) — not yet exercised in this lab.
- [ ] MFA handling — escalate to the user; never guess TOTP codes.
````

- [ ] **Step 3: Write waits.md**

Write `skills/strategy-test/interaction-skills/waits.md`:

````markdown
**Purpose:** Waits that `playwright-cli`'s built-in `wait_for_load` misses — async post-mount state, virtualized list hydration, progress indicators.
**Related:** [./screenshots.md](./screenshots.md), [./dropdowns.md](./dropdowns.md), [./uploads.md](./uploads.md)

## Default wait

```bash
playwright-cli goto <url>
# playwright-cli's internal navigation wait covers document load, but not all async content
```

## When the built-in wait is not enough

- **Virtualized lists** render in stages — initial snapshot may show 0 options even though the list is populating. Poll: take a snapshot → if zero, wait 500ms → re-snapshot → repeat up to N times.
- **Progress indicators** (e.g. long report runs, import previews) — wait for the indicator to disappear:
  ```bash
  playwright-cli eval "() => !document.querySelector('.mstr-progress-bar, .loading-indicator')"
  # loop until this returns true
  ```
- **Banner render** after navigating to `/app/config/<id>` — session redirect adds a detour through `/auth/ui/loginPage`. Wait for the banner selector rather than a fixed timeout:
  ```bash
  playwright-cli eval "() => !!document.querySelector('div.mstrd-SystemStatusBar')"
  ```

## Rule of thumb

**Prefer waiting for a specific DOM signal over a fixed timeout.** Fixed timeouts hide flakes on slow CI and waste time on fast runs.

## TODO

- [ ] Specific wait recipes per feature (report load, prompt panel render, save confirmation).
- [ ] Network-idle wait pattern (once we have a case where DOM-level wait isn't enough).
````

- [ ] **Step 4: Write screenshots.md**

Write `skills/strategy-test/interaction-skills/screenshots.md`:

````markdown
**Purpose:** When to take a `screenshot` vs a `snapshot` — choosing the right tool for the step.
**Related:** [../SKILL.md](../SKILL.md), [./waits.md](./waits.md)

## `snapshot` (default for most steps)

```bash
playwright-cli snapshot
```

Returns an accessibility-tree-style tree with `refs` (`e1`, `e2`, ...). Use refs for clicks, fills, and evals. This is the primary driver for most interaction.

## `screenshot` (when you need the pixels)

```bash
playwright-cli screenshot
```

Reach for `screenshot` when:
- You're unsure whether an action landed (banner visible? modal dismissed? error border drawn?).
- You need to verify visual state that isn't in the accessibility tree (icons, colors, layout).
- `snapshot` returns no useful refs (e.g., image-only content).

## Default pattern

```
1. snapshot → identify refs
2. act (click, fill, etc.)
3. screenshot → verify the action landed
4. continue
```

Screenshots before and after meaningful actions are cheap insurance against silent failures.

## No raw pixel coordinates in topic files

Screenshots are fine as a runtime tool; never commit pixel-coord references into topic/interaction files (they break on viewport / zoom / layout changes). Describe how to locate the target (selector, `aria-label`, visible text).

## TODO

- [ ] Per-feature expected-state screenshots as reference images (out of v1 scope — lives under benchmarks/ later).
````

- [ ] **Step 5: Write tabs.md**

Write `skills/strategy-test/interaction-skills/tabs.md`:

````markdown
**Purpose:** Opening a new tab to load a constructed URL so the admin tab's state (dismissals, locale selections) doesn't contaminate verification.
**Related:** [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md), [./session-handling.md](./session-handling.md)

## Why open a new tab

After editing an application in admin-modeling, the URL bar shows the editor route — not the rendered app (see [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md)). To verify the rendered app:

1. Construct the URL: `<library-url>/app/config/<application-id>`.
2. Open in a NEW tab.
3. Let the server redirect to `/auth/ui/loginPage?applicationId=<id>` if the session isn't established, then back to the app.

**Why new tab, not navigate-current-tab:** the admin-modeling SPA may swallow the navigation. A new tab also starts with a clean DOM state — no leftover dialogs or locale flags from the admin flow.

## playwright-cli pattern

```bash
# playwright-cli exposes tab control; check your local version
playwright-cli tabs list
playwright-cli tabs create "<constructed-url>"
playwright-cli tabs activate <index>
playwright-cli snapshot
```

(Exact commands may vary by playwright-cli version — inspect `playwright-cli --help` if these don't match.)

## Session cookies carry over

The new tab inherits the session cookies from the current browser context — no separate login needed unless the session has expired (see [./session-handling.md](./session-handling.md)).

## TODO

- [ ] Confirm the exact `playwright-cli tabs` command shape (versions differ). Update with real commands once verified.
- [ ] Cross-profile tab handling (when the user is logged into multiple MicroStrategy envs in the same Chrome).
````

- [ ] **Step 6: Write downloads.md**

Write `skills/strategy-test/interaction-skills/downloads.md`:

````markdown
**Purpose:** Handling file downloads from MicroStrategy surfaces (report export, log export, etc.) via `playwright-cli`.
**Related:** [./uploads.md](./uploads.md), [./session-handling.md](./session-handling.md)

## Default pattern

```bash
# Trigger the download action (export, save-as, etc.) via the UI
playwright-cli click <ref-to-export-button>

# Check playwright-cli --help for download/save-download subcommands.
# Most downloads are triggered programmatically — look for a download event
# in the browser's network activity rather than querying DOM for a[download].
```

(Exact download-handling command depends on playwright-cli version. Use `playwright-cli --help` to find `download` / `save-download` subcommands if present.)

## Long downloads and session expiry

Large exports may span the 30-minute session timeout and fail with 401. See [./session-handling.md](./session-handling.md). For very large files, trigger the export via the API (if available) with a fresh auth token.

## TODO

- [ ] Exact playwright-cli download command verified against the installed version.
- [ ] Recipes for specific exports: report CSV/XLSX, audit logs, dossier PDF.
- [ ] Verifying the downloaded file contents without opening it in a viewer.
````

- [ ] **Step 7: Verify all six stubs**

```bash
for f in cdp-attach login waits screenshots tabs downloads; do
  head -2 "skills/strategy-test/interaction-skills/$f.md"
  echo "---"
done
wc -l skills/strategy-test/interaction-skills/{cdp-attach,login,waits,screenshots,tabs,downloads}.md
rg -l "^## TODO" skills/strategy-test/interaction-skills/{cdp-attach,login,waits,screenshots,tabs,downloads}.md
```

Expected: every file has purpose + Related on lines 1–2; all six files under 80 lines; `## TODO` section present in all six.

- [ ] **Step 8: Commit**

```bash
git add skills/strategy-test/interaction-skills/{cdp-attach,login,waits,screenshots,tabs,downloads}.md
git commit -m "feat(strategy-test): add six from-scratch interaction-skill stubs"
```

---

## Task 16: workflows/custom-application-banner.md — 5-step BCIN-2681 recipe

**Files:**
- Create: `skills/strategy-test/workflows/custom-application-banner.md`

Source: spec §6 (5-step recipe). This is the **narrative spine** that stitches webstation editor → Library verification. MUST be a recipe that links to every detail file — NEVER duplicates selector / API content. Spec §5: "Never duplicate selector / API content from surface or interaction files — always link. Duplication is a review blocker."

- [ ] **Step 1: Write workflows/custom-application-banner.md**

Write `skills/strategy-test/workflows/custom-application-banner.md`:

````markdown
**Purpose:** Cross-surface recipe — edit a custom application's System Status banner in Webstation, then verify the rendered banner / locale / timezone / schedule in Library. Stitches the BCIN-2681 findings into a 5-step flow. **Every detail is a link — no duplicated content.**

**Read:** (pull these into context before starting)
- [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md)
- [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md)
- [../domain-skills/library/system-status-banner.md](../domain-skills/library/system-status-banner.md)
- [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md)
- [../interaction-skills/iframes.md](../interaction-skills/iframes.md)
- [../interaction-skills/dropdowns.md](../interaction-skills/dropdowns.md)
- [../interaction-skills/dialogs.md](../interaction-skills/dialogs.md)
- [../interaction-skills/tabs.md](../interaction-skills/tabs.md)

## Prerequisites

- `playwright-cli attach --cdp=chrome` succeeded (see [../interaction-skills/cdp-attach.md](../interaction-skills/cdp-attach.md)).
- `QA_WEBSTATION_<slot>_*` and `QA_LIBRARY_<slot>_*` env vars are set (see SKILL.md § Credential contract).
- Logged into Webstation — see [../interaction-skills/login.md](../interaction-skills/login.md).

## Step 1 — Edit custom app in Webstation

Open the Applications list in admin-modeling. Right-click the target app's row → `Edit` (NOT direct-navigation to `#/application/<id>/edit` — that hash doesn't render the editor).

- STATUS MESSAGE section lives on the **General** tab — see [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md) § Where the editor lives.
- For the timezone combobox: it's a **virtualized list** + **text-append combobox** — see [../interaction-skills/dropdowns.md](../interaction-skills/dropdowns.md) and the same file § Timezone dropdown.
- For the schedule time inputs: **readonly** until date+Tab; use the picker popup, not JS `.value=` — see [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md) § Schedule time inputs.
- Locale in the editor doesn't inherit from the Library shell — see [../interaction-skills/iframes.md](../interaction-skills/iframes.md).

## Step 2 — Save and capture the application ID

Click Save. The **User Comments** modal opens in the **PARENT document** — see [../interaction-skills/dialogs.md](../interaction-skills/dialogs.md) § User Comments save modal. Empty comment + OK commits.

Capture the application ID from the editor URL hash or from `GET /api/v2/applications` — see [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md) § Where to get the application ID.

## Step 3 — Construct the Library URL and open in a new tab

Pattern:

```
<library-url>/app/config/<application-id>
```

Open in a **NEW tab** — see [../interaction-skills/tabs.md](../interaction-skills/tabs.md). Do not reuse the admin-modeling tab; it may swallow the navigation. The server redirects through `/auth/ui/loginPage?applicationId=<id>` if the session isn't established.

## Step 4 — Verify banner / locale on `/app/config/<id>`

On the rendered app, assert:

- Banner **presence**: `div.mstrd-SystemStatusBar` — see [../domain-skills/library/system-status-banner.md](../domain-skills/library/system-status-banner.md) § DOM selector.
- Banner **content**: `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`.
- **Schedule-window boundary crossing requires a RELOAD** — no live-tick recomputation. See the same file § Schedule-window behavior.
- Match timezone by **zone name string**, never by list index. See the same file § Timezone picker list.

## Step 5 — API fallback when the UI can't clear required fields

If a scenario needs to clear a required field the admin-modeling UI blocks (banner text, schedule window), use GET-modify-PUT:

- Auth: `POST /api/auth/login` → capture `X-MSTR-AuthToken`. See [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md) § Auth.
- Roundtrip: GET-modify-PUT per [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md) § GET-modify-PUT roundtrip. Always include both `outputFlag` params.
- **Always re-GET before the next PUT** — stale `objectVersion` → HTTP 500. Same file § Stale objectVersion.
- Non-IANA TZ → HTTP 400 ERR006. Same file § Server-side TZ validation.

## Capture anything new

If this run revealed a durable finding not already in the linked files (a new selector, a new wait, a new API quirk), append an entry to `../drafts/inbox.md` per the capture template in [../SKILL.md](../SKILL.md) § Capture.

## Evidence

BCIN-2681 — 23 PASS / 3 FAIL / 5 BLOCKED across 31 scenarios.
````

- [ ] **Step 2: Verify — no duplicated snippet content (review blocker per spec §5)**

The file must describe steps and LINK to detail; it must NOT inline selector strings or API payloads that already exist in linked files. Spot-check:

```bash
# These selectors live in linked files — workflow should NOT contain them as code blocks
rg -n 'mstr-rc-3-dropdown__list-wrapper' skills/strategy-test/workflows/custom-application-banner.md && echo "FAIL: duplicated selector" || echo "OK: selector not inlined"
rg -n 'outputFlag=INCLUDE_LOCALE' skills/strategy-test/workflows/custom-application-banner.md && echo "FAIL: API detail inlined — workflow must link, not duplicate" || echo "OK: not inlined"
wc -l skills/strategy-test/workflows/custom-application-banner.md
head -2 skills/strategy-test/workflows/custom-application-banner.md
```

Expected: first rg says "OK: selector not inlined". File under ~150 lines. Purpose + Read: block on lines 1–2 (the `Read:` block replaces a single `Related:` line on workflow files per spec §5).

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/workflows/custom-application-banner.md
git commit -m "feat(strategy-test): add workflows/custom-application-banner.md (5-step BCIN-2681 recipe)"
```

---

## Task 17: benchmarks/README.md — TODO stub

**Files:**
- Create: `skills/strategy-test/benchmarks/README.md`

Source: spec §9. Points at `lib/eval-harness/` + `skills/qa-browser-test/benchmarks/adapter.mjs`. No code in v1.

- [ ] **Step 1: Write benchmarks/README.md**

Write `skills/strategy-test/benchmarks/README.md`:

````markdown
**Purpose:** Placeholder for the future benchmark adapter that wires strategy-test into the shared eval harness. **No code in v1** — adapter lands when the first consumer (`strategy-browser-test`) needs it.
**Related:** [../SKILL.md](../SKILL.md)

## Target wiring

- **Shared harness:** [../../../lib/eval-harness/index.mjs](../../../lib/eval-harness/index.mjs)
- **Reference adapter pattern:** [../../../skills/qa-browser-test/benchmarks/adapter.mjs](../../../skills/qa-browser-test/benchmarks/adapter.mjs)

## Intended shape (not committed to yet)

- **Per-role fixture cases** — one JSON fixture per surface (`library`, `webstation`, `bi-web`) containing a minimal scenario (e.g. "attach → login → navigate to app home → verify banner selector present").
- **Artifact checks per interaction skill** — a screenshot / DOM-hash assertion tied to each interaction-skills topic (iframes, dropdowns, dialogs, uploads, session-handling) so regressions in the underlying site are caught at the skill-content layer.
- **Eval harness integration** — the adapter exports a runner compatible with `lib/eval-harness/runCase.mjs`. Same module shape as `qa-browser-test/benchmarks/adapter.mjs`.

## Why not v1

1. No consumer yet — `strategy-browser-test` is the intended first caller and is not yet implemented.
2. Benchmark fixtures need actual cases, which only emerge once a consumer runs scenarios end-to-end.
3. Premature abstraction here would lock in a shape before we know what the consumer needs.

## When to build this

As soon as `strategy-browser-test` (or any other consumer) starts producing multi-run results and someone wants to track regressions. At that point:

1. Copy `skills/qa-browser-test/benchmarks/adapter.mjs` as a starting point.
2. Write fixture cases for the 5 BCIN-2681-style scenarios already seeded across the skill tree.
3. Plug into the existing `lib/eval-harness` runner.

## TODO

- [ ] Write adapter.mjs.
- [ ] Author per-role fixture cases (library/webstation/bi-web).
- [ ] Author artifact-check fixtures per interaction skill.
- [ ] Wire into a CI target.
````

- [ ] **Step 2: Verify + commit**

```bash
head -2 skills/strategy-test/benchmarks/README.md
wc -l skills/strategy-test/benchmarks/README.md
git add skills/strategy-test/benchmarks/README.md
git commit -m "feat(strategy-test): add benchmarks/README.md TODO stub"
```

---

## Task 18: Acceptance-criteria validation (spec §11)

Validate all 10 criteria (ignoring `drafts/.gitkeep` as its own line — that's part of criterion 11). This is the "test the work" equivalent for a markdown-only skill.

- [ ] **Step 1: Criterion 1 — SKILL.md exists with required sections**

```bash
test -f skills/strategy-test/SKILL.md && echo "✓ SKILL.md exists"
rg -q "^name: strategy-test$" skills/strategy-test/SKILL.md && echo "✓ front-matter name"
rg -q "^description: " skills/strategy-test/SKILL.md && echo "✓ front-matter description"
for section in "Quick start" "Credential contract" "Topic map" "Capture & consolidate" "Non-negotiables" "Contribute back"; do
  rg -q "^## $section" skills/strategy-test/SKILL.md && echo "✓ section: $section" || echo "✗ MISSING: $section"
done
```

Expected: all ✓.

- [ ] **Step 2: Criterion 2 — workflow file has Read block and 5-step recipe**

```bash
test -f skills/strategy-test/workflows/custom-application-banner.md && echo "✓ workflow exists"
rg -q "^\*\*Read:\*\*" skills/strategy-test/workflows/custom-application-banner.md && echo "✓ Read: block present"
for step in "Step 1" "Step 2" "Step 3" "Step 4" "Step 5"; do
  rg -q "^## $step" skills/strategy-test/workflows/custom-application-banner.md && echo "✓ $step" || echo "✗ MISSING $step"
done
```

Expected: all ✓.

- [ ] **Step 3: Criterion 3 — three surface READMEs exist with expected shape**

```bash
for role in library webstation bi-web; do
  f="skills/strategy-test/domain-skills/$role/README.md"
  test -f "$f" && echo "✓ $role/README.md exists"
  rg -q "^\*\*Purpose:\*\*" "$f" && echo "✓ $role Purpose line"
  rg -q "^\*\*Related:\*\*" "$f" && echo "✓ $role Related line"
done
```

Expected: all ✓.

- [ ] **Step 4: Criterion 4 — all 11 interaction-skills files exist**

```bash
for name in cdp-attach login waits dialogs screenshots tabs iframes dropdowns uploads downloads session-handling; do
  f="skills/strategy-test/interaction-skills/$name.md"
  test -f "$f" && echo "✓ $name.md" || echo "✗ MISSING $name.md"
done
# Seeded vs stub breakdown
echo "Seeded (should NOT have ## TODO as the primary content):"
for name in iframes dropdowns dialogs session-handling uploads; do
  echo "  $name.md $(wc -l < skills/strategy-test/interaction-skills/$name.md) lines"
done
echo "From-scratch stubs (should have ## TODO):"
for name in cdp-attach login waits screenshots tabs downloads; do
  f="skills/strategy-test/interaction-skills/$name.md"
  rg -q "^## TODO" "$f" && echo "  ✓ $name.md has TODO section" || echo "  ✗ $name.md MISSING TODO"
done
```

Expected: 11 files present, 5 seeded ones are substantive (40+ lines), 6 stubs all have `## TODO`.

- [ ] **Step 5: Criterion 5 — all 6 seeded domain topic files exist**

```bash
for f in \
  skills/strategy-test/domain-skills/webstation/application-url-pattern.md \
  skills/strategy-test/domain-skills/webstation/custom-application-banner.md \
  skills/strategy-test/domain-skills/library/system-status-banner.md \
  skills/strategy-test/domain-skills/library/api-patterns.md \
  skills/strategy-test/domain-skills/library/report-editor.md \
  skills/strategy-test/domain-skills/library/preferences.md; do
  test -f "$f" && echo "✓ $f" || echo "✗ MISSING $f"
done
```

Expected: all ✓.

- [ ] **Step 6: Criterion 6 — every topic/interaction file opens with `purpose` + `Related:`**

```bash
# Skip the workflow file (which uses Read: instead of Related:) and READMEs (already checked)
for f in \
  skills/strategy-test/domain-skills/library/{system-status-banner,api-patterns,report-editor,preferences}.md \
  skills/strategy-test/domain-skills/webstation/{custom-application-banner,application-url-pattern}.md \
  skills/strategy-test/interaction-skills/*.md; do
  line1=$(sed -n '1p' "$f")
  line2=$(sed -n '2p' "$f")
  case "$line1" in
    "**Purpose:**"*) ;;
    *) echo "✗ $f — line 1 doesn't start with **Purpose:**"; continue ;;
  esac
  case "$line2" in
    "**Related:**"*) ;;
    *) echo "✗ $f — line 2 doesn't start with **Related:**"; continue ;;
  esac
  echo "✓ $f"
done
```

Expected: every path shows ✓. If any fails, open the file and move/add the two lines.

- [ ] **Step 7: Criterion 7 — workflow file does NOT duplicate content from linked files**

Manually read through `skills/strategy-test/workflows/custom-application-banner.md` and confirm every piece of selector/API detail is a LINK, not a code block with the actual value. Safety check:

```bash
# These concrete values must live in linked files, NOT the workflow
for pattern in 'mstr-rc-3-dropdown__list-wrapper' 'mstrd-SystemStatusBar-content' 'X-MSTR-AuthToken' 'objectVersion' 'loginMode.*1' '\.mstr-session-expired-dialog'; do
  if rg -q "$pattern" skills/strategy-test/workflows/custom-application-banner.md; then
    echo "✗ workflow duplicates: $pattern"
  else
    echo "✓ workflow does not inline: $pattern"
  fi
done
```

Expected: every line is ✓. If any ✗, rewrite that mention as a link to the file where it lives.

- [ ] **Step 8: Criterion 8 — seeded content kept snippets and evidence; no wiki front-matter**

```bash
# No file should start with YAML front-matter (---) — only SKILL.md has it
for f in skills/strategy-test/domain-skills/**/*.md skills/strategy-test/interaction-skills/*.md skills/strategy-test/workflows/*.md; do
  line1=$(sed -n '1p' "$f")
  [[ "$line1" == "---" ]] && echo "✗ $f — has wiki front-matter at line 1" || :
done
echo "(no output above = all clean)"
# Evidence lines preserved (not required in every file, but where applicable)
rg -l "^## Evidence" skills/strategy-test/domain-skills/ skills/strategy-test/interaction-skills/
```

Expected: no ✗ lines. `rg` lists the files that preserved Evidence sections (expect: several of the BCIN-2681-seeded files).

- [ ] **Step 9: Criterion 9 — benchmarks stub exists and references the right files**

```bash
test -f skills/strategy-test/benchmarks/README.md && echo "✓ benchmarks/README.md exists"
rg -q "lib/eval-harness" skills/strategy-test/benchmarks/README.md && echo "✓ references lib/eval-harness"
rg -q "qa-browser-test/benchmarks/adapter.mjs" skills/strategy-test/benchmarks/README.md && echo "✓ references adapter pattern"
```

Expected: all ✓.

- [ ] **Step 10: Criterion 10 — end-to-end read path (smoke walk-through)**

Run this walkthrough manually, reading each file as a consumer would:

1. Open `skills/strategy-test/SKILL.md` → scan Topic Map → pick the "custom application banner" workflow.
2. Open `skills/strategy-test/workflows/custom-application-banner.md` → read the `Read:` block → follow the first link into `webstation/custom-application-banner.md`.
3. From there, follow the `Related:` line to at least one interaction-skills file (e.g. `iframes.md`).
4. Confirm: you never needed to re-open `knowledge/operational/...`; every needed fact is inside the strategy-test tree.

If the walkthrough hits a dead link or a missing detail, fix the offending file (add a link or move the content) and re-run Step 6.

- [ ] **Step 11: Criterion 11 — drafts/.gitkeep exists + gitignore rule is effective**

```bash
test -f skills/strategy-test/drafts/.gitkeep && echo "✓ .gitkeep exists"
rg -q "^skills/strategy-test/drafts/\*$" .gitignore && echo "✓ gitignore rule present"
rg -q "^!skills/strategy-test/drafts/\.gitkeep$" .gitignore && echo "✓ gitignore exception present"
# Dynamic check — a test file in drafts should be ignored
touch skills/strategy-test/drafts/smoke.md
git check-ignore -v skills/strategy-test/drafts/smoke.md && echo "✓ drafts/*.md is ignored"
rm skills/strategy-test/drafts/smoke.md
```

Expected: all ✓.

- [ ] **Step 12: Criterion 12 — consumer does NOT need its own lessons schema**

Read the Capture & consolidate section in `skills/strategy-test/SKILL.md`. Confirm:

- The capture template is defined HERE (not "see qa-browser-test lessons_learned.md").
- The consolidation step edits files UNDER `skills/strategy-test/`.
- No instruction directs the agent to update a consumer's state file.

This is a manual read — no grep check fits. Open the file and verify.

- [ ] **Step 13: Final commit (if anything was fixed during validation)**

```bash
git status
# If there are modifications, commit them:
# git add <files>
# git commit -m "fix(strategy-test): address acceptance-criteria failures in $(date +%Y-%m-%d) validation"
```

If validation passed on the first run, no commit is needed.

- [ ] **Step 14: Criterion 13 — all cross-links resolve to existing files**

Extract every markdown href from `Related:` and `Read:` lines across all committed files; verify each relative path resolves:

```bash
echo "=== Cross-link validity ==="
SKILL_DIR="skills/strategy-test"
FAIL=0
for f in $(find "$SKILL_DIR" -name "*.md" ! -path "*/drafts/*"); do
  dir=$(dirname "$f")
  # Extract hrefs from markdown links [text](href)
  hrefs=$(grep -oE '\]\([^)]+\)' "$f" | sed 's/^](//;s/)$//' | grep -v '^http' | grep -v '^#' | sed 's/#.*//')
  for href in $hrefs; do
    [ -z "$href" ] && continue
    target="$dir/$href"
    if [ ! -f "$target" ] && [ ! -d "$target" ]; then
      echo "✗ DEAD LINK in $f: $href"
      FAIL=1
    fi
  done
done
[ "$FAIL" -eq 0 ] && echo "✓ All cross-links resolve to existing files" || { echo "FAIL: dead links found — fix before committing"; exit 1; }
```

Expected: "✓ All cross-links resolve to existing files". If any ✗, open the file and correct the relative path.

---

## Self-review (author's check before handoff)

Spec coverage — every section of `docs/superpowers/specs/2026-04-22-strategy-test-design.md` is mapped to a task above:

- §3 Consumer Contract → Task 2 (SKILL.md sections)
- §4 Directory Layout → Task 1 (scaffolding) + every file-creation task
- §4a Topic Map → Task 2 (SKILL.md Topic Map section)
- §5 File Conventions → Tasks 4–15 (every topic file opens with purpose + Related); workflow rule in Task 16; Topic Growth Rule noted in Task 8 and Task 17's SKILL.md content
- §6 Seeding Strategy → Tasks 4–14 (all six domain seeds + five interaction seeds)
- §7 Knowledge Evolution → Task 2 (SKILL.md Capture & consolidate section) + Task 1 (gitignore drafts/)
- §8 Runtime Behavior Summary → implicit in SKILL.md's Quick start + Topic Map
- §9 Benchmark Hook-Up → Task 17 (benchmarks/README.md)
- §10 Risks → handled by structural choices (gitignore, Related: lines, per-file line caps)
- §11 Acceptance Criteria → Task 18 validates all 12 bulleted items

Placeholder scan — no "TBD" / "implement later" / "similar to Task N" in any step. Every file has complete target content embedded in its task.

Type consistency — file paths, selector names, and env-var shapes match across all tasks:
- `QA_<ROLE>_<SLOT>_{URL,USER,PASS}` used in SKILL.md (Task 2), library/README.md (Task 3), webstation/README.md (Task 3), bi-web/README.md (Task 3), login.md (Task 15).
- `div.mstrd-SystemStatusBar` used consistently in library/system-status-banner.md (Task 6) and referenced from webstation/custom-application-banner.md (Task 4) and workflows/custom-application-banner.md (Task 16).
- `home-screen-general-system-status-time-input` matches between Task 4 (definition) and Task 12 (dialogs.md live-validation reference).
- `id_mstr65_file` used only in uploads.md (Task 13) — single source.

---

## Execution Handoff

**Plan complete and saved to [docs/superpowers/plans/2026-04-22-strategy-test-implementation.md](docs/superpowers/plans/2026-04-22-strategy-test-implementation.md). Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — Execute tasks in this session using `superpowers:executing-plans`, batch execution with checkpoints.

---

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR (PLAN) | 4 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

**OUTSIDE VOICE:** Claude subagent ran inline — 5 findings challenged, 1 genuine catch applied (`.env.example` added), 4 were design tradeoffs already accounted for.

**UNRESOLVED:** 0

**VERDICT:** ENG CLEARED — ready to implement.

**Which approach?**
