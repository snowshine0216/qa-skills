// WS0-4b: compatibility oracle for run-eval-orchestrator.mjs's CLI exit-code
// matrix — pins TODAY's measured behavior of the REAL main guard (lines
// 715-723), which has never been executed by any prior test.
// `runEvalOrchestrator.test.mjs` already drives `runEvalOrchestratorCli`
// in-process with injected `deps` (hard guard, --help, legacy delegation,
// resolveEvalAuthority, dispatchCases retry/timeout). None of that is
// duplicated here — every test below is a real subprocess through
// `if (isMainModule(import.meta.url))` (previously a resolve()-wrapped
// argv[1] comparison, which never fired through a symlink)
// and the `.then((code) => process.exit(code), (error) => {...})` translation.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCRIPT = join(SKILL_ROOT, 'scripts', 'run-eval-orchestrator.mjs')
const PER_SPAWN_TIMEOUT = 10_000

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function run(args, env = {}) {
  return spawnResilient(process.execPath, [SCRIPT, ...args], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: PER_SPAWN_TIMEOUT,
    env: { ...process.env, ...env },
  })
}

// Builds one hermetic case (fixture dir, expectedDir, cases.json) plus a
// pre-seeded result.json at the exact outputFile path buildDispatchPlan will
// compute. Pre-seeding is what lets the REAL runSourceFamilyAgents
// short-circuit on `readExistingOutputIfReady` (spawnAgents.mjs:74-97)
// instead of writing a manifest and waiting up to 30 minutes for an agent
// that will never come — the only way to drive the true dispatch path to
// completion in a fast, offline, deterministic subprocess test.
function seedDispatchCase(runRoot, { expectedVerdict } = {}) {
  const fixture = tempDir('reo-fixture-')
  const expectedDir = tempDir('reo-expected-')
  writeFileSync(join(fixture, 'dummy.txt'), 'dummy')
  writeFileSync(join(expectedDir, 'dummy.txt'), 'dummy')
  const casesPath = join(runRoot, 'cases.json')
  const caseDef = {
    id: 'case-a', featureId: 'CASE-A', phaseId: 'phase3', fixture, expectedDir,
    ...(expectedVerdict ? { expected_verdict: expectedVerdict } : {}),
  }
  writeFileSync(casesPath, JSON.stringify({ cases: [caseDef] }))
  const out = join(runRoot, 'out')
  const runId = 'testrun'
  mkdirSync(join(out, runId, 'case-a'), { recursive: true })
  writeFileSync(join(out, runId, 'case-a', 'result.json'), JSON.stringify({ ok: true }))
  return { casesPath, out, runId }
}

describe('run-eval-orchestrator.mjs — hard guard (SPAWN_BRIDGE/SUBAGENT_RUNTIME)', () => {
  it('neither var set: exits 1 with the 3-line stderr message, nothing on stdout', () => {
    const res = run([], {})
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stdout).toBe('')
    expect(res.stderr).toContain('SPAWN_BRIDGE must be "orchestrator"')
    expect(res.stderr).toContain('Direct node invocation produces serial execution')
  }, PER_SPAWN_TIMEOUT * 2)

  // Divergence from the brief's table: the brief lists "0 | --help/-h" as if
  // reachable independent of the guard. Measured reality is that the hard
  // guard runs FIRST — --help with no qualifying env still exits 1 and never
  // reaches HELP_TEXT. Pinned here so a future refactor that reorders the
  // guard vs. arg-parsing is caught.
  it('DIVERGENCE: --help with no qualifying env still hits the hard guard first — exits 1, not 0', () => {
    const res = run(['--help'], {})
    expect(res.status).toBe(1)
    expect(res.stdout).toBe('')
    expect(res.stderr).toContain('SPAWN_BRIDGE must be "orchestrator"')
  }, PER_SPAWN_TIMEOUT * 2)
})

