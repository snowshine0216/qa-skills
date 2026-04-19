# qa-browser-test — Creation Profiles Design

**Date:** 2026-04-19
**Skill:** `skills/qa-browser-test`
**Status:** Approved for implementation planning

## Problem

When `qa-browser-test` needs to create strategy objects (dashboards, reports,
datasets, prompts) for test execution, the Stage 6 orchestrator asks the user via
`AskUserQuestion` for environment details per object:

- Which project to create in
- Target folder path
- Which user credentials to use
- Which URL / role (library / webstation / bi_web) to create against
- Which supporting datasets or platform objects to reference

This information is not persisted cleanly: it must be re-entered on every run,
cannot vary per scenario without many repetitive prompts, and is lost when the run
directory is deleted. There is no mechanism to declare multiple creation contexts
or to match a context to a subset of scenarios.

## Goals

- Introduce a named, reusable **creation profile** that bundles project, target
  path, URL role/slot, user role/slot, credentials, and supporting objects.
- Support **multiple profiles per run**, each mappable to a subset of strategy
  objects (therefore to a subset of scenarios).
- **Prompt the user when profile fields are missing** — and save answers so the
  same prompts do not reappear on future runs.
- **Reuse across runs** via a global registry stored at a user-scoped path, with
  a per-run snapshot for reproducibility on `--resume`.
- Preserve existing URL/user slot semantics (`--library-url`, `--library-user`,
  `QA_<ROLE>_<SLOT>_*` env vars) — runtime values always win over registry values.
- Full unit + integration test coverage for every new code path, including the
  prompt-when-missing flow and registry persistence.

## Non-goals

- System-keychain integration for password storage (out of scope; may revisit if
  re-prompting becomes annoying in practice).
- Rule-based profile matching (e.g., `when: { scenarios: [...] }`). Profile
  selection is explicit per object via `creation_profile`, with a run default.
- Migrating existing in-flight runs onto the new schema. Runs started on the
  pre-profiles release continue to use per-object `AskUserQuestion` prompts if
  resumed (flag-gated; see Backwards Compatibility).

## Data model

### Global registry

Location: `~/.qa-skills/qa-browser-test/profiles.json`, file mode `0600`,
parent directory `0700`.

```json
{
  "version": 1,
  "default_profile": "admin-shared",
  "profiles": {
    "admin-shared": {
      "role": "library",
      "url_slot": "default",
      "url": "https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary",
      "user_slot": "admin",
      "username": "mstr1",
      "password": "123456",
      "project": "MicroStrategy Tutorial",
      "target_path": "/Shared Reports/BCED-4945/",
      "supporting_objects": [
        { "name": "Customer Dataset", "type": "dataset", "location": "/Public Objects/Reports/" }
      ],
      "updated_at": "2026-04-19T05:38:00Z"
    }
  }
}
```

**Field reference:**
- `role` — one of `library`, `webstation`, `bi_web`.
- `url_slot`, `user_slot` — reference the existing CLI slot system (`--library-url name=...`,
  `--library-user name=...`). Slots may or may not be declared at runtime; if declared,
  their values take precedence over the profile's `url` / `username` / `password`.
- `url`, `username`, `password` — cached values used when the corresponding slot is
  not present in runtime env vars. Passwords are stored in plaintext (see Secrets).
- `project`, `target_path` — MicroStrategy project and folder where creation happens.
- `supporting_objects[]` — platform objects (datasets, attributes, filters) that the
  strategy objects reference. Each entry is `{ name, type, location }`.
- `updated_at` — ISO-8601 timestamp; written on every save.

