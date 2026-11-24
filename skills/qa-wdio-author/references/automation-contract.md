# Automation contract

Canonical JSON at `ledger/automation_contract.json`. Markdown
(`work/automation_plan.md`) is a human projection of that JSON. Approval attests
the contract digest, not the markdown bytes.

Generic new runs mint `wdio-author-contract/v2`; verified QPO clarification metadata can enable `wdio-author-contract/v3`. `--resume` of an unfinished
`wdio-author-contract/v1` or `v2` run continues under that version and is never upgraded in place. A successor makes its own capability decision; confirmed contracts retain their version.

ALL contract paths including `declared_changes` stay under `tests/wdio/`.

## Shared envelope

Both versions are JSON objects with:

- `version` — `wdio-author-contract/v1`, `wdio-author-contract/v2`, or `wdio-author-contract/v3`
- `repository` — GitHub `owner/name`
- `base` — existing integration branch
- `head` — `codex/<feature-lower>-<suite-slug>`
- `mode` — `refactor` when editing an existing suite, `create` when adding files
- `suite_slug` — kebab-case
- `config_path` — repo-relative WDIO XML under `tests/wdio/`
- `selected_cases` — non-empty case rows
- `spec_paths` — unique repo-relative spec files under `tests/wdio/`
- `declared_changes` — `{ path, action }` rows (`create`, `modify`, or `delete`) under `tests/wdio/`; empty when the suite already exists
- `user_roles` — non-empty `{ role, username }` rows; one role is `primary`
- `binding_requirements` — `{ key, kind }` rows; `kind` is `object_id_name` or `string_array`; empty when existing constants already identify the target
- `local_command` — `{ config_path, case_ids }` matching `config_path` and selected case ids
- `pr` — `{ repository, base, title }`
- `ci` — `{ config_file, script_path, base, head }`; `config_file` is `config_path` relative to the CI Jenkinsfile's config root (see [CI config file](#ci-config-file))

A synthetic `FEAT-SYN` FolderFilter suite is a `create` example: new spec and config files, with binding keys only when the target needs a named object or a folder-path string array. A refactor of an existing suite leaves `declared_changes` and `binding_requirements` empty.

### CI config file

There is no placement rule for the config XML. Jenkins runs `--xml=<config root>/${ConfigFile}`,
and the root depends on `ci.script_path`, so `ci.config_file` is `config_path` relative to that
root. The validator accepts any whole-segment trailing path of `config_path` (the basename or a
subfolder-relative path), and rejects empty, absolute or `..` values.

| `ci.script_path` | Config root (under `tests/wdio/`) | `config_path` → `ci.config_file` |
|---|---|---|
| `libraryTest/Jenkinsfile_web.groovy` | `specs/regression/config/` | `.../config/customapp/X.config.xml` → `customapp/X.config.xml`; `.../config/X.config.xml` → `X.config.xml` |
| `libraryTest/Jenkinsfile_web_report.groovy` | `specs/regression/config/reportEditor/` | `.../config/reportEditor/X.config.xml` → `X.config.xml` |

The stored and triggered Jenkins `ConfigFile` must equal `ci.config_file` exactly. Many
existing jobs already store subfolder values such as `aggrid/AGGrid_Drill.config.xml`.

### Pinned users

Jenkins logs in as the job's stored `Tester`. A tracked shared Jenkinsfile (Declarative
`parameters {}`) resets that stored Tester to the Jenkinsfile default every run, so a normal
build (manual Build or scheduled) runs as the default user even though the `ci_run` proving
POST passes `Tester` explicitly. BCVE-11350: the default `app` lacked the suite's privileges
and a normal build failed 14 of 15 cases.

When the primary automation user is not the `ci.script_path` Jenkinsfile's default Tester,
or the planner cannot confirm the default, `declared_changes` includes a pinned-user
constants module under `tests/wdio/constants/` and the spec's credentials helper reads it,
not `browsers.params.credentials`. The module is never a binding destination. `ci_job`
enforces the same rule against the job's stored Tester: a mismatch with a spec that still
reads the run credentials halts `ci-job-unconfirmed`. Either pin the users, or pick or
configure a job whose stored Tester is the automation user.

### Generated binding destination

When `binding_requirements` is non-empty, `declared_changes` must contain exactly one unique `create` or `modify` `.js` path beneath `tests/wdio/specs/` that is not a registered spec or any `.spec.js` file. `delete` entries and files outside that directory do not qualify. This keeps generated binding data in a spec-side module such as `objects.js`; page-object, utility, API, configuration, and shared constants files are never binding destinations. Missing or ambiguous destinations block generation before any file is written. Empty `binding_requirements` writes nothing.

## v1 cases

Each `selected_cases` row is `{ id, spec_path, purpose, objects }`. `purpose` is a non-empty string. `objects` is named objects (never 32-char hex GUIDs; empty array allowed). v1 has no `requirements`, `coverage_map`, or `procedure`.

## v2 additions

v2 adds top-level `requirements` and `coverage_map`, and extends each selected case with `modes`, `source_requirement_ids`, and `procedure`.

### Procedure

Every v2 selected case must contain a non-empty `procedure.steps` array of paired `{ action, expected }` objects. A purpose-only case, an empty steps array, or an action without an expected result fails promotion.

A v2 case carries `id`, `spec_path`, `purpose`, `objects`, `modes`
(`authoring` and/or `consumption`, or `api` alone for an API-only case; unique and non-empty), `source_requirement_ids`,
and `procedure` with exactly `preconditions`, `steps`, `cleanup`, and `oracle_refs`.
Each step has a non-empty `action` and a non-empty `expected`.

See `scripts/test/contract/fixtures/v2-actionable.json` for a complete example.

### Requirements

`requirements` is the persisted source ledger, normalized by the planner from the
whole supplied plan. See [plan input](plan-input.md) for frozen source identity,
reader guidance, optional metadata and stable source references. Source kinds are
`plan`, `qpo_sidecar`, `e2e_table`, and `operator_request`. Existing confirmed runs
retain their source adapter; `--qa-run` keeps its approved case selection.

Each requirement has `id`, `source_kind`, `title`, `priority`, `targets`
(`surface` / `mode`), and `steps` (`action` / `expected`). Persisted source
requirement ids must remain in the contract; generic normalization content and IDs remain unchanged in the contract.
The operator request may add requirements without dropping source requirements.

### Coverage map

Exactly one `coverage_map` row resolves every requirement:

| `disposition` | Required |
|---|---|
| `selected_case` | non-empty `case_ids` naming existing selected cases |
| `lower_level` | non-empty `evidence_refs` |
| `deferred` | non-empty `rationale` |
| `out_of_scope` | non-empty `rationale` |

This is the exhaustive interface. Intentional merge or compression is allowed
only through a typed disposition; silent loss is not.

## Author coverage receipt

v2 authoring also writes `work/author_coverage_receipt.json`: an action anchor
and an expected-result anchor for every procedure step, plus cleanup anchors,
all in contract-allowed files.

## v3 additions

v3 is v2 plus required top-level `clarification_sha256` (64-hex digest of the
adjacent closure `claims`). `--approve-plan` attests that digest with the
contract. For every selected-case procedure step that carries a `claim_key`
or `claim_keys` matching a source requirement step, procedure `expected` must
equal that source `expected`. Setup/cleanup procedure steps may omit
`claim_keys`.
