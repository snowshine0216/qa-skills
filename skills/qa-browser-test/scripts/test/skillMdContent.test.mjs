import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const skillMd = () => readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

describe('SKILL.md (per-unit rework)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('does not instruct callers to run bin/strategy-test-run sync-findings manually', () => {
    expect(md).not.toMatch(/strategy-test-run sync-findings/)
  })

  it('Stage 5 protocol mentions mark-object-dispatched + write-object-meta', () => {
    expect(md).toMatch(/mark-object-dispatched/)
    expect(md).toMatch(/write-object-meta/)
  })

  it('mentions the per-unit container layout', () => {
    expect(md).toMatch(/objects\/<name>\/result\.json/)
    expect(md).toMatch(/scenarios\/<id>\/result\.json/)
  })

  it('does not mention spawn_history (removed)', () => {
    expect(md).not.toMatch(/spawn_history/)
  })

  it('mentions the 2026-05-04 per-unit rework changelog', () => {
    expect(md).toMatch(/2026-05-04.*per-unit rework/i)
  })
})

// Task 18 (run-dir-sharding release): SKILL.md must describe the snapshot-based
// canonical flow — canonical directories, immutable digests, the explicit
// migration verb — and must no longer instruct the orchestrator to read the
// MUTABLE root test_progress.md at approval time (the approval manifest
// publishes an immutable derived/ snapshot instead).
describe('SKILL.md canonical run artifacts (ADR 0027)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('documents the canonical directories and the explicit migration verb', () => {
    expect(md).toMatch(/test_progress\//)
    expect(md).toMatch(/objects_to_create\//)
    expect(md).toMatch(/reviews\/test-plan\//)
    expect(md).toMatch(/migrate-run-artifacts/)
    expect(md).toMatch(/archive\/run-artifact-migration\.json/)
  })

  it('documents immutable snapshots and digest-bound approval', () => {
    expect(md).toMatch(/derived\/test_progress\.<sha256>\.md/)
    expect(md).toMatch(/digest-bound/i)
    expect(md).toMatch(/snapshot_sha256/)
  })

  it('Stage 4.5 reads the immutable snapshot, not the mutable root monolith', () => {
    expect(md).toMatch(/manifest\.snapshot_path/)
    expect(md).not.toMatch(/Read `test_progress\.md` at `manifest\.test_plan_path`/)
  })

  it('documents per-shard planner waves/rewrites and the classifier aggregate-staging caveat', () => {
    expect(md).toMatch(/resumable waves/i)
    expect(md).toMatch(/scoped\s+to the failing shard/i)
    expect(md).toMatch(/aggregate\s+staging/i)
    expect(md).toMatch(/does not make it\s+untruncatable/i)
  })

  it('states there is no --force on migration', () => {
    expect(md).toMatch(/no `--force`/i)
  })
})

// Task 9 (release gate): SKILL.md must document the manifest-identity-authority release
// (A1-A3) — schema versioning with a genuine legacy freeze path, the fail-closed v2
// contract, and machine-readable blocked persistence with reopen-on-resume — so a future
// editor cannot silently delete this documentation without failing a test.
describe('SKILL.md manifest schema versioning & fail-closed v2 contract (Task 9)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('documents manifest_schema_version semantics (missing = legacy v1)', () => {
    expect(md).toMatch(/manifest_schema_version/)
    expect(md).toMatch(/absent = legacy v1/)
    expect(md).toMatch(/buildManifestLegacy/)
  })

  it('documents tagged checks (iteration vs acceptance)', () => {
    expect(md).toMatch(/check_kind:\s*'iteration'/)
    expect(md).toMatch(/'acceptance'/)
  })

  it('documents the fail-closed V2_MANIFEST_REQUIRED contract', () => {
    expect(md).toMatch(/V2_MANIFEST_REQUIRED/)
    expect(md).toMatch(/before any mutation/)
  })

  it('documents machine-readable blocked persistence + reopen-on-resume', () => {
    expect(md).toMatch(/status_reason/)
    expect(md).toMatch(/DEPENDENCY_UNMET/)
    expect(md).toMatch(/SETUP_BLOCKED/)
    expect(md).toMatch(/RETRY_EXHAUSTED/)
  })

  it('documents the quarantine file', () => {
    expect(md).toMatch(/quarantined_scenarios\.json/)
  })
})

