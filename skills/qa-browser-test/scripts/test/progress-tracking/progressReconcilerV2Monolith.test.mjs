import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileProgress } from '../../lib/progress-tracking/progressReconciler.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

const PASS_ID = 'scenario-01--Library-Report--authoring'
const BLOCKED_ID = 'scenario-02--Library-Report--authoring'
const NO_RESULT_ID = 'scenario-03--Library-Report--authoring'
const PENDING_ID = 'scenario-04--Library-Report--authoring'

function unit(id, title) {
  return `<!-- unit: ${id} -->
### ${id} — ${title}
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the fixture
2. [ ] Exercise the control
3. [ ] Verify the result

**Checks:**
(none)
`
}

function progressDocument() {
  return `# Test Progress — RECON-V2

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 4
- Completed: 0
- Failed: 0
- Blocked: 0
- Pending: 4

## Scenarios

${unit(PASS_ID, 'Pass unit')}
${unit(BLOCKED_ID, 'Blocked unit')}
${unit(NO_RESULT_ID, 'Dispatched unit')}
${unit(PENDING_ID, 'Pending unit')}
| 0 | stale append | undefined | Done | BLOCKED |  |

### Test 0: stale append (undefined)
**Status:** BLOCKED
**Steps Taken:**
1. undefined
**Observations:**
**Result:** BLOCKED
`
}

function writeResult(runDir, unitId, result) {
  const unitDir = join(runDir, 'scenarios', unitId)
  mkdirSync(unitDir, { recursive: true })
  writeFileSync(join(unitDir, 'result.json'), JSON.stringify({ scenario_id: unitId, ...result }))
}

// Fix A2 (part 2, controller-directed): every real v2 run has a frozen
// coverage_execution_manifest.json by Stage 2 — omitting it here was a test
// convenience that happened to encode the exact fail-open hole the guard now
// closes. Written alongside test_progress.md/task.json in every test below
// so these fixtures keep testing what they meant to test (v2-monolith
// reconciliation semantics) under the fail-closed contract.
function writeManifest(runDir) {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
    coverage_contract_version: 2,
    source_scenarios: [
      { id: 'scenario-01', title: 'Pass unit', priority: 'P2' },
      { id: 'scenario-02', title: 'Blocked unit', priority: 'P2' },
      { id: 'scenario-03', title: 'Dispatched unit', priority: 'P2' },
      { id: 'scenario-04', title: 'Pending unit', priority: 'P2' },
    ],
    execution_units: [PASS_ID, BLOCKED_ID, NO_RESULT_ID, PENDING_ID].map((id, i) => ({
      id, source_scenario_id: `scenario-0${i + 1}`, surface: 'Library-Report', mode: 'authoring',
      kind: 'browser', coverage_depth: 'master',
    })),
    checks: [],
    dependencies: [],
    content_hash: 'test-fixture-hash',
  }))
}

