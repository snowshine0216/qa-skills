## Stage 2.5 Protocol — Profile Collection (Orchestrator-Driven)

Stage 2.5 emits `spawn_manifest_profiles.json` when any profile is missing fields or
conflicts with runtime values. Read `type` from the manifest:

**`type: "profile_collection"`** — for each entry in `manifest.profiles[]`:

1. Show `used_by[]` so the user sees which objects/scenarios depend on this profile.
2. For each `conflicts[]` entry, `AskUserQuestion` with three choices:
   - Use runtime value `<X>` and update registry
   - Use runtime value `<X>` for this run only
   - Keep registry value `<Y>` (ignore runtime)
3. For each field in `missing[]`, prompt once (passwords too — see Registry Secrecy Contract).
4. If `supporting_objects_prompt: true`, ask once per profile whether any existing
   datasets/attributes/filters should be recorded; repeat until blank.
5. Merge answers into the runtime profile and update the global registry at
   `manifest.registry_path` for every field not marked "this run only". Before writing
   `profiles_snapshot.json`, remove password, token, and secret values; preserve only safe
   fields and references such as `pass_env`. Spawn manifests follow the same redaction rule.
6. Call `--resume <RUN_ID>`.

If nothing to prompt (no `missing`, no `conflicts`), write the credential-free snapshot directly
and mark `completed` without emitting a manifest.

### Registry Secrecy Contract

`~/.qa-skills/qa-browser-test/profiles.json` stores test-environment credentials in plaintext
JSON (mode `0600`; parent dir mode `0700`).

- **Never commit** the registry
- **Never copy** it to shared locations
- **Never reuse** production credentials
- `environment.json` carries only a `pass_env` reference — safe to preserve alongside runs
- Keep existing masking for `profiles_snapshot.json`, environment/task JSON, object shards,
  spawn prompts/manifests, logs, and dashboard JSON responses. The plan-display exception
  below does not authorize adding passwords to reports or other artifact destinations.
  Stage 8.6 retains its separately documented existing report-data exception (see [Output](../SKILL.md#output)).
- **Authorized local plan Markdown exception:** a required Library plan displays the configured
  URL and all five lane usernames/passwords in `test_progress/header.md`, each Library shard's
  Setup, and hash-named combined snapshots under `derived/`. Resolve these values with the
  shared `lib/env.mjs` loader at the I/O boundary; pass a separate runtime-only `planAccess`
  object to renderers. Keep the persisted environment credential-free. Parsed execution data
  and review prompts replace all configured password occurrences in mutable Setup/Steps/Notes
  prose with runtime references such as `${QA_LANE_1_PASS}`, including occurrences inside
  ordinary words. Resolve references once in memory from the gitignored `.env` using the
  existing credential-loading instructions; this recovers the exact authored action.
  Equal password values in prose use the lowest matching lane; each table row retains its
  own lane reference. References are atomic and repeated projection is idempotent. Review
  them symbolically without loading credentials. Headings, section labels, unit/check IDs
  and immutable oracles stay literal. Snapshot/review hashes bind the unchanged original
  Markdown bytes. Never print or persist expanded values or copy them into findings/results.
- Canonical coverage-v2 plans support this display contract and strict header validation,
  including the existing literal access-table format. Historical slot-based plans remain
  readable under their recorded policy. Required-policy v1 keeps the planner prompt
  secret-free, then inserts the shared literal table and per-scenario Setup at the
  existing resume boundary after planner output exists, preserving authored steps,
  IDs and oracles. V3 projects machine-owned execution data without `test_progress`
  Markdown. The preparation-only sync command supports canonical coverage-v2 only.
