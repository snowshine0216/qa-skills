# What does qa-wdio-author currently extract from `qa_plan_final.md`?

Ticket: `.scratch/qpo-pr-suspicion-and-defect-refine/issues/12-what-does-qa-wdio-author-extract-from-the-qa-plan.md`
Branch: `research/qpo-wdio-plan-extract`
Authority: `skills/qa-wdio-author/` (SKILL.md, `references/`, `scripts/lib/inputs/`, analyze/planner builders), `.github/agents/qa-wdio-planner.agent.md`, plus the named scratch tickets. QPO layer constants are cited only to show what the plan file may contain; they are not a consume-side parser. Operator memory is not a source.

Terms: `qa-wdio-author`, Automation contract (`ledger/automation_contract.json` / `.draft.json`), `qa_plan_final.md`. The QPO canonical layer `EndToEnd` is not an Automation section. The skill-written HITL file `work/automation_plan.md` is the [[Automation plan]], not a section of `qa_plan_final.md`.

This ticket does not design a dedicated Automation section.

## Verdict

Today `qa-wdio-author` **mechanically** uses `qa_plan_final.md` for two things: (1) path gates — basename exactly `qa_plan_final.md`, readable regular file, ≤ 8 MiB; (2) one content detector, `privilegeHideRequiresIneligibleUser`, which fail-closes `--ineligible-user` when the file has in-scope Library P0/P1 privilege-hide. Everything else in the file is unused by parsers.

`selected_cases` / `purpose` / `objects` are filled by **free-text planner inference**. Analyze hands `qa-wdio-planner` the plan **path** plus the operator request and WDIO checkout; the agent writes the Automation contract draft. Schema then checks shape, not provenance from any named QPO heading.

`EndToEnd`, Core Functional Flows, and the Scenario Mapping Table are **unused** by `qa-wdio-author` code. They are not required, optional-parsed, or rejected. A heading named Automation on `qa_plan_final.md` would also be unused unless a consume-side parser or planner instruction fail-closed on it.

Non-Library plan rows are not mechanically dropped from `selected_cases`. The only Library-vs-other skip in code is the privilege-hide detector (Workstation / BI Web hide does not require `--ineligible-user`). Map/issue-14 “skip-with-reason” grouped Skips are not implemented in `renderAutomationPlan`.

---

## 1. Mechanical parsers vs free-text planner inference

### Mechanical (fail-closed, no LLM)

**Path only — no body parse.** `--qa-plan` is required, has no default, and must basename `qa_plan_final.md`. `test_progress.md` is rejected as a basename, not as optional evidence. `qaPlanPath.mjs` then requires a readable regular file within `OPERATOR_FILE_MAX_BYTES` (8 MiB). Missing / unreadable / oversize pack into `inputs-unconfirmed`. `latestQaPlanHint` may put the latest QPO run path into the halt placeholder; it is never stamped as `task.qa_plan`.

- `skills/qa-wdio-author/scripts/lib/inputs/qaPlanPath.mjs`
- `skills/qa-wdio-author/scripts/lib/inputs/readOperatorFile.mjs` (`OPERATOR_FILE_MAX_BYTES`)
- `skills/qa-wdio-author/scripts/lib/inputs/latestQaPlanHint.mjs`
- `skills/qa-wdio-author/scripts/lib/inputs/missingFields.mjs`
- `skills/qa-wdio-author/scripts/lib/halt/inputsHalt.mjs`
- `skills/qa-wdio-author/references/halt.md` (inputs-unconfirmed row)
- `skills/qa-wdio-author/references/stage-legend.md` / `scripts/lib/docs/stageLegendNotes.mjs` (`test_progress.md` is optional and never a halt)

**One body parser — privilege-hide.** After a valid path is stamped, `confirmInputs` reads the UTF-8 file and calls `privilegeHideRequiresIneligibleUser`. True → `--ineligible-user` is required (no default). False → a supplied `--ineligible-user` is ignored and not stamped. That is the only production function that inspects plan markdown.

Detector true when a heading or bullet is an in-scope Library P0/P1 privilege-hide candidate:

