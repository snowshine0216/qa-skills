# strategy-test — Knowledge Skill for Strategy Browser Automation

**Date:** 2026-04-22
**Status:** Draft
**Author:** brainstorming session

## 1. Purpose

`strategy-test` is a **pure knowledge skill** that teaches agents how to drive
`playwright-cli` against MicroStrategy's Library, Webstation, and BI Web
surfaces. It contains **no runtime code** — only `SKILL.md` plus markdown
snippets organized under `domain-skills/` (per-surface) and
`interaction-skills/` (cross-cutting UI mechanics).

Consumer skills (e.g., a future `strategy-browser-test`) load it via
`Skill({ skill: "strategy-test" })` and follow its snippets when they need
to log in, navigate, or recover from common quirks.

## 2. Non-Goals (v1)

- **No custom CLI wrapper.** The runtime is `playwright-cli` + bash. Every
  snippet in this skill is something the agent copy-pastes directly.
- **No stage pipeline.** Orchestration is the consumer's job.
- **No credentials persistence.** Passwords travel via env vars only
  (`QA_<ROLE>_<SLOT>_PASS`), matching the qa-browser-test convention.
- **No benchmark wiring yet.** `benchmarks/README.md` is a stub pointing at
  `lib/eval-harness/` for the eventual adapter — no adapter code in v1.
- **No automatic synchronisation with `knowledge/operational/`.** Seed-time
  content is copied in once; future drift between the two is accepted.

## 3. Consumer Contract

Consumers invoke the skill via `Skill({ skill: "strategy-test" })`. After
invocation the agent:

1. Attaches to the user's running Chrome via CDP (default):
   ```bash
   playwright-cli attach --cdp=chrome
   ```
   On failure, reads `interaction-skills/cdp-attach.md` for diagnosis before
   asking the user to start Chrome with remote debugging enabled.

2. Scans the **Topic Map** in `SKILL.md` (see §4a) and identifies which
   files the scenario will touch.

3. Reads on demand in this order — **not all upfront**:
   - **Workflow first** if the scenario spans multiple surfaces — a
     `workflows/<name>.md` file is the narrative spine and links to the
     surface / interaction pieces needed.
   - **Surface README** (`domain-skills/<role>/README.md`) for every
     surface the scenario touches.
   - **Surface topic file** when a step requires a deeper surface-specific
     detail (e.g. `library/system-status-banner.md`).
   - **Interaction skill** when a step hits a UI mechanic (login, waits,
     dialogs, iframes, dropdowns, uploads, session-handling).

4. Uses the slot-based credential convention from qa-browser-test:
   - `QA_<ROLE>_<SLOT>_URL` / `_USER` / `_PASS` where `<ROLE>` ∈
     `LIBRARY` / `WEBSTATION` / `BI`.
   - The skill never prompts for or persists credentials.

5. Contributes learnings back via PR (see §7).

## 4. Directory Layout

```
skills/strategy-test/
├── SKILL.md                                # quick start + Topic Map + rules
├── workflows/                              # NARRATIVE SPINE — cross-surface recipes
│   └── custom-application-banner.md        # edit in Webstation → verify in Library
├── domain-skills/
│   ├── library/
│   │   ├── README.md
│   │   ├── system-status-banner.md
│   │   ├── report-editor.md
│   │   ├── api-patterns.md
│   │   └── preferences.md
│   ├── webstation/
│   │   ├── README.md                       # SPA entry: iframe, right-click edit, tab structure
│   │   ├── custom-application-banner.md    # banner / schedule / timezone editor UI
│   │   └── application-url-pattern.md      # rendered-app URL construction
│   └── bi-web/
│       └── README.md
├── interaction-skills/
│   ├── cdp-attach.md
│   ├── login.md
│   ├── waits.md
│   ├── dialogs.md
│   ├── screenshots.md
│   ├── tabs.md
│   ├── iframes.md
│   ├── dropdowns.md
│   ├── uploads.md
│   ├── downloads.md
│   └── session-handling.md
└── benchmarks/
    └── README.md                           # TODO stub
```

## 4a. Topic Map (lives in `SKILL.md`)

`SKILL.md` contains a compact Topic Map — the only file always in context
after invocation. The map is the agent's lookup table:

```markdown
## Topic map (read lazily — only what the scenario touches)

### By workflow (cross-surface — read the workflow FIRST, then its links)
- `workflows/custom-application-banner.md` — edit custom app in Webstation
  → open in Library → verify banner / locale / timezone / schedule

### By surface (read the README when the scenario touches this surface)
- `domain-skills/library/README.md`     — /MicroStrategyLibrary/app/...
- `domain-skills/webstation/README.md`  — .../apps/admin-modeling
- `domain-skills/bi-web/README.md`      — /MicroStrategy

### By UI mechanic (read when a step hits it)
- `interaction-skills/{cdp-attach, login, waits, dialogs, screenshots,
  tabs, iframes, dropdowns, uploads, downloads, session-handling}.md`
```

