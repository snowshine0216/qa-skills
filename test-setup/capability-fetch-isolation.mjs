// Structural guard (Task 4, docs/2026-07-17-capability-evidence-acquisition/
// plan.md): the capability-fetch lane (resolveCapabilityFetchExecFile /
// resolveCapabilityFetchConfluenceConfig in
// skills/qa-plan-orchestrator/scripts/lib/ensureCapabilityEvidence.mjs) is ON
// by default as of Task 4 — a `required` decision with no local article now
// spawns a REAL subprocess and reads REAL Confluence credentials
// (~/.confluence-cli/config.json) unless a caller explicitly opts out via
// FQPO_ENABLE_CAPABILITY_FETCH (0 | false | no | off | n | "", case-insensitive
// and trimmed; an unrecognized value throws rather than defaulting to live).
//
// This is the exact same hazard test-setup/parity-map-isolation.mjs already
// guards against for the committed parity-map shards: any test that reaches
// the decision gate and forgets to opt out inherits live behavior the moment
// it touches process.env — a subprocess test that spreads `...process.env`
// when spawning the real CLI, or an in-process call to runRefine (which reads
// process.env directly, never an injected param). Defaulting it off HERE,
// once, for every vitest worker, closes that gap for every suite that doesn't
// explicitly build its own disjoint env object.
//
// TWO categories this file deliberately does NOT protect — both carry their
// own explicit '0' instead, and neither can rely on this file:
//
//   1. Callers that construct a brand-new env object without spreading
//      process.env (scripts/test/runPhase2_5.test.mjs's env() helper) — they
//      pass a plain object straight to runPhase2_5()/ensureCapabilityEvidence()
//      in-process, which never reads process.env for this flag.
//   2. Anything that does not run under vitest AT ALL. The
//      phase2_5-integration eval is the live example: `npm run
//      eval:phase2_5-integration` runs run-eval.mjs under plain `node`, so no
//      vitest setup file is ever loaded and this default never applies.
//      buildEnv()'s own forced '0' (+ assertCapabilityFetchDisabled) is that
//      eval's ONLY backstop — see its README.
//
// The `=== undefined` check below intentionally does not normalize other
// values: an already-set flag is honored as-is, and the resolver's own
// fail-safe predicate (ensureCapabilityEvidence.mjs) is what makes that safe —
// '' and every off-synonym DISABLE, and an unrecognized value throws rather
// than resolving to live. So a stray `FQPO_ENABLE_CAPABILITY_FETCH=` in .env
// (dotenv yields '') stays disabled here rather than defeating both layers,
// which is exactly what an earlier revision of this pair got wrong.
if (process.env.FQPO_ENABLE_CAPABILITY_FETCH === undefined) {
  process.env.FQPO_ENABLE_CAPABILITY_FETCH = '0'
}
