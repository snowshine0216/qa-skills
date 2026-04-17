#!/usr/bin/env bash
# generate-fixture.sh — Snapshot a completed phase 0-2 run into an eval fixture.
#
# Usage:
#   bash scripts/generate-fixture.sh <ISSUE_KEY> [--run-dir <path>]
#
# Prerequisites:
#   - Run the orchestrator through at least phase 2 first:
#       bash scripts/run.sh <ISSUE_KEY>   (Claude Code orchestrates agent spawning)
#   - Requires Node 22+ (nvm is sourced automatically)
#
# What it does:
#   1. Locates the existing run dir (output/qa-plan-orchestrator/<ISSUE_KEY>/)
#   2. Verifies phase 2 is complete (context/, task.json, run.json exist)
#   3. Copies artifacts to benchmarks/qa-plan-v2/fixtures/<ISSUE_KEY>/
#   4. Generates evidence_manifest.json with SHA256 checksums + generator_code_hash
#
# Re-running: safe to re-run. Overwrites the fixture dir with fresh content.
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"

export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

ISSUE_KEY=""
RUN_DIR_OVERRIDE=""

while [[ $# -gt 0 ]]; do
  case "${1}" in
    --run-dir) shift; RUN_DIR_OVERRIDE="${1:-}" ;;
    --help|-h)
      grep '^#' "$0" | sed 's/^# \?//'
      exit 0
      ;;
    -*)
      printf 'Unknown option: %s\n' "$1" >&2; exit 1 ;;
    *)
      if [[ -z "${ISSUE_KEY}" ]]; then ISSUE_KEY="$1"; fi ;;
  esac
  shift
done

if [[ -z "${ISSUE_KEY}" ]]; then
  printf 'Error: ISSUE_KEY is required\n' >&2
  printf 'Usage: bash scripts/generate-fixture.sh <ISSUE_KEY> [--run-dir <path>]\n' >&2
  exit 1
fi

RUN_DIR="${RUN_DIR_OVERRIDE:-${REPO_ROOT}/output/qa-plan-orchestrator/${ISSUE_KEY}}"
FIXTURE_DIR="${SKILL_ROOT}/benchmarks/qa-plan-v2/fixtures/${ISSUE_KEY}"

printf '[fixture] Issue key:   %s\n' "${ISSUE_KEY}"
printf '[fixture] Source dir:  %s\n' "${RUN_DIR}"
printf '[fixture] Fixture dir: %s\n' "${FIXTURE_DIR}"

# ─── Verify source run dir ────────────────────────────────────────────────────

if [[ ! -d "${RUN_DIR}" ]]; then
  printf 'Error: Run dir does not exist: %s\n' "${RUN_DIR}" >&2
  printf 'Run the orchestrator first: bash scripts/run.sh %s\n' "${ISSUE_KEY}" >&2
  exit 1
fi

if [[ ! -f "${RUN_DIR}/task.json" || ! -f "${RUN_DIR}/run.json" ]]; then
  printf 'Error: task.json or run.json not found in run dir.\n' >&2
  printf 'Ensure phase 2 has completed: bash scripts/run.sh %s\n' "${ISSUE_KEY}" >&2
  exit 1
fi

if [[ ! -d "${RUN_DIR}/context" ]]; then
  printf 'Error: context/ directory not found in run dir.\n' >&2
  exit 1
fi

# Check phase2 is complete via current_phase in task.json
CURRENT_PHASE="$(FIXTURE_RUN_DIR="${RUN_DIR}" node -e "try { const t = JSON.parse(require('fs').readFileSync(process.env.FIXTURE_RUN_DIR+'/task.json','utf8')); process.stdout.write(t.current_phase||''); } catch { }")"
if [[ "${CURRENT_PHASE}" != "phase_2_artifact_index" && "${CURRENT_PHASE}" != phase_3* && "${CURRENT_PHASE}" != phase_4* && "${CURRENT_PHASE}" != phase_5* && "${CURRENT_PHASE}" != phase_6* && "${CURRENT_PHASE}" != phase_7* ]]; then
  printf 'Warning: current_phase is "%s" — phase 2 may not be complete yet.\n' "${CURRENT_PHASE}" >&2
  printf 'Continuing anyway (fixture may be incomplete).\n' >&2