**Lookup flow:**
1. Agent reads the Topic Map in `SKILL.md`.
2. Scenario description is matched against workflow names and surface /
   mechanic keywords.
3. Agent Reads only the matched files (workflow → surface README →
   surface topic → interaction).
4. Workflow files contain explicit `Read:` lines for each linked file so
   the agent picks them up from a single read.

## 5. File Conventions

**Every topic / interaction file** under `domain-skills/` or
`interaction-skills/`:

- Opens with a one-line **purpose** statement.
- Second line (right after purpose) is a **`Related:`** line listing
  cross-links — the agent sees dependencies *before* the body.
- Body is **snippet-first**: every insight is demonstrated with a
  copy-pasteable ```bash``` or ```javascript``` block, not prose-only.
- Short **Why** / **Gotcha** lines (1–3 lines each) accompany each
  snippet to preserve intent — so edge cases can be judged later,
  not blindly followed.
- ≤ ~200 lines (see Topic Growth Rule below).
- No raw pixel coordinates. No run narration. No secrets, cookies, or
  session tokens.

### Topic growth rule (UI-heavy features)

When a topic file grows past ~200 lines, **promote it to a sub-folder of
the same name** in the same PR. The sub-folder contains:

- `README.md` — one-line purpose, `Related:` cross-links, and a **local
  topic map** listing the leaf files (mirrors the root Topic Map in
  `SKILL.md`).
- **Leaf files split by sub-panel / sub-feature**, never by concern —
  i.e. `grid-view.md`, `filter-panel.md`, `save-dialog.md`, NOT
  `selectors.md` + `flows.md`.
- Each leaf file ≤ ~200 lines, snippet-first, opens with `purpose` +
  `Related:`.
- Sibling leaf links use relative paths (`./grid-view.md`).
- The flat file is deleted when promoted — the folder `README.md`
  replaces it.

After promotion, the corresponding Topic Map entry in `SKILL.md`
points at the folder (e.g. `library/report-editor/`), and the folder's
`README.md` becomes the agent's next hop.

**Example (future growth of report-editor):**

```
domain-skills/library/report-editor/
├── README.md              # overview + local topic map
├── grid-view.md
├── design-view.md
├── filter-panel.md
├── save-dialog.md
├── subtotals.md
├── context-menu.md
└── attribute-metric-list.md
```

**Seed-time posture:** do not pre-split small files. Every topic file
seeds as a flat `.md` until its first over-cap PR triggers promotion.
Tiny flat files are cheaper than empty folders.

The same rule applies to `interaction-skills/` — e.g. `dialogs.md`
promotes to `interaction-skills/dialogs/` with per-dialog leaves once it
outgrows the cap.

**Workflow files** under `workflows/`:

- Open with a one-line **purpose** + **`Read:`** block listing every
  linked file the agent should pull in before starting.
- Body is a numbered recipe (≤ ~150 lines), each step naming the exact
  linked file(s) for details.
- Never duplicate selector / API content from surface or interaction
  files — always link. Duplication is a review blocker.

**`SKILL.md`** itself:

- ≤ ~150 lines.
- Front-matter: `name`, `description`.
- Sections: **Quick start**, **Credential contract**, **Topic Map**
  (see §4a), **Non-negotiables**, **Contribute back**.

## 6. Seeding Strategy

The skill ships pre-seeded with content derived from two sources:

**Source A — known URL shapes** (from qa-browser-test / CLAUDE.md):
- Library: `https://<host>/MicroStrategyLibrary`
- Webstation: `https://<host>/MicroStrategyLibrary/apps/admin-modeling`
- BI Web: `https://<host>/MicroStrategy`

Each surface gets a minimal `README.md` covering URL shape, entry page,
and the credential slot convention.

**Source B — existing operational knowledge** in
`knowledge/operational/`. Seed routing (each wiki article may feed both a
workflow spine and per-surface / interaction files):

