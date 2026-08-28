# Automation contract

Schema version `wdio-author-contract/v1`.

The planner writes `ledger/automation_contract.draft.json` as a JSON object with exactly these top-level keys:

- `version` — `wdio-author-contract/v1`
- `repository` — GitHub `owner/name`
- `base` — existing integration branch
- `head` — `codex/<feature-lower>-<suite-slug>`
- `mode` — `refactor` when editing an existing suite, `create` when adding files
- `suite_slug` — kebab-case
- `config_path` — repo-relative WDIO XML under `tests/wdio/`
- `selected_cases` — non-empty `{ id, spec_path, purpose, objects }` rows; `purpose` is a non-empty string; `objects` is named objects (never 32-char hex GUIDs; empty array allowed)
- `spec_paths` — unique repo-relative spec files under `tests/wdio/`
- `declared_changes` — `{ path, action }` rows (`create`, `modify`, or `delete`) under `tests/wdio/`; empty when the suite already exists
- `user_roles` — non-empty `{ role, username }` rows; one role is `primary`
- `binding_requirements` — `{ key, kind }` rows; `kind` is `object_id_name` or `string_array`; empty when existing constants already identify the target
- `local_command` — `{ config_path, case_ids }` matching `config_path` and selected case ids
- `pr` — `{ repository, base, title }`
- `ci` — `{ config_file, script_path, base, head }`

ALL contract paths including `declared_changes` stay under `tests/wdio/`.

A synthetic `FEAT-SYN` FolderFilter suite is a `create` example: new spec and config files, with binding keys only when the target needs a named object or a folder-path string array. A refactor of an existing suite leaves `declared_changes` and `binding_requirements` empty.