**Secrets:** this file is explicitly user-scoped and mode `0600`. Passwords stored
here are test-environment credentials only. The existing `environment.json` rule
("carries only the `pass_env` reference — the actual password is never written to
disk") continues to apply to the per-run `environment.json`. The global registry
is a new artifact with its own secrecy contract.

### Per-run snapshot

Location: `<runDir>/profiles_snapshot.json`. Identical shape to the registry,
scoped to profiles actually referenced by this run. Written by the orchestrator
at the end of Stage 3.5. Consumed by Stage 6. Never modified after creation (so
`--resume` is deterministic).

### `objects_to_create.json` extension

Strategy objects gain two optional fields:

```json
{
  "strategy_objects": [
    {
      "name": "QA-AttrQual-Category-Dashboard",
      "object_type": "dashboard",
      "creation_profile": "admin-shared",
      "creation_profile_overrides": {
        "target_path": "/Shared Reports/BCED-4945/custom/"
      },
      "scenarios": ["scenario-08", "scenario-10"],
      "env_info": {},
      "created": false
    }
  ]
}
```

- `creation_profile` — name of a profile in the snapshot. If omitted, falls back
  to the run's default profile.
- `creation_profile_overrides` — sparse partial override. Stage 6 produces the
  final `env_info` by shallow-merging top-level fields from the snapshot
  profile with `creation_profile_overrides`. Arrays (including
  `supporting_objects`) are **replaced** when present in the override, not
  appended.
- `env_info` remains in the schema for backward compatibility and for the legacy
  path; new code reads from the merged profile, not from `env_info`.

## Architecture

### New modules

- `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
  - Pure merge / resolve / apply-override functions.
  - Thin I/O boundary: `loadRegistry(path)`, `saveRegistry(path, data)`. All
    logic lives in pure helpers called by these two.
  - Atomic write: write to `profiles.json.tmp`, fsync, rename.
  - Permission enforcement: `chmod 0700` on parent dir, `chmod 0600` on file.
  - Corrupted-file recovery: if JSON parse fails, log a warning and treat as
    empty registry; do not overwrite the bad file (preserve for debugging).

- `skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs`
  - Pure. No file system access. Given `objects_to_create.json` contents,
    registry contents, runtime env info, and a registry path, produces:
    `{ profiles: [ { name, known, missing, conflicts, used_by } ],
       supporting_objects_prompt, snapshot_path, registry_path }`.
  - Exposes `extractProfilesNeeded`, `computeMissingFields`,
    `buildProfilesManifest` for independent unit testing.

### Changed modules

- `skills/qa-browser-test/scripts/lib/runStage.mjs`
  - Adds `collectProfiles(runDir, opts)` handler for Stage 3.5.
  - Loads registry, loads `objects_to_create.json`, runs the pure builders,
    writes `spawn_manifest_profiles.json`, exits with `SPAWN_MANIFEST: <path>`.
  - On `--resume` after Stage 3.5: expects `profiles_snapshot.json` to exist;
    errors with a clear message if missing.
  - Stage 6 handler simplified: no per-object env prompt; loads snapshot,
    merges per-object profile + overrides, emits the existing
    `spawn_manifest_objects.json` with `env_info` pre-filled.

- `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs`
  - Prompt gains one instruction: for every strategy object, fill in
    `creation_profile` with a short descriptive kebab-case name. Prefer reusing
    the same name across objects that share creation context. Use `"default"`
    if unsure.
  - Schema examples in the prompt updated to include `creation_profile` and
    (optionally) `creation_profile_overrides`.

- `skills/qa-browser-test/scripts/lib/workflowState.mjs`
  - New stage id `profile_collection` inserted between
    `dependency_classification` and `test_plan_creation`. Standard lifecycle
    (`pending` → `running` → `completed` / `skipped`).

- `skills/qa-browser-test/scripts/run.sh`
  - New flags (see CLI section below).
  - `--profiles-list` and `--profiles-delete` short-circuit before the pipeline
    starts.

- `skills/qa-browser-test/SKILL.md`
  - New Stage 3.5 section documenting the manifest contract.
  - Stage 6 section rewritten (no per-object env prompting).
  - Usage section gains a "profiles" subsection with examples.
  - Pipeline table gains row 3.5.

## Stage 3.5 — Profile Collection

### Inputs

- `<runDir>/objects_to_create.json` (Stage 3 output)
- Registry at `--profile-registry` (default `~/.qa-skills/qa-browser-test/profiles.json`)
- Runtime env info (`QA_BROWSER_ENVS_JSON` or parsed from flags)
- CLI flag overrides (`--profile`, `--profile-project`, etc.)

### Pure pipeline

1. `loadRegistry(path)` → `{ profiles, default_profile }`. Missing file → empty.
2. `extractProfilesNeeded(objectsToCreate, cliDefault, registryDefault)` (pure)
   → `Set<profile_name>`. If a strategy object's `creation_profile` is set, add
   it; otherwise add the run default. If no default exists and any object lacks
   a profile, add synthetic `"default"`.
3. `computeMissingFields(profilesNeeded, registry, runtimeEnvs, flagOverrides)`
   (pure) → per profile: `{ known: {...}, missing: [...], conflicts: [...] }`.
   - `known` is the hypothetical final merged profile assuming no prompting.
   - `missing` lists required fields (role, url_slot OR url, user_slot OR
     username+password, project, target_path) that are null/undefined.
   - `conflicts` lists fields where runtime value differs from registry value.
4. `buildProfilesManifest(...)` (pure) → JSON manifest matching the shape in
   the SKILL.md contract.

### Manifest shape (`spawn_manifest_profiles.json`)

```json
{
  "type": "profile_collection",
  "run_id": "BCED-4945",
  "snapshot_path": "<abs>/profiles_snapshot.json",
  "registry_path": "<abs>/.qa-skills/qa-browser-test/profiles.json",
  "supporting_objects_prompt": true,
  "profiles": [
    {
      "name": "admin-shared",
      "known": {
        "role": "library", "url_slot": "default",
        "url": "https://tec.labs/MicroStrategyLibrary",
        "user_slot": "admin", "username": "mstr1"
      },
      "missing": ["project", "target_path", "password"],
      "conflicts": [
        { "field": "url",
          "registry_value": "https://old.labs/MicroStrategyLibrary",
          "runtime_value": "https://new.labs/MicroStrategyLibrary" }
      ],
      "used_by": [
        { "object": "QA-AttrQual-Category-Dashboard", "scenarios": ["scenario-08"] }
      ]
    }
  ]
}
```

### Orchestrator contract

When the orchestrator reads `type: "profile_collection"`:

1. **Conflicts first.** For each `conflicts[]` entry, `AskUserQuestion` with three
   choices:
   - "Use runtime value `<X>` and update registry"
   - "Use runtime value `<X>` for this run only (do not update registry)"
   - "Keep registry value `<Y>` and ignore runtime"
2. **Missing fields.** For each profile with non-empty `missing[]`, prompt once
   per field. Password fields are prompted via the same `AskUserQuestion` path
   as other fields (a visible echo is acceptable given the user has accepted
   plaintext storage for test-only credentials); implementation is free to use
   a masked variant if one becomes available.
3. **Supporting objects.** If `supporting_objects_prompt` is true, ask per
   profile: *"Does profile `<name>` need any existing platform objects
   (datasets, attributes, filters)? Enter name + type + location; blank to
   skip; multiple allowed."*
4. **Write snapshot.** Merge answers into the known values. Write
   `<runDir>/profiles_snapshot.json`.
5. **Update registry** for any profile where the user chose "update registry"
   (conflict resolution) or added new fields from `missing`. Skip registry
   update for "this run only" choices and for profiles filled purely from
   `--profile-*` flags.
6. **Resume.** Call `bash skills/qa-browser-test/scripts/run.sh --resume <RUN_ID>`.

### `--skip-confirm` / CI behavior

Under `QA_BROWSER_SKIP_CONFIRM=true` (or `--skip-confirm`):

- Stage 3.5 auto-completes iff every profile's `missing` is empty and
  `conflicts` is empty.
- Otherwise, exit with a non-zero status and a clear error listing
  `{profile_name}.{field_name}` pairs that need values, plus guidance: populate
  the registry or pass `--profile-*` flags.

## Stage 6 (revised)

1. Load `<runDir>/profiles_snapshot.json`. Error if missing.
2. For each strategy object:
   - `profileName = obj.creation_profile ?? snapshot.default_profile ?? "default"`
   - `resolved = mergeProfile(snapshot.profiles[profileName], obj.creation_profile_overrides)`
   - Validate `resolved` has all required fields; error with a pointer to
     Stage 3.5 if not (defensive — should be unreachable).
   - Assign `obj.env_info = resolved`.
3. Emit `spawn_manifest_objects.json` as before, with `env_info` pre-filled.
4. Orchestrator no longer prompts per-object for env info. Approval prompt
   ("proceed with creating N files and M objects?") remains unchanged.

## CLI flags

Added to `scripts/run.sh`:

| Flag | Purpose |
|---|---|
| `--profile <name>` | Override the run's default profile (else `registry.default_profile`). |
| `--profile-registry <path>` | Override registry location (default `~/.qa-skills/qa-browser-test/profiles.json`). |
| `--profile-project <name>=<value>` | Set `profile[name].project` non-interactively. |
| `--profile-path <name>=<value>` | Set `profile[name].target_path`. |
| `--profile-role <name>=<role>` | `library` / `webstation` / `bi_web`. |
| `--profile-url-slot <name>=<slot>` | Link to an existing URL slot. |
| `--profile-user-slot <name>=<slot>` | Link to an existing user slot. |
| `--profile-supporting <name>=<obj_name>:<type>:<location>` | Repeatable; append supporting object. |
| `--profiles-list` | Print registry to stdout and exit. |
| `--profiles-delete <name>` | Delete a profile from the registry and exit. |

Flags are parsed by a new helper in `envParserCli.mjs` (or a sibling file
`profileCli.mjs` if that keeps the module size under 200 lines).

**Precedence at merge time (highest first):**
1. `creation_profile_overrides` on the object
2. `--profile-*` flags
3. Runtime URL/user flags (`--library-url`, `--library-user`) and matching env
   vars, when the profile's `url_slot` / `user_slot` names an existing slot
4. Registry values
5. Orchestrator prompt (for fields still missing)

## Testing strategy

### Unit tests (pure, no I/O)

- `profileRegistry.test.mjs`
  - `parseRegistry` — valid, missing, malformed-but-parseable, schema-version
    handling
  - `mergeProfile` — sparse overrides, null vs undefined, nested
    `supporting_objects` append vs replace
  - `resolveProfileForObject` — explicit profile, fallback to default,
    synthetic default when no default
  - `applyFlagOverrides` — `--profile-*` flag map application
  - `detectConflicts` — runtime URL differs from registry URL, no conflict when
    identical

- `profilesStageBuilder.test.mjs`
  - `extractProfilesNeeded` — one profile, two profiles, synthetic default,
    override via CLI flag
  - `computeMissingFields` — all known, all missing, partial, conflicts
  - `buildProfilesManifest` — full manifest shape, `used_by` aggregation,
    supporting-objects prompt flag
  - 8+ `it(...)` cases covering both orthogonal dimensions

- `depClassifierBuilder.test.mjs`
  - New assertion: prompt contains the `creation_profile` instruction and schema

### Integration tests (real temp dirs)

- `profileRegistryPersistence.test.mjs`
  - Roundtrip
  - File mode is `0600`, dir mode is `0700` after write
  - Atomic rename (inspect `.tmp` cleanup)
  - Corrupted file recovery (warn, treat as empty, preserve original)
  - Concurrent-write race (two `saveRegistry` calls serialized via rename —
    last-writer-wins, no partial writes)

- `runStageProfiles.test.mjs`
  - Stage 3.5 emits a manifest when registry is empty
  - Stage 3.5 auto-completes (no manifest, stage `completed`) when registry has
    every needed field and no conflicts
  - Conflict entries appear when runtime URL differs
  - `--skip-confirm` + complete registry → no manifest, success
  - `--skip-confirm` + incomplete registry → error with field list

- `runStageProfilesSnapshot.test.mjs`
  - After orchestrator-written snapshot + `--resume`, Stage 6 manifest contains
    correctly merged `env_info` per object
  - `creation_profile_overrides` applied on top of snapshot values

### Subprocess smoke test

- `runStage.mjs collect-profiles <runDir>` CLI entry:
  - Emits `spawn_manifest_profiles.json` at the expected path
  - Exits 0
  - `SPAWN_MANIFEST:` line printed to stdout

### Explicit scenarios (each is its own `it(...)`)

1. Profile missing entirely → manifest lists all fields in `missing`
2. Profile in registry, runtime URL differs → `conflicts[]` populated; both
   resolution choices (update/keep-for-run-only) tested
3. Multiple profiles for different scenarios → manifest has multiple entries,
   each with correct `used_by[]`, Stage 6 applies the right one per object
4. Supporting objects: 0, 1, and many → persist identically to snapshot
5. Password in `missing` → appears in manifest with `"password"`; orchestrator
   contract documents the secure-prompt requirement
6. `--profile-*` flags override registry without writing to registry
7. `--skip-confirm` + complete registry → no prompts, success
8. `--skip-confirm` + incomplete registry → error with field list
9. `--profiles-list` prints current registry; `--profiles-delete` removes a
   named profile and exits 0

## Backwards compatibility

- Existing runs (pre-Stage-3.5) on `--resume`: detect the absence of
  `profiles_snapshot.json` AND the absence of `profile_collection` in
  `task.json.stages` → fall back to legacy per-object env prompting in Stage 6.
  Print a one-line advisory: *"Legacy run detected; using per-object env
  prompts. Restart (without `--resume`) to adopt profiles."*
- New `objects_to_create.json` field `creation_profile` is optional; legacy
  Stage 3 output without it continues to work (falls back to run default).
- CLI flags are strictly additive.

## Risks

- **Password on disk.** Mitigated by user-scoped directory, `0600`, explicit
  documentation of the secrecy contract. The user has accepted this tradeoff
  for test-environment-only credentials.
- **Registry conflict across concurrent runs** on the same machine. Atomic
  rename prevents partial writes; last-writer-wins is acceptable because runs
  rarely touch the same profile concurrently. If this turns out to be a
  problem in practice, add a write lock in a follow-up.
- **Dep-classifier hallucinates too-specific profile names.** Mitigated by
  prompt guidance ("prefer reuse; use `default` if unsure") and by letting the
  user merge/rename via `--profiles-delete` + `--profile` at runtime.

## Open questions

None — all five clarifying questions resolved during brainstorming:
- Q1 persistence: global registry + per-run snapshot
- Q2 shape: named profiles + default + per-object override
- Q3 prompting: eager, new Stage 3.5
- Q4 registry: JSON at `~/.qa-skills/qa-browser-test/profiles.json`, `0600`
- Q5 secrets: store in registry (test-only credentials, user-scoped file)
