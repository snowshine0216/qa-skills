# What does automation_plan.md look like?

Type: prototype
Status: resolved
Blocked by:

## Question

Raise the fidelity of the Automation plan — the HITL gate artifact — by producing a cheap, concrete outline the operator can react to.

Sections to propose: selected TCs (id, title prefix, why), skips (reason), tradeoffs, Automation environment, Automation user (placeholder), object binds, local command, CI XML name, out-of-scope surfaces. Keep it short enough to approve in one halt.

The tracer TC list is [Which BCED-5250 scenarios form the Tracer suite?](07-tracer-suite-scenarios.md). Object-bind roles and schema are [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md) — the plan cites those roles; it does not duplicate GUIDs as the source of truth.

Link the prototype from this ticket. Do not author WDIO files.

## Comments

### Prototype (round 1)

Filled Tracer outline (throwaway):

- [14-automation-plan.md](../prototypes/14-automation-plan.md) — the HITL artifact
- [14-halt-plan.md](../prototypes/14-halt-plan.md) — `halt_plan.md` wrapper (`HALT_REASON:` + `PLAN_DIGEST` + inlined plan)

Stances in that draft, to react to: markdown-only (no JSON sidecar); approve-as-written (tracer TCs locked from [Which BCED-5250 scenarios form the Tracer suite?](07-tracer-suite-scenarios.md)); grouped skips; bind **roles + display names**, no GUIDs; authoring-targets section; QBT called out only on `_05` (“blocked, still author”); digest is sha256 of `automation_plan.md` bytes; CI job name omitted.

### Round 1 (agreed)

Operator: **approve** (all recommended answers).

- **Q1 A** — markdown only. No JSON sidecar. `author` parses the Selected TCs table.
- **Q2 A** — approve-as-written. Tracer five are locked. To drop/add a TC, the agent rewrites and re-halts. No edit-then-approve protocol, no `--reject-plan`.
- **Q3 B** — QBT note only where it changes the story (`_05` blocked-still-author). No flake/defect taxonomy.
- **Q4 A** — keep Authoring targets (operator-visible footprint). Tracer paths must match [How does the skill author WDIO files?](08-how-skill-authors-wdio-files.md).
- **Q5 keep all six** — grouped skips; roles + display names, no GUIDs; `halt_plan.md` inlines the plan; digest is sha256 of `automation_plan.md` UTF-8 bytes only; CI job name omitted; restore one sentence; section list is the standing schema.

## Answer

One markdown file at the run root: `automation_plan.md`. No JSON sidecar. Always halt at `plan` until `--approve-plan` matches `PLAN_DIGEST`. Worked example (throwaway): [14-automation-plan.md](../prototypes/14-automation-plan.md), halt wrapper [14-halt-plan.md](../prototypes/14-halt-plan.md).

**Operator job.** Approve-as-written. The skill writes the Tracer five from [Which BCED-5250 scenarios form the Tracer suite?](07-tracer-suite-scenarios.md). `--approve-plan` means “author these rows.” To drop or add a TC, tell the agent; it rewrites the file and re-halts (`plan-unconfirmed`, new digest). There is no edit-the-file-then-approve happy path and no `--reject-plan`. An on-disk edit that changes bytes fails the digest check and re-halts. After a matching `--approve-plan`, the run freezes those bytes; `author` / re-author read the frozen copy. Record `{ approved: true, digest, approved_at }` as [What is the halt taxonomy and resume contract?](12-halt-taxonomy.md).

**Digest.** `PLAN_DIGEST` = lowercase hex **sha256 of the UTF-8 bytes of `automation_plan.md`**, no canonicalization (do not strip a trailing newline). Not the halt wrapper. Wrapper metadata may change without invalidating.

**`halt_plan.md`.** `formatStructuredHalt` (`HALT_REASON: plan-unconfirmed`, `PHASE: plan`, `EXPECTED_INPUT: automation_plan.md`, `EXPECTED_OUTPUT: --approve-plan` matching digest, `NEXT_ACTION:` the resume command) plus an extra `PLAN_DIGEST: sha256:<hex>` line, then the inlined plan so the halt is one file to read. Dashboard still keys on `HALT_REASON:` + `NEXT_ACTION:`.

**Standing schema** (later features fill the same headings; more TC rows). Skill writes this at `plan` from `inputs` + `bind_map.json` + the QA plan. Sections in order:

1. Title + feature / suite / QA-plan pointer / awaiting `--approve-plan`
2. **Environment** — resolved Automation environment token + URL; eligible username from `--automation-user`; ineligible username from `--ineligible-user` when the QA plan required it; password is the empty CLI flag, never stored
3. **Selected TCs** — the machine extract (table below)
4. **Skips** — grouped bullets with reason (not one row per QA-plan scenario). This proving run only, not a ban on a later run
5. **Object binds** — role keys + display names copied from `bind_map.json`. **No GUIDs.** Source of truth stays the bind-map
6. **Authoring targets** — operator-visible WDIO footprint (XML, `objects.js`, `users.js`, specs, PO getters). Tracer paths must equal [How does the skill author WDIO files?](08-how-skill-authors-wdio-files.md). `author` does not parse this list for the proving run (paths stay that ticket); the bullets must not disagree
7. **Local-green command** — the `HEADLESS=1 npm run regression -- --xml=…` line with resolved `baseUrl` and eligible username
8. **CI identity** — `ConfigFile`, empty `tcList`, WDIO branch. **Not** the Jenkins job name (`ci_job` owns `--ci-job`)
9. **Tradeoffs** — why this slice (Tracer vs full plan; description-only; privilege in)
10. **Out of scope** — non-Library surfaces

**Selected TCs table** — required columns, pipe table under `## Selected TCs`. `author` parses this table (not free prose).

| Column | Contract |
|---|---|
| Prefix | `[FEATURE_NN]` with brackets (`[BCED-5250_01]` … `_05` for the tracer) |
| XML id | same without brackets (`BCED-5250_01`) — XML `<TC>` text |
| Maps | QA-plan scenario id (`scenario-01`) |
| Spec | basename only (`ItemInfo_Description.spec.js` / `ItemInfo_Description_Privilege.spec.js`) |
| User | `eligible` \| `ineligible` |
| Bind roles | comma-separated keys from [Where do object identities live in authored WDIO?](13-object-id-home-in-authored-wdio.md) |
| Why | short intent/oracle; not Playwright steps. Implementer expands `it('Prefix …')` from Prefix + Why |

Five tracer rows are the proving-run contents of that table (prototype). Full `it()` titles are not a plan column.

**QBT.** Not a column. One note in Why (or a skip bullet) only when Feature-lab status would surprise the approver — tracer: `_05` “QBT blocked (user missing); still author.” No flake vs product-defect taxonomy.

**Not in this file.** Bind GUIDs; password; CI job destination; restore protocol (one sentence: description TCs restore in `afterEach`); Spectre baselines; `users.json` / user ids.

No ADR — digest-bound approval already lives on [What is the halt taxonomy and resume contract?](12-halt-taxonomy.md); this ticket is the bytes that digest covers.
