// Strip npm's `npm_config_prefix` from the test process env so subprocess tests
// spawn scripts in the environment a real operator shell would give them
// (drift-remediation plan §3.3).
//
// Why this exists
// ---------------
// Several skill entrypoints (skills/qa-plan-orchestrator/scripts/run.sh,
// scripts/generate-fixture.sh, and the run.sh of most other skills) source nvm:
//
//     [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
//
// nvm REFUSES to load when `npm_config_prefix` is set — it prints
// "nvm is not compatible with the "npm_config_prefix" environment variable"
// and returns 11. Because that source is the final command of an `&&` list under
// `set -Eeuo pipefail`, the non-zero status propagates and the script exits 11
// before doing anything.
//
// npm exports that variable when a script is launched with `--prefix`, which is
// exactly one of this repository's two supported invocations:
//
//     npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"   # sets it
//     (cd skills/qa-plan-orchestrator && npm test)                 # does not
//
// So the SAME suites passed from the package directory and failed from the
// repository root — not because the code differed, but because the harness
// injected an environment variable no real invocation has. This normalizes it
// once, for every worker, instead of per-suite.
//
// This does not weaken any assertion: it removes harness contamination rather
// than production state. skills/strategy-knowledge/scripts/test/run-sh.test.mjs
// already did exactly this by hand for its own child env; this generalizes that
// fix so a suite cannot forget it.
delete process.env.npm_config_prefix