| Candidate | Source |
|---|---|
| Heading/bullet with word-boundary `scenario-26` and `<P0>`/`<P1>` or `(P0)`/`(P1)` on the same line | `privilegeHide.mjs` `isPrivilegeHideCandidate` |
| `<!-- sid: scenario-26 -->` whose nearby heading (≤ 4 non-blank lines) is P0/P1 and not skipped | same |
| Heading/bullet with P0/P1 **and** the exact title `Hide Edit Description and Rename Shortcut without manage, create, write, or folder-management rights` (live BCED-5250 Coverage Draft bullet; no `scenario-26` token required) | same + `scripts/test/inputs/fixtures/qa_plan_with_scenario-26.md` |

False when: empty/blank; only other Library P0s; `scenario-26` is P2/P3; `scenario-260`; the matching line is `skipped` / `out-of-scope` / `out of scope` / `deferred`; the hide line sits exclusively under Workstation or BI Web (unless the hide line itself names Library). Surface walk treats `Library` / `Folder Browsing` as library, `Workstation` / `BI Web` as other, `Coverage Draft` as a skip-while-walking marker.

- `skills/qa-wdio-author/scripts/lib/inputs/privilegeHide.mjs`
- `skills/qa-wdio-author/scripts/lib/inputs/confirmInputs.mjs` (`detectIneligible`)
- `skills/qa-wdio-author/scripts/test/inputs/privilegeHide.test.mjs`
- `skills/qa-wdio-author/references/halt.md`

There is no other `scripts/lib/` reader of plan headings, `<P0>`–`<P3>` rows, `Applies to:`, Pre-Requisites tables, Common Setup, Coverage Draft scenarios, `EndToEnd`, Core Functional Flows, or Scenario Mapping Table. Analyze validation (`promoteDraft` → `validateContract`) never opens `qa_plan_final.md`; it only schema-checks the draft JSON.

- `skills/qa-wdio-author/scripts/lib/analyze/promoteDraft.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/validate.mjs`

`classifyRequest` is **not** a plan parser. It classifies the **operator request** as `spec_path` / `tc` / `prose` and that kind/value is substituted into the planner task.

- `skills/qa-wdio-author/scripts/lib/analyze/classifyRequest.mjs`
- `skills/qa-wdio-author/scripts/lib/analyze/spawnPlanner.mjs` (`plannerTaskText`)

### Free-text planner inference (no fail-closed section)

Analyze, if `ledger/automation_contract.draft.json` is absent, writes `SPAWN_MANIFEST:` for `qa-wdio-planner` and exits 0. The filled task (`references/planner-task.md`) tells the agent to **read** the QA plan at `{{QA_PLAN_PATH}}` (path only; body is not inlined) together with the verbatim request and the WDIO checkout, then write exactly two JSON files: `context/source_inventory.json` (WDIO paths and TCs actually read) and `ledger/automation_contract.draft.json`. The agent file repeats: read request, QA plan, and checkout; match the Automation contract schema; leave `binding_requirements` empty when existing constants already identify the target.

The planner prompt does **not** name `EndToEnd`, Core Functional Flows, Scenario Mapping Table, Coverage Draft, privilege-hide, Library-only, or skip-with-reason. It does say the planner writes `purpose` and `objects` on each `selected_cases` row.

Draft validation is schema-only (`wdio-author-contract/v1`). Invalid draft → persist errors, retry once, then `analysis-unconfirmed`. Valid draft is promoted to `ledger/automation_contract.json`. That JSON, not `qa_plan_final.md`, is machine authority after analyze.

- `skills/qa-wdio-author/SKILL.md` (Analyze / Orchestrator loop)
- `skills/qa-wdio-author/references/planner-task.md`
- `skills/qa-wdio-author/scripts/lib/analyze/fillPlannerTask.mjs`
- `skills/qa-wdio-author/scripts/lib/analyze/buildPlannerManifest.mjs`
- `skills/qa-wdio-author/scripts/lib/analyze/driveAnalyze.mjs`
- `.github/agents/qa-wdio-planner.agent.md` (same text in `.claude/agents/qa-wdio-planner.agent.md`)
- `skills/qa-wdio-author/references/automation-contract.md`

A second free-text consumer is the **implementer** at author: `references/implementer-task.md` lists “QA plan `{{QA_PLAN_PATH}}`” under Read first. Selected cases in that prompt are already formatted from the **contract**, not re-extracted from the plan.

- `skills/qa-wdio-author/references/implementer-task.md`
- `skills/qa-wdio-author/scripts/lib/author/fillImplementerTask.mjs`
- `skills/qa-wdio-author/scripts/lib/author/driveAuthor.mjs` (`qaPlanPath: task.qa_plan`)

