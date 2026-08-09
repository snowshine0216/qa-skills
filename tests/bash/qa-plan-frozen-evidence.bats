#!/usr/bin/env bats

REPO_ROOT="$(git rev-parse --show-toplevel)"
RUN_SH="${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"

write_manifest_fixture() {
  local manifest="$1" feature="${2:-BCVE-6124}"
  node - "$manifest" "$feature" <<'NODE'
const { createHash } = require('node:crypto')
const { mkdirSync, writeFileSync } = require('node:fs')
const { dirname, join } = require('node:path')
const [manifestPath, feature] = process.argv.slice(2)
const source = `# ${feature}\n`
const families = Object.fromEntries([
  'jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack',
  'deep_research', 'supplemental_research', 'xf_knowledge', 'google_maps_research', 'reference_research',
].map((family) => [family, { status: 'not_applicable', reason: `${family} is outside this fixture` }]))
families.jira = { status: 'frozen', files: [{
  source_path: 'jira.md', target_path: `context/jira_issue_${feature}.md`, byte_size: Buffer.byteLength(source),
  sha256: createHash('sha256').update(source).digest('hex'),
}] }
mkdirSync(dirname(manifestPath), { recursive: true })
writeFileSync(join(dirname(manifestPath), 'jira.md'), source)
writeFileSync(manifestPath, `${JSON.stringify({
  schema_version: 1, manifest_path: manifestPath, feature_id: feature, lane: 'cutoff_clean', trial: 1,
  as_of: '2026-07-20T00:00:00.000Z', qpo_commit: 'b'.repeat(40), captured_at: '2026-08-08T13:13:32.000Z', families,
}, null, 2)}\n`)
NODE
}

@test "frozen evidence is documented without loading node" {
  run bash "${RUN_SH}" --help
  [ "$status" -eq 0 ]
  [[ "$output" == *"--frozen-evidence-manifest <absolute-path>"* ]]
}

@test "frozen evidence rejects a relative manifest path at the CLI boundary" {
  run bash "${RUN_SH}" BCVE-6124 --frozen-evidence-manifest relative.json
  [ "$status" -eq 1 ]
  [[ "$output" == *"--frozen-evidence-manifest requires an absolute path"* ]]
}

@test "frozen evidence rejects an unreadable manifest path at the CLI boundary" {
  local missing="${BATS_TEST_TMPDIR}/missing-manifest.json"
  run bash "${RUN_SH}" BCVE-6124 --frozen-evidence-manifest "$missing"
  [ "$status" -eq 1 ]
  [[ "$output" == *"is not a readable file"* ]]
}

@test "frozen evidence rejects CLI sibling discovery before a run starts" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  : > "$manifest"
  run bash "${RUN_SH}" BCVE-6124 --frozen-evidence-manifest "$manifest" --with-sibling-plans
  [ "$status" -eq 1 ]
  [[ "$output" == *"conflicts with --with-sibling-plans"* ]]
}

@test "frozen evidence rejects inherited sibling discovery before a run starts" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  : > "$manifest"
  run env FQPO_ENABLE_SIBLING_PLANS=1 bash "${RUN_SH}" BCVE-6124 --frozen-evidence-manifest "$manifest"
  [ "$status" -eq 1 ]
  [[ "$output" == *"conflicts with inherited FQPO_ENABLE_SIBLING_PLANS"* ]]
}

@test "frozen evidence rejects every incompatible live evidence option before a run starts" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  local frames="${BATS_TEST_TMPDIR}/frames"
  mkdir -p "$frames"
  : > "$manifest"
  for conflict in reuse confluence figma frames; do
    case "$conflict" in
      reuse) args=(--reuse-evidence-from latest); expected="--reuse-evidence-from" ;;
      confluence) args=(--confluence-url https://example.test/design); expected="--confluence-url" ;;
      figma) args=(--figma-url https://figma.test/file); expected="--figma-url" ;;
      frames) args=(--figma-frames-dir "$frames"); expected="--figma-frames-dir" ;;
    esac
    run bash "${RUN_SH}" BCVE-6124 --frozen-evidence-manifest "$manifest" --as-of 2026-07-20T00:00:00.000Z "${args[@]}"
    [ "$status" -eq 1 ]
    [[ "$output" == *"conflicts with ${expected}"* ]]
  done
}

@test "frozen evidence rejects a manifest bound to another feature key" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  local run_dir="${BATS_TEST_TMPDIR}/run"
  local phase_stub="${BATS_TEST_TMPDIR}/phase-stub.mjs"
  write_manifest_fixture "$manifest" BCVE-OTHER
  printf "console.log('SPAWN_MANIFEST: ignored')\n" > "$phase_stub"
  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --frozen-evidence-manifest "$manifest" --as-of 2026-07-20T00:00:00.000Z
  [ "$status" -eq 1 ]
  [[ "$output" == *"manifest feature_id BCVE-OTHER does not match ISSUE_KEY BCVE-6124"* ]]
}