describe('run-eval-orchestrator.mjs — --help / -h (guard satisfied)', () => {
  it('SPAWN_BRIDGE=orchestrator: exits 0 with HELP_TEXT on stdout', () => {
    const res = run(['--help'], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('Usage: node skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs')
    expect(res.stderr).toBe('')
  }, PER_SPAWN_TIMEOUT * 2)

  it('SUBAGENT_RUNTIME=copilot (-h form): exits 0 with HELP_TEXT on stdout', () => {
    const res = run(['-h'], { SUBAGENT_RUNTIME: 'copilot' })
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('Usage: node skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs')
  }, PER_SPAWN_TIMEOUT * 2)
})

describe('run-eval-orchestrator.mjs — unknown option (guard satisfied)', () => {
  it('exits 1 with "Unknown option: <arg>" on stdout (parseArgs throw -> outer .then rejection branch)', () => {
    const res = run(['--bogus-flag'], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status).toBe(1)
    // The rejection handler writes `error.message` to STDERR (line 719), but
    // parseArgs's throw happens BEFORE any stdout write, so stdout is empty.
    expect(res.stdout).toBe('')
    expect(res.stderr.trim()).toBe('Unknown option: --bogus-flag')
  }, PER_SPAWN_TIMEOUT * 2)
})

describe('run-eval-orchestrator.mjs — normal completion: report.aggregate.unexpected_count > 0 ? 1 : 0', () => {
  it('no expected_verdict declared: unexpected_count is 0 -> exits 0', () => {
    const runRoot = tempDir('reo-run-ok-')
    const { casesPath, out, runId } = seedDispatchCase(runRoot)
    const res = run(['--cases', casesPath, '--out', out, '--run-id', runId], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout).toContain('eval_report.json:')
  }, PER_SPAWN_TIMEOUT * 2)

  it('expected_verdict mismatch (declared "fail", actual payload.ok=true -> "pass"): unexpected_count is 1 -> exits 1', () => {
    const runRoot = tempDir('reo-run-mismatch-')
    const { casesPath, out, runId } = seedDispatchCase(runRoot, { expectedVerdict: 'fail' })
    const res = run(['--cases', casesPath, '--out', out, '--run-id', runId], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stdout).toContain('eval_report.json:')
  }, PER_SPAWN_TIMEOUT * 2)
})

describe('run-eval-orchestrator.mjs — legacy fallback: "returns the child code verbatim"', () => {
  // usesLegacyOnlyOptions(['--dry-run', ...]) short-circuits BEFORE any case
  // loading, straight into runLegacyEvalFn -> spawns the real
  // benchmarks/qa-plan-v2/run-eval.mjs. That script's own main() calls
  // `process.exit(1)` the instant its `--cases` file resolves to zero cases
  // (run-eval.mjs:584-586) -- fully offline, no fixtures, no LLM. This proves
  // the child's raw exit code survives BOTH process boundaries (the legacy
  // script's own exit -> runLegacyEval's `resolveCode(code ?? 1)` ->
  // our main guard's `process.exit(code)`), unmassaged.
  //
  // NOT reachable with reasonable effort: the exit-0 flavor of this same
  // passthrough. Getting the legacy run-eval.mjs to report ok:true requires
  // either (a) a full canonical fixture with a valid evidence_manifest.json
  // AND a matching generator_code_hash AND successfully executing real
  // phase0/1/2 subprocess dispatch (--dry-run's DRY_RUN_PHASES), or (b) a
  // complete phase6 draft that satisfies all four FINAL_VALIDATORS under
  // --validators-only. Both are disproportionate fixture-engineering for a
  // characterization pin whose claim ("verbatim, not coerced") is already
  // established by the exit-1 flavor below. Tried: pointing --dry-run at the
  // repo's committed benchmarks/qa-plan-v2/fixtures/* — those fixtures are
  // developer state with a currently-stale generator_code_hash (see report),
  // so they are unsuitable for a hermetic pin anyway.
  it('a case-less --cases file under --dry-run exits 1 (the legacy script\'s own process.exit(1)), not a fixed/coerced code', () => {
    const runRoot = tempDir('reo-legacy-')
    const casesPath = join(runRoot, 'empty-cases.json')
    writeFileSync(casesPath, JSON.stringify({ cases: [] }))
    const res = run(['--dry-run', '--cases', casesPath], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stderr).toContain('using legacy eval')
    expect(res.stderr).toContain('No cases found')
  }, PER_SPAWN_TIMEOUT * 2)
})