### Downstream stages do not re-parse `qa_plan_final.md`

`confirmPlan` loads the Automation contract, rewrites `work/automation_plan.md` via `renderAutomationPlan({ contract, task, parsed })`, and attests `--approve-plan` against the **canonical contract digest**, not the markdown bytes and not the QA plan. Bind, author helpers, local-run, and PR coverage tables read `selected_cases` from the contract.

- `skills/qa-wdio-author/scripts/lib/plan/confirmPlan.mjs`
- `skills/qa-wdio-author/scripts/lib/plan/renderAutomationPlan.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/paths.mjs` (`contractDigest`)
- `skills/qa-wdio-author/SKILL.md` (Plan: table and PR coverage from contract `purpose` and named `objects`)

Scratch issue 14 still says the skill writes `automation_plan.md` from `inputs` + `bind_map.json` + the QA plan and that `author` parses the Selected TCs table; digest = sha256 of those markdown bytes. Shipped code does not do that. Pipeline order is analyze → plan → bind (`SKILL.md`, `halt.md`). Issue 14 is cited as a prior HITL shape, not as today’s consume path.

- `.scratch/qa-wdio-author/issues/14-automation-plan-shape.md`

---

## 2. `EndToEnd` / Core Functional Flows / Scenario Mapping Table

**Unused** by `qa-wdio-author`. Not required. Not optionally parsed. Not rejected if missing.

QPO still requires the ten canonical top layers on the plan it promotes, including `EndToEnd` and `Core Functional Flows`. That is a **producer** rule. `qa-wdio-author` has no import of `CANONICAL_TOP_LAYERS` and no string match for those names except incidental fixture text.

- `skills/qa-plan-orchestrator/scripts/lib/layeringContracts/canonicalLayeringConstants.mjs` (`CANONICAL_TOP_LAYERS` — no Automation member)
- Privilege-hide fixtures nest `- EndToEnd` under `## Coverage Draft`; the detector never tests for the `EndToEnd` token (`scripts/test/inputs/fixtures/qa_plan_with_scenario-26.md`, `qa_plan_without_scenario-26.md`)

The Scenario Mapping Table is a QPO coverage-ledger artifact (`## Scenario Mapping Table`), recorded “not the plan body” for budget cut dispositions. `qa-wdio-author` does not read `coverage_ledger_*.md` / `.json`. `--qa-plan` cannot be that ledger (`basename` must be `qa_plan_final.md`).

- `CONTEXT.md` (Scenario Mapping Table / coverage ledger)
- `skills/qa-plan-orchestrator/scripts/lib/spine/coverageLedgerMapping.mjs`

QPO `EndToEnd` remains the golden-journey layer for `qa-browser-test` (`skills/qa-plan-orchestrator/references/e2e-coverage-rules.md`). It is not the consume contract for `qa-wdio-author`.

Issue 01 research treated Coverage Draft / CS / Pre-Requisites as the canonical *what* a WDIO author should read. That is a human/planner reading list, not a shipped parser.

- `.scratch/qa-wdio-author/issues/01-which-artifacts-are-load-bearing.md`
- `.scratch/qa-wdio-author/research/01-which-artifacts-are-load-bearing.md`

---

## 3. What fills `selected_cases` / `purpose` / `objects`

**Writer:** `qa-wdio-planner` into `ledger/automation_contract.draft.json`, then `promoteDraft` copies a schema-valid object to `ledger/automation_contract.json`.

**Inputs the planner is told to read** (`planner-task.md`, agent.md):

1. Verbatim operator request (`{{REQUEST_TEXT}}`) plus classified `{{REQUEST_KIND}}` / `{{REQUEST_VALUE}}` (`spec_path` | `tc` | `prose`).
2. The QA plan **file** at `{{QA_PLAN_PATH}}` (whole file, no section list).
3. The WDIO checkout at `{{CHECKOUT_ROOT}}` (conventions, matching TCs, config XML, specs, constants, page objects).

**Schema (`wdio-author-contract/v1`):** `selected_cases` is a non-empty array of objects with **exact** keys `id`, `spec_path`, `purpose`, `objects`.

