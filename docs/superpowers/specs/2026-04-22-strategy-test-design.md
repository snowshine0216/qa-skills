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

2. Reads the relevant `domain-skills/<role>/README.md` before any
   scenario-specific action.

3. Reads `interaction-skills/<topic>.md` when a step touches a known UI
   mechanic (login, waits, dialogs, iframes, dropdowns, uploads,
   session-handling).

4. Uses the slot-based credential convention from qa-browser-test:
   - `QA_<ROLE>_<SLOT>_URL` / `_USER` / `_PASS` where `<ROLE>` ∈
     `LIBRARY` / `WEBSTATION` / `BI`.
   - The skill never prompts for or persists credentials.

5. Contributes learnings back via PR (see §7).

## 4. Directory Layout

```
skills/strategy-test/
├── SKILL.md
├── domain-skills/
│   ├── library/
│   │   ├── README.md
│   │   ├── system-status-banner.md
│   │   ├── report-editor.md
│   │   ├── api-patterns.md
│   │   └── preferences.md
│   ├── webstation/
│   │   ├── README.md
│   │   ├── admin-modeling.md
│   │   └── application-url-pattern.md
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
    └── README.md                         # TODO stub
```

## 5. File Conventions

Every markdown file under `domain-skills/` or `interaction-skills/`:

- Opens with a one-line **purpose** statement.
- Body is **snippet-first**: every insight is demonstrated with a
  copy-pasteable ```bash``` or ```javascript``` block, not prose-only.
- Short **Why** / **Gotcha** lines accompany each snippet to preserve
  intent (so edge cases can be judged later, not blindly followed).
- ≤ ~200 lines. Split if it grows.
- No raw pixel coordinates. No run narration. No secrets, cookies, or
  session tokens.

`SKILL.md` itself is:

- ≤ ~150 lines.
- Front-matter: `name`, `description`.
- Sections: **Quick start**, **Credential contract**, **Where to look**
  (map of domain + interaction files), **Non-negotiables**, **Contribute
  back**.

## 6. Seeding Strategy

The skill ships pre-seeded with content derived from two sources:

**Source A — known URL shapes** (from qa-browser-test / CLAUDE.md):
- Library: `https://<host>/MicroStrategyLibrary`
- Webstation: `https://<host>/MicroStrategyLibrary/apps/admin-modeling`
- BI Web: `https://<host>/MicroStrategy`

Each surface gets a minimal `README.md` covering URL shape, entry page,
and the credential slot convention.

**Source B — existing operational knowledge** in
`knowledge/operational/`. Seed routing:

| Source article | Destination file |
|---|---|
| `admin-modeling-application-url.md` | `domain-skills/webstation/application-url-pattern.md` |
| `system-status-banner-schedule...BCIN-2681.md` → editor-UI parts | `domain-skills/webstation/admin-modeling.md` |
| `system-status-banner-schedule...BCIN-2681.md` → rendering parts | `domain-skills/library/system-status-banner.md` |
| `system-status-banner-schedule...BCIN-2681.md` → REST API parts | `domain-skills/library/api-patterns.md` |
| `system-status-banner-schedule...BCIN-2681.md` → iframe boundary | `interaction-skills/iframes.md` |
| `system-status-banner-schedule...BCIN-2681.md` → virtualized/append dropdown | `interaction-skills/dropdowns.md` |
| `system-status-banner-schedule...BCIN-2681.md` → User Comments save modal | `interaction-skills/dialogs.md` |
| `session-timeout-handling.md` | `interaction-skills/session-handling.md` |
| `report-editor-selectors.md` | `domain-skills/library/report-editor.md` |
| `prompt-file-import-datatransfer.md` | `interaction-skills/uploads.md` |
| `language-preference-requires-relogin.md` | `domain-skills/library/preferences.md` |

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

## 7. Contribution Loop

After a session, the agent reviews what was non-obvious and files a PR
to the right folder:

- **Surface-specific learning** (a new selector, a URL variant, an
  iframe quirk) → `domain-skills/<role>/<topic>.md`.
- **Cross-surface UI mechanic** → `interaction-skills/<topic>.md`.

Each contribution:

- Uses snippet-first shape (`bash` or `javascript` code block).
- Includes a short **Why** line so edge cases can be judged later.
- Never contains raw pixel coordinates, run narration, or secrets.

`SKILL.md` closes with this rule, mirroring browser-harness: *"Default to
contributing."*

## 8. Runtime Behavior Summary

```
consumer ── Skill("strategy-test") ──▶ SKILL.md in context
                                         │
                                         ├─▶ playwright-cli attach --cdp=chrome
                                         │      └─▶ fallback: interaction-skills/cdp-attach.md
                                         │
                                         ├─▶ Read domain-skills/<role>/README.md
                                         │      (and role-specific topic files)
                                         │
                                         └─▶ When hitting a UI mechanic:
                                                Read interaction-skills/<topic>.md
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
  per file; when a file grows, split by sub-topic (not by scenario).
- **Consumers inline playwright-cli commands instead of deferring to
  snippets.** Mitigation: the SKILL.md "Where to look" map is the first
  thing the agent reads; a single violation is cheap to fix in review.
- **Operational wiki articles get edited in `knowledge/operational/`
  without reflecting changes into `skills/strategy-test/`.** Accepted for
  v1; a later sync tool could reconcile if drift becomes painful.

## 11. Acceptance Criteria

- [ ] `skills/strategy-test/SKILL.md` exists with front-matter, quick
      start, credential contract, where-to-look map, contribute-back rule.
- [ ] `domain-skills/{library,webstation,bi-web}/README.md` each exist
      with URL shape, entry page, and cross-links.
- [ ] All eleven interaction-skills files exist; five seeded from
      operational wiki (`iframes`, `dropdowns`, `dialogs`,
      `session-handling`, `uploads`) and six from-scratch with TODO
      stubs (`cdp-attach`, `login`, `waits`, `screenshots`, `tabs`,
      `downloads`).
- [ ] All six seeded domain-skills topic files exist
      (`webstation/application-url-pattern.md`,
      `webstation/admin-modeling.md`,
      `library/system-status-banner.md`, `library/api-patterns.md`,
      `library/report-editor.md`, `library/preferences.md`).
- [ ] All seeded content keeps its snippets and evidence reference;
      wiki-only front-matter is stripped.
- [ ] `benchmarks/README.md` exists as a TODO stub referencing
      `lib/eval-harness/` + `qa-browser-test/benchmarks/adapter.mjs`.
- [ ] A consumer can invoke `Skill({ skill: "strategy-test" })` and
      follow the snippets to attach, log in, and navigate each surface
      without reading source code.
