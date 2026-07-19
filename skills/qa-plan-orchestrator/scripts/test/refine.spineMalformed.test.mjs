// P1 (adversarial review): resolveRefineSpine's loadJsonOrNull collapsed ENOENT and
// malformed JSON to the SAME 'absent' outcome — a coverage_spine.json that got
// corrupted AFTER phase 2.5 already completed was reported with the bootstrap
// message ("run the phase pipeline (phase 2.5) for this feature first"), but phase
// 2.5's PHASE_ALREADY_COMPLETE guard makes that a no-op, so the corruption became
// permanently invisible/unfixable via the documented remediation. Fixed by
// distinguishing malformed-but-present (REFINE_SPINE_MALFORMED, treated as 'stale' —
// refine proceeds degraded) from genuinely absent ('absent' — unchanged wording).
// Both branches are pinned here: the malformed message unit-level, and the full
// degraded-but-proceeding subprocess flow end-to-end. The genuinely-absent branch is
// already regression-pinned in refine.runSmoke.test.mjs's "spine-refresh warning when
// no prior spine exists" test and is unchanged by this fix.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRefineSpineStaleMessage } from '../lib/refine.mjs'

// File-relative so the path is identical whether the run starts at the repository
// root or in skills/qa-plan-orchestrator (drift-remediation plan §3.2).
const REFINE_BIN = fileURLToPath(new URL('../lib/refine.mjs', import.meta.url))
const FEATURE_ID = 'BCIN-9512'
const MALFORMED_SPINE_TEXT = '{ "feature_key": "BCIN-9512", "dimensions": [ NOT VALID JSON'

// ADR 0025: the decision gate now resolves before this test's subject (the
// malformed-spine handling) is even reached — an un-mapped feature halts
// (exit 5) before resolveRefineSpine ever runs. Supplies a complete decision
// via an ISOLATED shard dir (never the committed references/parity-map/), one
// per test so nothing accretes across runs. capability_applicability stays
// not-applicable — the capability lane isn't this test's subject.
function declareDecision(featureId) {
  const mapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-'))
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({
    schema_version: 1,
    feature_key: featureId,
    entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
  }, null, 2))
  return mapDir
}

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - step one',
].join('\n')

describe('buildRefineSpineStaleMessage — malformed spine (P1)', () => {
  it('emits a distinct REFINE_SPINE_MALFORMED message naming the path and parse error, never the bootstrap or generic-stale wording', () => {
    const msg = buildRefineSpineStaleMessage('stale', { path: '/run/coverage_spine.json', error: 'Unexpected token N in JSON at position 22' })
    expect(msg).toBe(
      'REFINE_SPINE_MALFORMED: /run/coverage_spine.json — Unexpected token N in JSON at position 22; fix or delete the file, then re-run --refine',
    )
    expect(msg).not.toMatch(/no coverage_spine\.json exists for this run/)
    expect(msg).not.toMatch(/spine not re-resolved against new evidence this round/)
  })

  it('with no malformed diagnosis, status "stale" still falls back to the original generic degraded wording (unchanged)', () => {
    const msg = buildRefineSpineStaleMessage('stale')
    expect(msg).toBe(
      'REFINE_SPINE_STALE: spine not re-resolved against new evidence this round — dimensions may lag; check coverage_spine.json / refine_spine_resolution.json and re-run --refine',
    )
  })

  it('status "absent" is unaffected by the malformed param (bootstrap wording always wins)', () => {
    const msg = buildRefineSpineStaleMessage('absent', { path: '/run/coverage_spine.json', error: 'irrelevant' })
    expect(msg).toBe(
      'REFINE_SPINE_STALE: no coverage_spine.json exists for this run — refine proceeds without spine dimensions; to add them, run the phase pipeline (phase 2.5) for this feature first',
    )
  })
})

describe('runRefine — malformed coverage_spine.json subprocess smoke (P1)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('prints REFINE_SPINE_MALFORMED (never the bootstrap/absent wording), proceeds degraded, and leaves the corrupt file untouched', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-spine-malformed-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
    // The spine exists on disk but is NOT valid JSON — this is the case that used to
    // misdiagnose as 'absent'.
    writeFileSync(join(runDir, 'coverage_spine.json'), MALFORMED_SPINE_TEXT)
    // Pre-resolved dispositions so the diff-agent leg resolves synchronously — this
    // round's REFINE_APPLIED path is what proves "proceeds degraded" rather than
    // blocking on the corrupt spine.
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'evidence does not touch it' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: declareDecision(FEATURE_ID) },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_SPINE_MALFORMED: .*coverage_spine\.json — .*; fix or delete the file, then re-run --refine/)
    expect(result.stdout).not.toMatch(/no coverage_spine\.json exists for this run/)
    // Still proceeds — refine applies dispositions despite the corrupt spine (degraded,
    // never blocking per spec §5's "a spine failure must never block --refine").
    expect(result.stdout).toMatch(/REFINE_APPLIED/)

    // The malformed file is left exactly as-is for the operator to fix or delete —
    // resolveRefineSpine never attempts to overwrite what it could not parse.
    expect(readFileSync(join(runDir, 'coverage_spine.json'), 'utf8')).toBe(MALFORMED_SPINE_TEXT)
  })
})