// I2: the parallel lane must mark dispatch BEFORE/AT spawn, matching the serial contract.
//
// Why this is a correctness bug, not a style nit: `mark-scenario-dispatched` is what
// writes the `scenario_start` retry event. `generationFor` (coverage-contract/eligibilityInputs.mjs) computes the
// next generation as `attemptCount(id) + 1` from those events. A unit that HANGS never
// returns, so a mark placed on the return path never runs — attemptCount stays 0 and the
// "fresh generation" the timeout path redispatches into is the SAME generation. That
// defeats the attempts/<gen>/ fencing (both attempts write one container) and mints
// duplicate finding_ids, which Task 5's duplicate_target rule then resolves by
// suppressing BOTH copies AND the unrelated valid attempt-1 claim.
describe('SKILL.md Stage 6 parallel dispatch — dispatch is marked before spawn', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')
  const parallelSection = md.slice(
    md.indexOf('### Stage 6 Parallel Dispatch'),
    md.indexOf('### Stage 6 Preflight Warm-Up'),
  )

  it('has a parallel-dispatch section to check', () => {
    expect(parallelSection.length).toBeGreaterThan(500)
  })

  it('marks dispatch in the spawn step, not the commit-on-return step', () => {
    const spawnStep = parallelSection.slice(
      parallelSection.indexOf('**Book the attempt'),
      parallelSection.indexOf('**Commit each unit'),
    )
    // Anchored on the steps' own text, never their NUMBERS: retiring the Stage-5.5 hand-open
    // shifted every number in this list by one, and a number-keyed slice went silently EMPTY
    // — `''.match(...)` fails, but a slice that empties in the other direction passes while
    // asserting nothing. Prose anchors survive the next renumber too.
    const commitStep = parallelSection.slice(
      parallelSection.indexOf('**Commit each unit'),
      parallelSection.indexOf('**On a lane timeout'),
    )
    expect(spawnStep).toMatch(/mark-scenario-dispatched/)
    expect(commitStep).not.toMatch(/mark-scenario-dispatched/)
  })

  it('orders mark-scenario-dispatched before write-meta in the parallel lane', () => {
    expect(parallelSection.indexOf('mark-scenario-dispatched'))
      .toBeLessThan(parallelSection.indexOf('write-meta'))
  })

  it('states reset/auth -> mark (cleanup + booking) -> spawn for classic and parallel Stage 6', () => {
    const classicSection = md.slice(
      md.indexOf('### Post-Dispatch Verification (Stage 6)'),
      md.indexOf('### Stage 5 Execution Loop'),
    )
    expect(classicSection).toMatch(/reset.{0,80}auth.{0,300}mark-scenario-dispatched.{0,300}Spawn/is)
    expect(classicSection).toMatch(/manual Stage 6 mark.{0,120}(clean|stale).{0,120}book/is)
    expect(parallelSection).toMatch(/auth.{0,400}mark-scenario-dispatched.{0,200}spawn/is)
  })

  it('does not assign Stage 5 or batch screenshot cleanup to the manual Stage 6 mark', () => {
    const hygiene = md.slice(md.indexOf('## Screenshot Hygiene'))
    expect(hygiene).toMatch(/manual Stage 6 mark/i)
    expect(hygiene).toMatch(/dispatch glue.{0,80}owns stale cleanup/is)
    expect(hygiene).toMatch(/batch dispatch/i)
    expect(hygiene).toMatch(/Stage 5 dispatch/i)
    expect(hygiene).not.toMatch(/orchestrator's mark step owns stale cleanup/i)
  })

  // Without the rationale on the page the next editor reads the booking step and the commit
  // step as an arbitrary ordering and moves it back. Bind the test to the causal chain itself.
  it('says WHY the mark precedes the spawn, so the order is not re-sorted as cosmetic', () => {
    const spawnStep = parallelSection.slice(
      parallelSection.indexOf('**Book the attempt'),
      parallelSection.indexOf('**Commit each unit'),
    )
    expect(spawnStep).toMatch(/never returns/i)
    expect(spawnStep).toMatch(/attemptCount/)
    expect(spawnStep).toMatch(/same.{0,20}generation/i)
    expect(spawnStep).toMatch(/duplicate_target/)
  })
})

