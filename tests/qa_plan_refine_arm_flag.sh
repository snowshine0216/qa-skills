#!/usr/bin/env bash
set -Eeuo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_SH="${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

# Stub `node`: the --refine arm's only node call is refine.mjs. Record the flag env + args.
cat > "${TMP}/node" <<'STUB'
#!/usr/bin/env bash
printf 'ALLOW=%s\n' "${FQPO_ALLOW_PROVISIONAL_UX:-unset}"
printf 'ARGS=%s\n' "$*"
STUB
chmod +x "${TMP}/node"

# run.sh unconditionally sources nvm.sh at startup (`export NVM_DIR="$HOME/.nvm"; [ -s
# "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"`), which re-prepends the real node onto PATH
# and would shadow our `node` stub below. Point HOME at a dir with no .nvm so that source
# line is a no-op and the PATH override actually takes effect.
FAKE_HOME="${TMP}/fakehome"
mkdir -p "${FAKE_HOME}"
run_case() { PATH="${TMP}:${PATH}" HOME="${FAKE_HOME}" FQPO_RUN_DIR="${TMP}/rundir" bash "${RUN_SH}" "$@"; }
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

out1="$(run_case --refine BCIN-1234 --allow-provisional-ux)"
printf '%s\n' "${out1}" | grep -q 'ALLOW=true' || fail 'flag-after-key did not export FQPO_ALLOW_PROVISIONAL_UX'
printf '%s\n' "${out1}" | grep -q 'ARGS=.*BCIN-1234' || fail 'flag-after-key did not resolve the issue key'

out2="$(run_case --refine --allow-provisional-ux BCIN-1234)"
printf '%s\n' "${out2}" | grep -q 'ALLOW=true' || fail 'flag-before-key did not export FQPO_ALLOW_PROVISIONAL_UX'
printf '%s\n' "${out2}" | grep -q 'ARGS=.*BCIN-1234' || fail 'flag-before-key did not resolve the issue key'

out3="$(run_case --refine BCIN-1234)"
printf '%s\n' "${out3}" | grep -q 'ALLOW=unset' || fail 'no-flag case leaked FQPO_ALLOW_PROVISIONAL_UX'
printf '%s\n' "${out3}" | grep -q 'ARGS=.*BCIN-1234' || fail 'no-flag case did not resolve the issue key'

printf 'PASS: refine --allow-provisional-ux arm wiring (3 cases)\n'