describe('reconcileProgress — v2 legacy monolith ground truth', () => {
  it('does not project a late stale canonical verdict after a newer generation committed', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-v2-generation-fence-'))
    try {
      const committed = { scenario_id: PASS_ID, status: 'pass', observations: ['attempt 2'] }
      writeFileSync(join(runDir, 'test_progress.md'), progressDocument())
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        scenarios: [PASS_ID, BLOCKED_ID, NO_RESULT_ID, PENDING_ID].map((id) => ({ id })),
      }))
      writeManifest(runDir)
      writeResult(runDir, PASS_ID, {
        status: 'fail', failure_kind: 'assertion', observations: ['late attempt 1'],
      })
      writeFileSync(join(runDir, 'events.jsonl'), [
        { kind: 'scenario_start', stage: 'execution', id: PASS_ID, scenario_id: PASS_ID, attempt: 2 },
        {
          kind: 'scenario_end', stage: 'execution', id: PASS_ID, scenario_id: PASS_ID, attempt: 2,
          status: 'pass', canonical_result_sha256: canonicalResultSha256(committed),
        },
      ].map(JSON.stringify).join('\n') + '\n')

      const summary = await reconcileProgress(runDir)
      const markdown = readFileSync(join(runDir, 'test_progress.md'), 'utf8')

      expect(summary.counts.failed).toBe(0)
      expect(markdown).toMatch(new RegExp(`${PASS_ID}[\\s\\S]*?\\*\\*Status:\\*\\* ⚪ No Result`))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('updates unit sections in place, removes appended stubs, and counts dispatched no-result separately', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-v2-monolith-'))
    try {
      writeFileSync(join(runDir, 'test_progress.md'), progressDocument())
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        scenarios: [PASS_ID, BLOCKED_ID, NO_RESULT_ID, PENDING_ID].map((id) => ({ id })),
      }))
      writeManifest(runDir)
      writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
        kind: 'scenario_start', stage: 'execution', scenario_id: NO_RESULT_ID, attempt: 1,
      })}\n`)
      writeResult(runDir, PASS_ID, { status: 'pass', steps_total: 1, steps_pass: 1, errors: [] })
      writeResult(runDir, BLOCKED_ID, {
        status: 'blocked', steps_total: 3, steps_pass: 0,
        errors: [
          { component: 'setup-step-1', code: 'DEPENDENCY_BLOCKED' },
          { component: 'fixture-loader', code: 'UI_CONTROL_ABSENT' },
          { component: 'setup-step-1', code: 'DEPENDENCY_BLOCKED' },
        ],
      })

      const first = await reconcileProgress(runDir)
      const firstMd = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      const second = await reconcileProgress(runDir)
      const secondMd = readFileSync(join(runDir, 'test_progress.md'), 'utf8')

      expect(first.scenariosUpdated).toBe(3)
      expect(first.counts).toEqual({
        total: 4, completed: 1, failed: 0, blocked: 1, no_result: 1, skipped: 0, pending: 1,
      })
      expect(second.counts).toEqual(first.counts)
      expect(secondMd).toBe(firstMd)

      expect(firstMd).toMatch(new RegExp(`${PASS_ID}[\\s\\S]*?\\*\\*Status:\\*\\* ✅ Pass`))
      expect(firstMd).toMatch(new RegExp(`${BLOCKED_ID}[\\s\\S]*?\\*\\*Status:\\*\\* 🚫 Blocked — setup-step-1, fixture-loader`))
      expect(firstMd).toMatch(new RegExp(`${NO_RESULT_ID}[\\s\\S]*?\\*\\*Status:\\*\\* ⚪ No Result — no result.json produced`))
      expect(firstMd).toMatch(new RegExp(`${PENDING_ID}[\\s\\S]*?\\*\\*Status:\\*\\* ⏳ Pending`))
      expect(firstMd).toMatch(/^- Completed: 1$/m)
      expect(firstMd).toMatch(/^- Blocked: 1$/m)
      expect(firstMd).toMatch(/^- No Result: 1$/m)
      expect(firstMd).toMatch(/^- Pending: 1$/m)
      expect(firstMd).not.toContain('### Test 0:')
      expect(firstMd).not.toContain('| 0 | stale append |')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('resets stale runtime verdicts to pending when no result or dispatch exists', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-v2-stale-'))
    try {
      const stale = progressDocument()
        .replace(`${PENDING_ID} — Pending unit\n**Status:** ⏳ Pending`, `${PENDING_ID} — Pending unit\n**Status:** ✅ Pass`)
      writeFileSync(join(runDir, 'test_progress.md'), stale)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        scenarios: [PASS_ID, BLOCKED_ID, NO_RESULT_ID, PENDING_ID].map((id) => ({ id })),
      }))
      writeManifest(runDir)

      const summary = await reconcileProgress(runDir)
      const markdown = readFileSync(join(runDir, 'test_progress.md'), 'utf8')

      expect(summary.counts).toEqual({
        total: 4, completed: 0, failed: 0, blocked: 0, no_result: 0, skipped: 0, pending: 4,
      })
      expect(markdown).toMatch(new RegExp(`${PENDING_ID}[\\s\\S]*?\\*\\*Status:\\*\\* ⏳ Pending`))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does not trim a stub-shaped table row inside a scenario section', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-v2-table-'))
    try {
      const legitimateRow = '| 0 | expected example | undefined | Done | PASS | |'
      const markdown = progressDocument()
        .replace('| 0 | stale append | undefined | Done | BLOCKED |  |', `\`\`\`markdown\n${legitimateRow}`)
        .replace('### Test 0: stale append (undefined)', '### Test 0: expected example (undefined)')
        .replace('**Result:** BLOCKED', '**Result:** PASS\n\`\`\`')
      writeFileSync(join(runDir, 'test_progress.md'), markdown)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        scenarios: [PASS_ID, BLOCKED_ID, NO_RESULT_ID, PENDING_ID].map((id) => ({ id })),
      }))
      writeManifest(runDir)

      await reconcileProgress(runDir)

      expect(readFileSync(join(runDir, 'test_progress.md'), 'utf8')).toContain(legitimateRow)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('fails loudly when dispatch history contains malformed JSON', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-v2-events-'))
    try {
      writeFileSync(join(runDir, 'test_progress.md'), progressDocument())
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        scenarios: [PASS_ID, BLOCKED_ID, NO_RESULT_ID, PENDING_ID].map((id) => ({ id })),
      }))
      writeManifest(runDir)
      writeFileSync(join(runDir, 'events.jsonl'), '{"kind":"scenario_start"\n')

      await expect(reconcileProgress(runDir)).rejects.toThrow(/events\.jsonl.*line 1/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