| Field | Validator | Filled from (code vs inference) |
|---|---|---|
| `id` | non-empty string | Planner. May echo a TC from the operator request (`classifyRequest` `tc`) or from matching WDIO XML/specs. **Not** required to equal a `scenario-NN` id. Fixtures: `TC81200_1`, `TC90001_1`. |
| `spec_path` | repo-relative under `tests/wdio/`, listed in `spec_paths` | Planner from the WDIO checkout / request `spec_path`. |
| `purpose` | non-empty string | **Planner writes it** (`planner-task.md` last sentence). Not copied from a plan heading. Examples: `keep report SQL View coverage`, `add folder-filter suite`. |
| `objects` | array of non-empty strings; 32-hex GUIDs forbidden; empty array allowed | **Planner writes it**. Named objects, never bind GUIDs. Bind identities arrive later via `--bind-map` when `binding_requirements` is non-empty. |

Forbidden on a case row: extra keys such as `username`. `local_command.case_ids` must equal the selected ids. Analyze does **not** check that `purpose` quotes a plan scenario title or that `objects` appear in Pre-Requisites.

- `skills/qa-wdio-author/references/automation-contract.md`
- `skills/qa-wdio-author/references/planner-task.md`
- `skills/qa-wdio-author/scripts/lib/contract/schema.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/validateIdentity.mjs` (`selectedCaseErrors`)
- `skills/qa-wdio-author/scripts/test/contract/validate.test.mjs`
- `skills/qa-wdio-author/scripts/test/contract/fixtures/tc-shape.json`
- `skills/qa-wdio-author/scripts/test/contract/fixtures/prose-shape.json`

**Projection after analyze:** `renderAutomationPlan` prints `| id | purpose | objects | spec_path |` from the contract. PR coverage uses the same three cells. Author implementer prompt lists `id | purpose | objects | spec_path` from the contract. SKILL.md: “Plan table and PR coverage come from contract `purpose` and named `objects`.”

Issue 14’s Selected TCs columns (Prefix, XML id, Maps `scenario-01`, Spec basename, User eligible/ineligible, Bind roles, Why) are **not** Automation contract keys and are **not** parsed from `qa_plan_final.md`.

---

## 4. What a dedicated Automation section would have to carry to become load-bearing

Facts about today’s consume path (not a section design):

**Load-bearing from `qa_plan_final.md` today**

1. Existence + basename `qa_plan_final.md` + readable + ≤ 8 MiB → else `inputs-unconfirmed`.
2. Privilege-hide Library P0/P1 detector → else `--ineligible-user` is not required.

**Not load-bearing:** any named heading, including QPO `EndToEnd` / Core Functional Flows, Coverage Draft, Pre-Requisites, Out of Scope, or a new Automation heading. Adding prose to `qa_plan_final.md` does not change parsers. The planner *may* read it because it is told to read the whole file; schema will still accept a draft that ignored that prose, and will still accept a draft that invented `selected_cases` from the request + checkout alone, as long as keys validate.

**Where machine authority actually sits after analyze:** Automation contract `selected_cases` (`id`, `spec_path`, `purpose`, `objects`) plus `spec_paths`, `declared_changes`, `user_roles`, `binding_requirements`, `local_command`, `pr`, `ci`. `work/automation_plan.md` is a human projection of that JSON. `--approve-plan` digests the JSON.

**Consume-side fail-closed vs optional prose.** Today the only fail-closed *content* check on `qa_plan_final.md` is privilege-hide. Analyze fail-closed is “draft failed `validateContract` after two attempts,” which does not mention plan sections. Author fail-closed is `evaluateAuthorCompletion` against **contract-declared** paths. For a dedicated Automation section on `qa_plan_final.md` to be load-bearing rather than optional prose, some consume-side step would have to halt or fail when that section is missing, unparseable, or disagrees with `selected_cases`. No such step exists. QPO adding the heading to `CANONICAL_TOP_LAYERS` would make **QPO** require it; it would not make `qa-wdio-author` read it.

**Do not confuse artifacts**

| Artifact | Role today |
|---|---|
| QPO `qa_plan_final.md` | Required `--qa-plan` file; privilege-hide detector; planner/implementer free-text source |
| QPO canonical `EndToEnd` | QE golden journeys; unused by `qa-wdio-author` parsers |
| Skill `work/automation_plan.md` | HITL projection of the Automation contract |
| `ledger/automation_contract.json` | Machine authority for plan approval, bind, author, local, PR, CI |

CONTEXT.md still describes the Automation plan as digest-bound markdown bytes with grouped skips. Shipped `SKILL.md` / `halt.md` / `confirmPlan.mjs` attest the contract digest. That glossary drift does not add a QPO Automation section.