| Source article | Destination file |
|---|---|
| `admin-modeling-application-url.md` | `domain-skills/webstation/application-url-pattern.md` |
| `system-status-banner-schedule...BCIN-2681.md` → recipe stitching the pieces | `workflows/custom-application-banner.md` |
| `system-status-banner-schedule...BCIN-2681.md` → editor-UI parts | `domain-skills/webstation/custom-application-banner.md` |
| `system-status-banner-schedule...BCIN-2681.md` → rendering parts | `domain-skills/library/system-status-banner.md` |
| `system-status-banner-schedule...BCIN-2681.md` → REST API parts | `domain-skills/library/api-patterns.md` |
| `system-status-banner-schedule...BCIN-2681.md` → iframe boundary | `interaction-skills/iframes.md` |
| `system-status-banner-schedule...BCIN-2681.md` → virtualized/append dropdown | `interaction-skills/dropdowns.md` |
| `system-status-banner-schedule...BCIN-2681.md` → User Comments save modal | `interaction-skills/dialogs.md` |
| `session-timeout-handling.md` | `interaction-skills/session-handling.md` |
| `report-editor-selectors.md` | `domain-skills/library/report-editor.md` |
| `prompt-file-import-datatransfer.md` | `interaction-skills/uploads.md` |
| `language-preference-requires-relogin.md` | `domain-skills/library/preferences.md` |

The `workflows/custom-application-banner.md` file stitches the split
pieces of the BCIN-2681 article into a single 5-step recipe:
1. Edit custom app in Webstation (→ `custom-application-banner.md`
   + iframe / dropdown / dialog interactions).
2. Save and capture the application ID (→ `application-url-pattern.md`).
3. Construct the Library URL and open in a new tab (→ `tabs.md`).
4. Verify banner / locale on `/app/config/<id>` (→ `system-status-banner.md`).
5. API fallback when the UI can't clear required fields
   (→ `api-patterns.md`).

Seed rules:

- **Copy content; rewrite structure minimally.** Drop the wiki
  front-matter (`type: operational`, `status: reviewed`, `source_files`,
  etc.). Keep titles, key facts, and snippets.
- **Rephrase into snippet-first shape** where prose dominates. Each
  numbered finding becomes a mini-section with its snippet.
- **Preserve evidence references.** A final "Evidence" line referencing
  the ticket (e.g., BCIN-2681) is OK; raw run IDs / cookies are not.
- **Cross-link.** Each seeded file links to siblings in both folders
  using relative paths.

Files with no existing knowledge (`cdp-attach.md`, `login.md`, `waits.md`,
`screenshots.md`, `tabs.md`, `downloads.md`, `domain-skills/bi-web/README.md`)
are created from scratch with minimum-viable snippets covering the
default flow and a clearly marked `## TODO` section for future
contributions.

## 7. Knowledge Evolution

The skill evolves in **two distinct modes**. Do not conflate them.

### 7a. Within-run learning (consumer-owned, not this skill)

While a scenario is running, new findings are valuable to the *next
scenario in the same run* but are **not merged back into
`strategy-test/`** until post-review. Propagation within a run is the
**consumer's** responsibility.

Example: `qa-browser-test` already emits
`output/qa-browser-test/<run_id>/lessons_learned.md` and
`scenario_meta_<id>.json`, and later scenarios receive those as
prompt-injected context. `strategy-test` is stateless for the lifetime
of a run — it never writes to its own folder tree mid-run.

Consumers capture raw findings however they already do; `strategy-test`
imposes no schema on this.

### 7b. Cross-run evolution (PR-based)

After a run completes (or in a dedicated post-run review), the agent
asks an **end-of-session contribution checklist**:

1. **Did I discover a new stable selector or an existing one that
   flipped?** → `domain-skills/<role>/<topic>.md` (or the matching
   leaf file if promoted).
2. **Did I work around a framework/iframe/virtualization quirk that
   `interaction-skills/` didn't cover?** → `interaction-skills/<topic>.md`.
3. **Did I stitch together a multi-surface flow that no existing
   `workflows/<name>.md` describes?** → new `workflows/<name>.md` + add
   entry to the Topic Map in `SKILL.md`.
4. **Did I find a URL pattern, private API, or request shape not
   already written down?** → `domain-skills/<role>/api-patterns.md` or
   the surface README.
5. **Did I confirm that an existing note is still correct, or find it
   stale?** → edit the file; never leave stale guidance in place.

If any answer is yes AND the finding is **durable** (not tied to this
ticket, this user, this lab env), the agent drafts a PR that:

- Adds / edits the right file(s) per §5 conventions.
- Updates `Related:` cross-links on every connected file.
- Updates the Topic Map in `SKILL.md` when a new workflow or top-level
  topic is added.
- References the source run / ticket as a one-line evidence tag at the
  bottom of the file (e.g. `Evidence: BCIN-2681 scenario-17`).
- Never commits: raw pixel coordinates, run narration, secrets,
  ticket-specific object IDs.

### 7c. Bar for a contribution

A finding is worth promoting when it meets **all** of:

- **Durable** — applies beyond the current ticket / scenario / env.
- **Non-obvious** — not derivable by reading the source article or the
  surface README.
- **Actionable** — has a concrete snippet (selector, command, payload
  shape, recipe step), not just prose.
- **Scoped** — lives clearly in one folder per the routing rules (§6);
  if it spans two, pick the primary and cross-link.

