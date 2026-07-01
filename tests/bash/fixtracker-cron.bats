# tests/bash/fixtracker-cron.bats
setup() {
  SCRIPT="$BATS_TEST_DIRNAME/../../skills/fix-tracker/scripts/fixtracker-cron.sh"
  REPO_SCRIPT_DIR="$(cd "$BATS_TEST_DIRNAME/../../skills/fix-tracker/scripts" && pwd)"
}

@test "launchd-plist renders a plist with the sweep interval and label" {
  run bash "$SCRIPT" launchd-plist --interval 900 --script /tmp/run.sh
  [ "$status" -eq 0 ]
  [[ "$output" == *"<key>Label</key>"* ]]
  [[ "$output" == *"com.qa-skills.fix-tracker"* ]]
  [[ "$output" == *"<integer>900</integer>"* ]]
  [[ "$output" == *"/tmp/run.sh"* ]]
  [[ "$output" == *"sweep"* ]]
}

@test "unknown verb exits non-zero" {
  run bash "$SCRIPT" frobnicate
  [ "$status" -ne 0 ]
}

# F1 regression: install-cron used to `cp` only run.sh into
# ~/Library/Application Support/..., which has no sibling cli.mjs/lib/ —
# every cron-triggered sweep then fails with "Cannot find module '.../cli.mjs'".
# The plist must point at the in-repo run.sh whose sibling cli.mjs actually
# resolves. This does NOT invoke install-cron or launchctl — it only proves
# the script-path resolution the plist gets, via the same pure
# cmd_launchd_plist/launchd-plist path install-cron uses.
@test "launchd-plist points --script at the in-repo run.sh with a resolvable sibling cli.mjs" {
  real_run_sh="$REPO_SCRIPT_DIR/run.sh"
  run bash "$SCRIPT" launchd-plist --interval 900 --script "$real_run_sh"
  [ "$status" -eq 0 ]
  [[ "$output" == *"$real_run_sh"* ]]
  [ -f "$real_run_sh" ]
  script_dir="$(cd "$(dirname "$real_run_sh")" && pwd)"
  [ -f "$script_dir/cli.mjs" ]
}

# F1 regression: default --script resolution (no override) must be the in-repo
# path, not an install-dir copy. cmd_launchd_plist defaults --script to
# $SCRIPT_PATH which fixtracker-cron.sh derives from its own BASH_SOURCE — i.e.
# the repo script directory — so the emitted plist's script path's directory
# must contain cli.mjs without ever copying anything.
@test "launchd-plist default --script resolves to a directory containing cli.mjs" {
  run bash "$SCRIPT" launchd-plist --interval 900
  [ "$status" -eq 0 ]
  [[ "$output" == *"$REPO_SCRIPT_DIR/run.sh"* ]]
  [ -f "$REPO_SCRIPT_DIR/cli.mjs" ]
}