fi

# ─── Snapshot artifacts ───────────────────────────────────────────────────────

printf '[fixture] Snapshotting artifacts...\n'
rm -rf "${FIXTURE_DIR}"
mkdir -p "${FIXTURE_DIR}/context"

cp "${RUN_DIR}/task.json" "${FIXTURE_DIR}/task.json"
cp "${RUN_DIR}/run.json" "${FIXTURE_DIR}/run.json"

CONTEXT_COUNT=0
for f in "${RUN_DIR}/context/"*; do
  [[ -f "$f" ]] || continue
  cp "$f" "${FIXTURE_DIR}/context/"
  CONTEXT_COUNT=$((CONTEXT_COUNT + 1))
done
printf '[fixture] Copied %d context artifacts\n' "${CONTEXT_COUNT}"

# ─── Generate evidence_manifest.json ─────────────────────────────────────────

printf '[fixture] Computing SHA256 checksums and generator_code_hash...\n'

GENERATOR_VERSION="1.0.0"
GENERATED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

node - "${FIXTURE_DIR}" "${ISSUE_KEY}" "${GENERATED_AT}" "${GENERATOR_VERSION}" "${SKILL_ROOT}" <<'NODESCRIPT'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const [fixtureDir, sourceTicket, generatedAt, generatorVersion, skillRoot] = process.argv.slice(2)

function sha256file(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

// Collect all files in fixture dir (recursive)
function listFiles(dir, base = dir) {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...listFiles(fullPath, base))
    } else if (entry.name !== 'evidence_manifest.json') {
      results.push({ path: relative(base, fullPath).replace(/\\/g, '/'), fullPath })
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path))
}

const files = listFiles(fixtureDir)
const manifestFiles = files.map(({ path, fullPath }) => ({ path, sha256: sha256file(fullPath) }))

// Compute generator_code_hash from phase 0-2 source files
const SOURCE_FILES = [
  'scripts/lib/runPhase.mjs',
  'scripts/lib/runtimeEnv.mjs',
  'scripts/lib/workflowState.mjs',
  'scripts/lib/wikiHelpers.mjs',
  'scripts/lib/artifactLookup.mjs',
  'scripts/lib/contextRules.mjs',
]

const codeHash = createHash('sha256')
const hashedSourceFiles = []
for (const relPath of SOURCE_FILES) {
  const fullPath = join(skillRoot, relPath)
  try {
    codeHash.update(relPath, 'utf8')
    codeHash.update(readFileSync(fullPath))
    hashedSourceFiles.push(relPath)
  } catch {
    process.stderr.write(`[fixture] Warning: could not hash source file: ${relPath}\n`)
  }
}
const generatorCodeHash = codeHash.digest('hex')

const manifest = {
  generated_at: generatedAt,
  source_ticket: sourceTicket,
  generator_version: generatorVersion,
  generator_code_hash: generatorCodeHash,
  source_files_hashed: hashedSourceFiles,
  files: manifestFiles,
}

writeFileSync(join(fixtureDir, 'evidence_manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
process.stdout.write(`[fixture] Manifest written: ${manifestFiles.length} files, code_hash=${generatorCodeHash.slice(0, 12)}…\n`)
NODESCRIPT

printf '[fixture] Fixture ready: %s\n' "${FIXTURE_DIR}"
printf '\n'
printf 'To use this fixture in eval:\n'
printf '  npm run eval -- --case %s --dry-run   # validate fixture completeness\n' "${ISSUE_KEY}"
printf '  npm run eval -- --case %s             # full eval with live LLM\n' "${ISSUE_KEY}"
printf '\n'
printf 'To add this case to cases.json if not already present:\n'
printf '  { "feature_id": "%s", "knowledge_pack_key": "your-pack-key" }\n' "${ISSUE_KEY}"