// Task 8 (checklist 3, batch orchestration ergonomics, fix A7): SKILL.md must document the
// prep-batch -> dispatch-batch -> commit-batch lifecycle and its five typed commit
// outcomes, and must say the single-unit three-step pattern (mark-scenario-dispatched ->
// spawn -> write-meta) remains unchanged rather than being replaced by it.
describe('SKILL.md batch lifecycle (Task 8, checklist 3)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('documents all three batch verbs', () => {
    expect(md).toMatch(/`prep-batch <runDir>`/)
    expect(md).toMatch(/`dispatch-batch <runDir>`/)
    expect(md).toMatch(/`commit-batch <runDir>`/)
  })

  it('documents the five typed commit-batch outcomes', () => {
    for (const outcome of ['committed', 'already_committed', 'missing_result', 'invalid_result', 'stale_generation']) {
      expect(md).toMatch(new RegExp(`\`${outcome}\``))
    }
  })

  it('says the single-unit three-step pattern remains for single units', () => {
    expect(md).toMatch(/three-step per-unit commit pattern\*\* documented above/i)
    expect(md).toMatch(/remains the mechanism for dispatching and committing a \*\*single\*\* unit/i)
  })

  it('documents commit-batch exit codes', () => {
    expect(md).toMatch(/best-effort/i)
    expect(md).toMatch(/never stops or rolls back/i)
  })
})

describe('cli-flags.md batch orchestration verbs (Task 8, checklist 3)', () => {
  const flags = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/reference/cli-flags.md'), 'utf8')

  it('documents all three batch verbs and the five typed outcomes', () => {
    expect(flags).toMatch(/`prep-batch <runDir>`/)
    expect(flags).toMatch(/`dispatch-batch <runDir>`/)
    expect(flags).toMatch(/`commit-batch <runDir>`/)
    for (const outcome of ['committed', 'already_committed', 'missing_result', 'invalid_result', 'stale_generation']) {
      expect(flags).toMatch(new RegExp(outcome))
    }
  })
})

