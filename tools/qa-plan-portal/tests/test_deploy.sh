#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY="$HERE/../deploy.sh"
fail() { echo "FAIL: $1" >&2; exit 1; }

out="$(DEPLOY_DRY_RUN=1 SSH_HOST=admin@10.23.38.9 REMOTE_APP_DIR=/home/admin/qa-plan-portal \
      PLAN_REMOTE_DIR=/home/admin/qa-plan bash "$DEPLOY")"
echo "$out" | grep -q "rsync" || fail "no rsync step: $out"
echo "$out" | grep -q "mkdir -p /home/admin/qa-plan-portal/server" || fail "no remote mkdir step: $out"
echo "$out" | grep -q "qa-plan-portal/lib/" || fail "lib/ not synced (portal.py imports manifest from lib): $out"
echo "$out" | grep -q "_xmind_archive" || fail "no xmind archive step: $out"
echo "$out" | grep -q "qa-plan-portal" || fail "no service reference: $out"

# With SSHPASS set, rsync must use sshpass as its ssh transport (-e 'sshpass -e ssh …'),
# not wrap rsync itself (sshpass can't feed the password to rsync's grandchild ssh).
pout="$(SSHPASS=x DEPLOY_DRY_RUN=1 SSH_HOST=admin@10.23.38.9 \
       REMOTE_APP_DIR=/home/admin/qa-plan-portal PLAN_REMOTE_DIR=/home/admin/qa-plan \
       bash "$DEPLOY")"
echo "$pout" | grep -q -- "-e 'sshpass -e ssh" || fail "rsync not using sshpass ssh transport: $pout"

echo "PASS test_deploy.sh"