Below-the-bar findings stay in the consumer's `lessons_learned.md`.
`strategy-test` is the **curated** layer — aim for signal, not volume.

### 7d. The default stance

`SKILL.md` closes with the browser-harness rule: *"Default to
contributing."* The checklist is how "default" becomes concrete — the
agent does not decide in the abstract whether something is worth
writing down; it runs through the five prompts and promotes what
qualifies.

## 8. Runtime Behavior Summary

```
consumer ── Skill("strategy-test") ──▶ SKILL.md in context
                                         │
                                         ├─▶ playwright-cli attach --cdp=chrome
                                         │      └─▶ fallback: interaction-skills/cdp-attach.md
                                         │
                                         ├─▶ Scan Topic Map (§4a) — match scenario keywords
                                         │
                                         ├─▶ Cross-surface scenario?
                                         │      └─▶ Read workflows/<name>.md
                                         │            (spine — links to surface/interaction files)
                                         │
                                         ├─▶ Read domain-skills/<role>/README.md
                                         │      for every surface the scenario touches
                                         │      └─▶ Then role-specific topic files as needed
                                         │
                                         └─▶ Read interaction-skills/<topic>.md
                                                when a step hits that UI mechanic
```

**Escalation rules** (encoded in SKILL.md):

- Unexpected auth wall → stop, surface to user.
- Element not found after `snapshot` → screenshot + consult relevant
  interaction skill → retry once → if still failing, report blocker.
- CDP disconnect mid-run → reconnect once → on repeat failure, report.

## 9. Benchmark Hook-Up (TODO, Not in v1)

`benchmarks/README.md` is a stub that:

- Points at `lib/eval-harness/index.mjs` as the shared harness.
- Points at `skills/qa-browser-test/benchmarks/adapter.mjs` as the
  reference adapter pattern.
- Describes the eventual shape (per-role fixture cases, artifact
  checks per interaction skill) without committing to an implementation.

No code in v1. Adapter lands when the first consumer (`strategy-browser-test`)
needs it.

## 10. Risks and Mitigations

- **Seed content drifts from `knowledge/operational/`.** Accepted: the
  wiki is the source of truth at seed-time, then the skill evolves
  independently via PRs.
- **Domain skills fragment into too many files.** Guardrail: ≤ ~200 lines
  per file; when a file grows, apply the Topic Growth Rule (§5) —
  promote to a sub-folder with `README.md` as the local topic map, split
  by sub-panel / sub-feature, not by concern.
- **Consumers inline playwright-cli commands instead of deferring to
  snippets.** Mitigation: the SKILL.md "Where to look" map is the first
  thing the agent reads; a single violation is cheap to fix in review.
- **Operational wiki articles get edited in `knowledge/operational/`
  without reflecting changes into `skills/strategy-test/`.** Accepted for
  v1; a later sync tool could reconcile if drift becomes painful.

## 11. Acceptance Criteria

- [ ] `skills/strategy-test/SKILL.md` exists with front-matter, quick
      start, credential contract, **Topic Map** (§4a), non-negotiables,
      contribute-back rule.
- [ ] `workflows/custom-application-banner.md` exists with a `Read:` block,
      5-step recipe, and explicit links to every referenced file.
- [ ] `domain-skills/{library,webstation,bi-web}/README.md` each exist
      with URL shape, entry page, and cross-links.
- [ ] All eleven interaction-skills files exist; five seeded from
      operational wiki (`iframes`, `dropdowns`, `dialogs`,
      `session-handling`, `uploads`) and six from-scratch with TODO
      stubs (`cdp-attach`, `login`, `waits`, `screenshots`, `tabs`,
      `downloads`).
- [ ] All six seeded domain-skills topic files exist
      (`webstation/application-url-pattern.md`,
      `webstation/custom-application-banner.md`,
      `library/system-status-banner.md`, `library/api-patterns.md`,
      `library/report-editor.md`, `library/preferences.md`).
- [ ] Every topic / interaction file opens with `purpose` + `Related:`
      cross-links on lines 1–2 of the body.
- [ ] Workflow files do not duplicate selector or API content from their
      linked files — every detail is a link.
- [ ] All seeded content keeps its snippets and evidence reference;
      wiki-only front-matter is stripped.
- [ ] `benchmarks/README.md` exists as a TODO stub referencing
      `lib/eval-harness/` + `qa-browser-test/benchmarks/adapter.mjs`.
- [ ] A consumer can invoke `Skill({ skill: "strategy-test" })`, match a
      cross-surface scenario against the Topic Map, and follow a single
      workflow file to complete the scenario without re-reading source.
- [ ] `SKILL.md` includes the end-of-session contribution checklist
      (§7b) so post-run agents have a concrete prompt to run through.