// Task 9 (release gate, checklist 3, A6): SKILL.md must document the real `ensure-lanes-authed`
// I/O verb + the QA_LANE_<k>_USER/PASS contract with its LOUD serial fallback, and must no
// longer describe the retired prompt-text bash builders (buildLaneAuthBlock /
// buildEnsureLanesAuthedBlock / the laneLoginStanza silent same-account fallback) that an
// Agent-tool subagent could never reliably execute anyway.
describe('SKILL.md lane auth — ensure-lanes-authed verb + loud fallback (Task 9, checklist 3)', () => {
  const md = readFileSync(resolve(process.cwd(), 'skills/qa-browser-test/SKILL.md'), 'utf8')

  it('documents the ensure-lanes-authed verb', () => {
    expect(md).toMatch(/ensure-lanes-authed/)
  })

  it('documents the QA_LANE_<k>_USER/PASS contract', () => {
    expect(md).toMatch(/QA_LANE_<k>_USER/)
    expect(md).toMatch(/QA_LANE_<k>_PASS/)
  })

  it('documents the loud serial fallback — never a silent same-account parallel run', () => {
    expect(md).toMatch(/loud/i)
    expect(md).toMatch(/serial fallback|serial-fallback/i)
    expect(md).toMatch(/never.{0,40}silent|silent.{0,40}never/i)
  })

  it('documents one login attempt per lane and the redacted lane_auth.json output', () => {
    expect(md).toMatch(/lane_auth\.json/)
    expect(md).toMatch(/one login attempt/i)
  })

  it('no longer describes the retired prompt-text bash lane-auth builders', () => {
    expect(md).not.toMatch(/buildLaneAuthBlock/)
    expect(md).not.toMatch(/buildEnsureLanesAuthedBlock/)
  })

  it('no longer describes the silent per-lane default-account fallback', () => {
    expect(md).not.toMatch(/falls? back to (the )?(shared )?(default account|QA_LIBRARY_DEFAULT_USER)\/PASS when a lane('s| has no)/i)
  })

  // The Stage-5.5 hand-open was the last PROSE path that opened a session. It ran one step
  // BEFORE ensure-lanes-authed, the only thing that refuses an over-budget name, so a
  // long-named run got its lane browsers opened in the half-failed state before any guard
  // could see them. Retired: lane auth already opens the same sessions in code, behind
  // assertSessionNameFits. SKILL.md must not tell the orchestrator to open them by hand again.
  it('no longer tells the orchestrator to hand-open the lanes at Stage 5.5', () => {
    expect(md).not.toMatch(/buildEditorOpenCommands/)
    expect(md).not.toMatch(/buildSaveAsProbeCommands/)
  })

  // The Stage 6 preflight block still exists and is still orchestrator-run, so its session
  // must be a name the orchestrator SUPPLIES (and the builder can therefore budget-check),
  // not an env var interpolated into a browser-opening command with nothing to check.
  it('documents the preflight session name as a supplied parameter, not an env var', () => {
    const section = md.slice(md.indexOf('### Stage 6 Preflight Warm-Up'))
    expect(section).toMatch(/sessionName/)
    expect(section).toMatch(/pw_session_name/)
    // Pin the env var never being USED, not the word never appearing: the paragraph names
    // `$QA_BROWSER_PW_SESSION` on purpose, to say what it replaced. Same trap the fifth pass
    // hit banning the word `--no-headless` from a warning that exists to forbid the flag.
    expect(section).not.toMatch(/-s="\$QA_BROWSER_PW_SESSION"|\$\{QA_BROWSER_PW_SESSION/)
  })
})

// Enforce rollout: documentation must describe the now-live v3 path and keep
// shadow as the reversible comparison mode, without the retired designed gate.
describe('SKILL.md Coverage Contract v3 — enforce rollout', () => {
  const md = skillMd()
  const section = md.slice(
    md.indexOf('## Coverage Contract v3'),
    md.indexOf('## Canonical Run Artifacts'),
  )

  it('has the v3 section to check', () => {
    expect(section.length).toBeGreaterThan(500)
  })

  it('states enforce is the active Milestone-B mode', () => {
    expect(section).toMatch(/enforce.{0,40}(is|becomes).{0,20}active Milestone-B mode/i)
  })

  it('states enforce executes the frozen v3 manifest live', () => {
    expect(section).toMatch(/enforce.{0,300}(executes|dispatches).{0,120}(frozen )?v3/is)
  })

  it('removes the retired designed gate and follow-up wording', () => {
    expect(section).not.toMatch(/designed gate|follow-up increment|V3_ENFORCE_DISPATCH_GATE_MESSAGE/i)
  })

  it('names the implemented-and-tested v3 scheduling/journal/amplification/feedback modules', () => {
    for (const symbol of [
      'selectRunnableUnits',
      'propagationEventsForFailure',
      'activationEventsAfterMasterPass',
      'appendUnitEvent',
      'aggregateV3Run',
      'computeAmplificationMetrics',
      'buildFeedbackResults',
      'writeFeedbackResults',
    ]) {
      expect(section).toContain(symbol)
    }
  })
})

// SKILL.md named `buildSessionPreflightBlock()` as living in `sessionBootstrap.mjs` for two
// passes after it moved to `sessionPreflight.mjs` — the tenth pass's third shape (documented,
// never run) in its cheapest form: a reader following the prose greps a module that does not
// define the function. A path-EXISTS check does not catch this and was tried first: the cited
// module is real, it just no longer defines the function. So the assertion is on the pairing —
// every `fn()` in `path.mjs` citation must find `fn` defined in that module.
describe('SKILL.md source citations resolve', () => {
  const md = skillMd()
  const SKILL_ROOT = resolve(process.cwd(), 'skills/qa-browser-test')
  const paths = [...new Set([...md.matchAll(/`(scripts\/[A-Za-z0-9_\-/.]+\.mjs)`/g)].map((m) => m[1]))]
  // `fnName(...)` in `scripts/....mjs` — the shape the prose uses to hand a reader a builder.
  const pairs = [...md.matchAll(/`([A-Za-z_$][\w$]*)\([^`]*\)`\s+in\s+`(scripts\/[A-Za-z0-9_\-/.]+\.mjs)`/g)]
    .map((m) => ({ fn: m[1], path: m[2] }))

  it('the citation regexes still match the prose (guard against a silent empty slice)', () => {
    expect(paths.length).toBeGreaterThan(0)
    expect(pairs.length).toBeGreaterThan(0)
  })

  it('every cited scripts/**.mjs path exists', () => {
    expect(paths.filter((p) => !existsSync(resolve(SKILL_ROOT, p)))).toEqual([])
  })

  it('every cited function is defined in the module the prose names', () => {
    const wrong = pairs.filter(({ fn, path }) => {
      const abs = resolve(SKILL_ROOT, path)
      if (!existsSync(abs)) return true
      return !new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\b|(?:const|let)\\s+${fn}\\s*=`)
        .test(readFileSync(abs, 'utf8'))
    })
    expect(wrong).toEqual([])
  })
})

