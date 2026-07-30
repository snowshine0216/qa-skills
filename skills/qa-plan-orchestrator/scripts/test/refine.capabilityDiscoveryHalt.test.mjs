// Final-whole-branch-review fix (docs/2026-07-17-capability-evidence-acquisition):
// the capability-discovery halt (`HALT_CAPABILITY_DISCOVERY_PROPOSED`,
// capabilityDiscovery.mjs's renderCapabilityDiscoveryHalt, thrown as a plain
// `Error` at ensureCapabilityEvidence.mjs:287) is a control-flow ASK, not a
// failure — but `prepareRefineCapabilityEvidence`'s catch
// (refine.mjs:693-698) only re-throws `OrchestratorSpawnSignal`. Every other
// error, including this halt, is demoted to a `console.warn`
// (`CAPABILITY_EVIDENCE_PREPARE_FAILED`) and the round proceeds degraded.
// The run then falls through to `resolveRefineSpine`'s `requiredConsumption`
// gate (refine.mjs:504-512, exit code 6), whose remedy text tells the
// operator to re-declare `capability_applicability=not-applicable` — exactly
// what the swallowed halt's own text says NEVER to do ("that field is
// reserved for an honest disproof... it would gate off the capability lane
// entirely"). This is silent evidence loss caused by the tool's own printed
// instruction, on a feature whose capability article was found and proposed
// at score 1.00 in that same run.
//
// This is a genuine subprocess smoke test (spawnSync against the real
// refine.mjs CLI entry, mirroring refine.pendingReviewNotice.test.mjs's
// pattern) — not a unit test with a stubbed ensureCapabilityEvidence — so it
// exercises the REAL catch site, the REAL discovery scorer, and the REAL
// main-guard exit-code relay. FQPO_ENABLE_CAPABILITY_FETCH stays '0' (the
// vitest isolation default is also present, this just states it explicitly)
// — the discovery halt fires before the fetch lane is ever reached, so this
// suite makes no network call and reads no real credentials.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// File-relative so the path is identical whether the run starts at the repository
// root or in skills/qa-plan-orchestrator (drift-remediation plan §3.2).
const REFINE_BIN = fileURLToPath(new URL('../lib/refine.mjs', import.meta.url))
const FEATURE_ID = 'BCIN-9401'

// Mirrors ensureCapabilityEvidence.test.mjs's own REFERENCE/MATCHING_ENTRY
// pair exactly (every one of the reference's 5 tokens is corroborated by the
// candidate's title+tags, so this does not depend on the exact threshold
// constant — same reasoning that suite documents for its own fixture).
const REFERENCE = 'Developer Report Editor > Data > Sorting'
const MATCHING_ENTRY = {
  slug: 'capability-matrix-developer-sorting',
  title: 'Capability Matrix — Developer Report Editor Sorting',
  tags: ['capability-matrix', 'developer-report-editor', 'data', 'sorting'],
  status: 'draft',
}

const BASELINE_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - step one',
].join('\n')

function seedKnowledgeCatalog(root) {
  const knowledgeDir = mkdtempSync(join(root, 'knowledge-'))
  writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ schema_version: 1, entries: [MATCHING_ENTRY] }))
  return knowledgeDir
}

// Deliberately NO coverage_spine.json, NO refine_evidence_manifest.json, NO
// parity-map shard: the discovery halt fires inside prepareRefineCapabilityEvidence
// (refine.mjs:795), strictly BEFORE resolveRefineSpine / the no-op evidence-hash
// gate ever run — so none of that state is needed to reach (or reproduce) the bug.
function seedRunDir(root) {
  const runDir = mkdtempSync(join(root, 'qpo-refine-discovery-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), '# Jira Issue\n\nsummary')
  writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: FEATURE_ID, feature_type: 'parity-port', legacy_reference: REFERENCE, capability_applicability: 'required',
  }, null, 2))
  return runDir
}

function run(runDir, envOverrides = {}) {
  return spawnSync(process.execPath, [REFINE_BIN, FEATURE_ID, runDir], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_ENABLE_CAPABILITY_FETCH: '0', ...envOverrides },
  })
}

describe('runRefine — capability discovery halt must propagate on the refine leg (final-review Critical fix)', () => {
  let root
  afterEach(() => { if (root) { rmSync(root, { recursive: true, force: true }); root = undefined } })

  it('exits non-zero with HALT_CAPABILITY_DISCOVERY_PROPOSED instead of swallowing it into CAPABILITY_EVIDENCE_PREPARE_FAILED', () => {
    root = mkdtempSync(join(tmpdir(), 'qpo-refine-cap-discovery-'))
    const knowledgeDir = seedKnowledgeCatalog(root)
    const parityMapDir = mkdtempSync(join(root, 'parity-map-'))
    const runDir = seedRunDir(root)

    const result = run(runDir, { KNOWLEDGE_DIR: knowledgeDir, FQPO_PARITY_MAP_DIR: parityMapDir })
    const output = `${result.stdout}${result.stderr}`

    // WS0-4a: tightened from `.not.toBe(0)` — CapabilityDiscoveryHalt carries no
    // `.code`, so refine.mjs's main guard (`Number.isFinite(error.code) ? error.code : 1`)
    // always yields exactly 1. Measured via direct subprocess replay of this exact
    // fixture (WS0-4a).
    expect(result.status, `expected exit 1; got ${result.status}\n${output}`).toBe(1)
    expect(output).toMatch(/HALT_CAPABILITY_DISCOVERY_PROPOSED/)
    // THE bug: today this never appears (the halt is caught and demoted), and
    // the run instead falls through to REFINE_SPINE_INVALID / exit 6 telling
    // the operator to declare not-applicable — the one thing the halt's own
    // text says never to do.
    expect(output).not.toMatch(/CAPABILITY_EVIDENCE_PREPARE_FAILED/)
    expect(output).not.toMatch(/REFINE_SPINE_INVALID/)
    expect(output).not.toMatch(/capability_applicability=not-applicable/)
  })

  it('names the refine-leg remedy (--refine <KEY>), never the fresh-leg --resume (there is no --resume verb inside --refine)', () => {
    root = mkdtempSync(join(tmpdir(), 'qpo-refine-cap-discovery-remedy-'))
    const knowledgeDir = seedKnowledgeCatalog(root)
    const parityMapDir = mkdtempSync(join(root, 'parity-map-'))
    const runDir = seedRunDir(root)

    const result = run(runDir, { KNOWLEDGE_DIR: knowledgeDir, FQPO_PARITY_MAP_DIR: parityMapDir })
    const output = `${result.stdout}${result.stderr}`

    expect(output).toMatch(/HALT_CAPABILITY_DISCOVERY_PROPOSED/)
    expect(output).toContain(`--refine ${FEATURE_ID}`)
    // run.sh's `--refine` branch has no `--resume` flag at all (it is a
    // separate verb, mutually exclusive with the phase pipeline's --resume) —
    // telling the operator "then --resume" here would be exactly Task 6's bug
    // class again: a NEXT_ACTION that cannot be followed on this leg.
    expect(output).not.toMatch(/then --resume/)
  })
})