@test "frozen resume revalidates the bound manifest before phase zero" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  local run_dir="${BATS_TEST_TMPDIR}/run"
  local phase_stub="${BATS_TEST_TMPDIR}/phase-stub.mjs"
  write_manifest_fixture "$manifest"
  printf "console.log('SPAWN_MANIFEST: phase-ran')\n" > "$phase_stub"
  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --frozen-evidence-manifest "$manifest" --as-of 2026-07-20T00:00:00.000Z
  [ "$status" -eq 0 ]
  [[ "$output" == *"SPAWN_MANIFEST: phase-ran"* ]]
  node -e "const fs=require('node:fs'); const p=process.argv[1]; const m=JSON.parse(fs.readFileSync(p)); m.captured_at='2026-08-08T13:13:33.000Z'; fs.writeFileSync(p, JSON.stringify(m, null, 2)+'\\n')" "$manifest"

  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --resume --dry-run
  [ "$status" -eq 1 ]
  [[ "$output" == *"FROZEN_EVIDENCE_BINDING_FAILED: frozen runtime changed"* ]]
  [[ "$output" != *"SPAWN_MANIFEST: phase-ran"* ]]
}

@test "an ordinary partial run cannot become frozen on resume" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  local run_dir="${BATS_TEST_TMPDIR}/ordinary-partial-run"
  local phase_stub="${BATS_TEST_TMPDIR}/partial-phase-stub.mjs"
  write_manifest_fixture "$manifest"
  cat > "$phase_stub" <<'NODE'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [phase, featureId, runDir] = process.argv.slice(2)
mkdirSync(runDir, { recursive: true })
writeFileSync(join(runDir, 'task.json'), `${JSON.stringify({ feature_id: featureId, current_phase: 'phase_0_runtime_setup' }, null, 2)}\n`)
writeFileSync(join(runDir, 'run.json'), `${JSON.stringify({ phase_statuses: { [phase]: 'pending_dispatch' } }, null, 2)}\n`)
console.log('SPAWN_MANIFEST: ordinary-partial')
NODE

  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"SPAWN_MANIFEST: ordinary-partial"* ]]

  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --resume --dry-run \
      --frozen-evidence-manifest "$manifest" --as-of 2026-07-20T00:00:00.000Z
  [ "$status" -eq 1 ]
  [[ "$output" == *"FROZEN_EVIDENCE_BINDING_FAILED:"* ]]
  [[ "$output" == *"ordinary"*"frozen"* ]]
  [[ "$output" != *"SPAWN_MANIFEST: ordinary-partial"* ]]
  [ ! -e "$run_dir/context/frozen_evidence_runtime.json" ]
}

@test "an externally selected ordinary run cannot be frozen without resume" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  local run_dir="${BATS_TEST_TMPDIR}/externally-selected-run"
  local phase_stub="${BATS_TEST_TMPDIR}/externally-selected-phase-stub.mjs"
  write_manifest_fixture "$manifest"
  mkdir -p "$run_dir"
  printf '{"feature_id":"BCVE-6124","current_phase":"phase_3_coverage_mapping"}\n' > "$run_dir/task.json"
  printf '{"phase_statuses":{"phase3":"completed"}}\n' > "$run_dir/run.json"
  printf "console.log('SPAWN_MANIFEST: must-not-run')\n" > "$phase_stub"

  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --dry-run \
      --frozen-evidence-manifest "$manifest" --as-of 2026-07-20T00:00:00.000Z
  [ "$status" -eq 1 ]
  [[ "$output" == *"FROZEN_EVIDENCE_BINDING_FAILED:"* ]]
  [[ "$output" == *"fresh run"* ]]
  [[ "$output" != *"SPAWN_MANIFEST: must-not-run"* ]]
  [ ! -e "$run_dir/context/frozen_evidence_runtime.json" ]
}

@test "frozen resume rejects task and run provenance drift before phase zero" {
  local manifest="${BATS_TEST_TMPDIR}/manifest.json"
  local run_dir="${BATS_TEST_TMPDIR}/frozen-partial-run"
  local phase_stub="${BATS_TEST_TMPDIR}/frozen-phase-stub.mjs"
  write_manifest_fixture "$manifest"
  printf "console.log('SPAWN_MANIFEST: frozen-partial')\n" > "$phase_stub"

  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --dry-run \
      --frozen-evidence-manifest "$manifest" --as-of 2026-07-20T00:00:00.000Z
  [ "$status" -eq 0 ]
  [[ "$output" == *"SPAWN_MANIFEST: frozen-partial"* ]]
  node -e "const fs=require('node:fs'); const p=process.argv[1]; const d=JSON.parse(fs.readFileSync(p)); d.frozen_evidence.lane='forged-lane'; fs.writeFileSync(p, JSON.stringify(d, null, 2)+'\\n')" "$run_dir/task.json"

  run env FQPO_RUN_DIR="$run_dir" FQPO_RUN_PHASE_BIN="$phase_stub" \
    bash "${RUN_SH}" BCVE-6124 --resume --dry-run
  [ "$status" -eq 1 ]
  [[ "$output" == *"FROZEN_EVIDENCE_BINDING_FAILED:"* ]]
  [[ "$output" == *"provenance"* ]]
  [[ "$output" != *"SPAWN_MANIFEST: frozen-partial"* ]]
}