describe('screenshot staging and canonical-copy documentation', () => {
  const md = skillMd()
  const screenshotTopic = readFileSync(resolve(
    process.cwd(), 'skills/strategy-test/interaction-skills/screenshots.md',
  ), 'utf8')

  it.each([
    ['SKILL.md', md],
    ['strategy-test screenshot topic', screenshotTopic],
  ])('%s teaches only the pinned-owner write and orchestrator-owned exact copy', (_name, text) => {
    expect(text).toContain('--filename="<sessionOwner>/.playwright-cli/<unitId>/NNN-slug.png"')
    expect(text).toMatch(/canonical.{0,120}(scenario|object).{0,120}NNN-slug\.png/is)
    expect(text).toMatch(/orchestrator.{0,160}(mark|commit).{0,160}(clear|cleanup).{0,160}cop/is)
    expect(text).toMatch(/exact[- ]basename/i)
    expect(text).not.toMatch(/move it yourself|stage-then-`?mv|allowed-roots fallback|audit[- ]sweep recovery/i)
  })

  it.each([
    ['SKILL.md', md],
    ['strategy-test screenshot topic', screenshotTopic],
  ])('%s assigns stale cleanup to the three dispatch-glue paths', (_name, text) => {
    expect(text).toMatch(/dispatch glue.{0,80}owns stale cleanup/is)
    expect(text).toMatch(/manual Stage 6 mark/i)
    expect(text).toMatch(/batch dispatch/i)
    expect(text).toMatch(/Stage 5 dispatch/i)
    expect(text).not.toMatch(/batch preparation/i)
  })

  it('keeps SKILL.md within the Stage 3 ratchet', () => {
    expect(md.trimEnd().split('\n').length).toBeLessThanOrEqual(620)
  })
})

describe('parent runtime termination procedure documentation', () => {
  const md = skillMd()
  const cliReference = readFileSync(resolve(
    process.cwd(), 'skills/qa-browser-test/reference/cli-flags.md',
  ), 'utf8')

  it('keeps SKILL.md as a compact pointer to one authoritative procedure', () => {
    expect(md).toContain('[Parent Runtime Termination Adapter](reference/cli-flags.md#parent-runtime-termination-adapter)')
    expect((md.match(/record-runtime-binding/g) ?? [])).toHaveLength(0)
    expect((md.match(/record-runtime-termination/g) ?? [])).toHaveLength(0)
  })

  it('documents the exact parent adapter sequence and global launch fence once', () => {
    const section = cliReference.slice(cliReference.indexOf('## Parent Runtime Termination Adapter'))
    expect(section).toMatch(/spawn.{0,160}exact manifest request.{0,240}record-runtime-binding/is)
    expect(section).toMatch(/pre-spawn dispatch identity.{0,220}cancellable.{0,80}(task )?handle/is)
    expect(section).toMatch(/termination_required.{0,220}terminate.{0,160}exact native task/is)
    expect(section).toMatch(/request-runtime-termination.{0,240}record-runtime-termination/is)
    expect(section).toMatch(/re-run `?advance-dispatch-pool`?.{0,240}mark.{0,100}launch/is)
    expect(section).toMatch(/global (launch )?fence/is)
    expect(section).toMatch(/no cancellable.{0,100}fail closed/is)
  })

  it('states the behavioral trust boundary and child authorship prohibition', () => {
    const section = cliReference.slice(cliReference.indexOf('## Parent Runtime Termination Adapter'))
    expect(section).toMatch(/authored_by.{0,80}parent.{0,160}behavioral/is)
    expect(section).toMatch(/same-authority.{0,160}cryptographic proof.{0,100}out of scope/is)
    expect(section).toMatch(/children.{0,80}response-only/is)
    expect(section).toMatch(/parent verbs/is)
    expect(section).toMatch(/manual JSON/i)
  })
})