---

## 5. Library-only skip behavior for non-Library plan rows

**Map / prior tickets (policy, not shipped extractors).** Destination: Library WDIO only; other surfaces in the QA plan are skip-with-reason in the Automation plan. Issue 01: P3 Workstation / iOS / Android / BI Web are skip-with-reason, not WDIO TCs. Issue 07 tracer: non-Library not in the proving-run slice. Issue 14 standing schema: a **Skips** section of grouped bullets.

- `.scratch/qa-wdio-author/map.md` (Library WDIO only / skip-with-reason)
- `.scratch/qa-wdio-author/issues/01-which-artifacts-are-load-bearing.md`
- `.scratch/qa-wdio-author/issues/07-tracer-suite-scenarios.md`
- `.scratch/qa-wdio-author/issues/14-automation-plan-shape.md`

**Shipped code**

1. **Privilege-hide only.** `classifySurface` / `allowsLibraryPrivilege`: a P0/P1 hide exclusively under Workstation or BI Web does **not** require `--ineligible-user`. A hide line that itself names Library still does. This does not add or omit `selected_cases` rows.
2. **No Skips extractor.** `skills/qa-wdio-author` has no `Skips`, `skip-with-reason`, or `non-Library` production strings. `renderAutomationPlan` `## Out of scope` is the fixed sentence `This skill does not create objects or users.` It does not list Workstation / BI Web / iOS / Android / History List plan rows.
3. **Planner is not instructed to skip non-Library rows.** `planner-task.md` and `qa-wdio-planner.agent.md` never say Library-only. A draft that selected Workstation TCs would pass analyze if schema-valid.
4. **Identity, not a row filter.** SKILL.md / CONTEXT.md: the skill authors **Library** WDIO. Stage-legend inputs: Library environment. That does not parse `Applies to:` or drop non-Library Coverage Draft bullets.

So: non-Library plan rows are ignored by parsers (not selected, not skipped-with-reason). Whether they appear in `selected_cases` is planner inference. The HITL Automation plan does not currently record those skips.

---

## Consume path (what actually reads the file)

```
CLI --qa-plan
  → qaPlanBasenameError / qaPlanPathErrors          (basename, file, size)
  → confirmInputs stamps task.qa_plan
  → privilegeHideRequiresIneligibleUser(body)       (only content parse)
  → driveAnalyze spawnPlanner
       fillPlannerTask substitutes {{QA_PLAN_PATH}}
       qa-wdio-planner Read tool on that path       (free text)
       writes automation_contract.draft.json
  → promoteDraft / validateContract                 (JSON only)
  → confirmPlan renderAutomationPlan                (contract only)
  → author fillImplementerTask still names QA plan  (free text again)
```

Ignored as inputs: `test_progress.md`, QBT shards / `environment.json`, QPO `objects_to_create.json`, coverage ledger, Scenario Mapping Table, QPO `EndToEnd` as a required layer, any Automation heading that is not mechanically consumed.

---

## Files cited

- `skills/qa-wdio-author/SKILL.md`
- `skills/qa-wdio-author/references/automation-contract.md`
- `skills/qa-wdio-author/references/planner-task.md`
- `skills/qa-wdio-author/references/implementer-task.md`
- `skills/qa-wdio-author/references/halt.md`
- `skills/qa-wdio-author/references/stage-legend.md`
- `skills/qa-wdio-author/scripts/lib/inputs/{qaPlanPath,confirmInputs,privilegeHide,missingFields,latestQaPlanHint,readOperatorFile}.mjs`
- `skills/qa-wdio-author/scripts/lib/analyze/{fillPlannerTask,buildPlannerManifest,spawnPlanner,driveAnalyze,classifyRequest,promoteDraft}.mjs`
- `skills/qa-wdio-author/scripts/lib/plan/{confirmPlan,renderAutomationPlan}.mjs`
- `skills/qa-wdio-author/scripts/lib/contract/{schema,validate,validateIdentity,paths}.mjs`
- `.github/agents/qa-wdio-planner.agent.md`
- `.scratch/qa-wdio-author/issues/01-which-artifacts-are-load-bearing.md`
- `.scratch/qa-wdio-author/issues/14-automation-plan-shape.md`
- `skills/qa-plan-orchestrator/scripts/lib/layeringContracts/canonicalLayeringConstants.mjs`
