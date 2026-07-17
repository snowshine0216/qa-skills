// Mirrors a production guarantee: run.sh sources the parsed env exports (its
// mktemp/trap block) into the orchestrator's process env BEFORE any runStage
// dispatch, so by the time a manifest is built the browser credentials are always
// present. Subprocess tests inherit this through process.env.
//
// Without this, every test that reaches a Stage 5/6 dispatch would trip
// manifestPreflight's assert — not because dispatch is broken, but because the
// harness never stood in for run.sh. These are placeholders: nothing in the suite
// logs in, and a test that needs specific values sets them itself (respected here).
//
// This does NOT weaken the check. The assert is covered directly by
// scripts/test/manifestPreflight.test.mjs, and scripts/test/runStageDispatchPreflight.test.mjs
// deletes these vars to prove runStage itself refuses to dispatch without them.
if (!process.env.QA_LIBRARY_DEFAULT_USER) process.env.QA_LIBRARY_DEFAULT_USER = 'test-user-placeholder'
if (!process.env.QA_LIBRARY_DEFAULT_PASS) process.env.QA_LIBRARY_DEFAULT_PASS = 'test-pass-placeholder'
