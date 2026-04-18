import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileProgress } from '../lib/progressReconciler.mjs'

describe('reconcileProgress', () => {
  it('scans scenario_result_*.json and updates checkboxes + Status Summary in test_progress.md', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-'))
    try {
      writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-02.json'),
        JSON.stringify({ scenario_id: 'scenario-02', status: 'fail', steps_total: 3, steps_pass: 1 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-03.json'),
        JSON.stringify({ scenario_id: 'scenario-03', status: 'blocked', steps_total: 3, steps_pass: 0 }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress — R1\n\n## Status Summary\n- Total: 3\n- Completed: 0\n- Failed: 0\n- Pending: 3\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] a\n2. [ ] b\n\n### scenario-02 — B (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] x\n2. [ ] y\n3. [ ] z\n\n### scenario-03 — C (P2)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] p\n2. [ ] q\n3. [ ] r\n`)

      const summary = await reconcileProgress(runDir)
      expect(summary.scenariosUpdated).toBe(3)
      const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      expect(md).toMatch(/scenario-01[\s\S]*?1\. \[x\] a[\s\S]*?2\. \[x\] b/)
      expect(md).toMatch(/scenario-02[\s\S]*?1\. \[x\] x[\s\S]*?2\. \[!\] y[\s\S]*?3\. \[ \] z/)
      expect(md).toMatch(/scenario-03[\s\S]*?1\. \[~\] p[\s\S]*?2\. \[ \] q[\s\S]*?3\. \[ \] r/)
      expect(md).toMatch(/^- Completed: 1$/m)
      expect(md).toMatch(/^- Failed: 1$/m)
      expect(md).toMatch(/^- Blocked: 1$/m)
      expect(md).toMatch(/^- Pending: 0$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('treats unknown statuses as blocked, not pass (HANDOFF Next Step #2)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-unk-'))
    try {
      writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'degraded', steps_total: 2, steps_pass: 0 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-02.json'),
        JSON.stringify({ scenario_id: 'scenario-02', status: 'error', steps_total: 2, steps_pass: 0 }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress — R1\n\n## Status Summary\n- Total: 2\n- Completed: 0\n- Failed: 0\n- Pending: 2\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] a\n2. [ ] b\n\n### scenario-02 — B (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] x\n2. [ ] y\n`)

      const summary = await reconcileProgress(runDir)
      expect(summary.scenariosUpdated).toBe(2)
      // Both unknown-status scenarios should count as blocked, not pass
      expect(summary.counts.pass).toBe(0)
      expect(summary.counts.blocked).toBe(2)

      const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      // Unknown statuses should render with the [~] blocked glyph, not [x]
      expect(md).toMatch(/scenario-01[\s\S]*?1\. \[~\] a/)
      expect(md).toMatch(/scenario-02[\s\S]*?1\. \[~\] x/)
      expect(md).toMatch(/^- Completed: 0$/m)
      expect(md).toMatch(/^- Blocked: 2$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('reconcileProgress idempotency', () => {
  let runDir
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'reconcile-idem-'))
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
  })

  it('running reconcile twice produces identical output', async () => {
    const md = [
      '# Test Progress',
      '',
      '## Status Summary',
      '- Total: 2',
      '- Completed: 0',
      '- Failed: 0',
      '- Blocked: 0',
      '- Pending: 2',
      '',
      '### scenario-01',
      '**Status:** ⏳ Pending',
      '',
      '1. [ ] Step one',
      '2. [ ] Step two',
      '3. [ ] Step three',
      '',
      '### scenario-02',
      '**Status:** ⏳ Pending',
      '',
      '1. [ ] Step one',
      '2. [ ] Step two',
      '',
    ].join('\n')
    await writeFile(join(runDir, 'test_progress.md'), md, 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-01.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'fail', steps_total: 3, steps_pass: 1,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-02.json'), JSON.stringify({
      scenario_id: 'scenario-02', status: 'blocked', steps_total: 2, steps_pass: 0,
    }), 'utf8')

    await reconcileProgress(runDir)
    const firstPass = await readFile(join(runDir, 'test_progress.md'), 'utf8')
    await reconcileProgress(runDir)
    const secondPass = await readFile(join(runDir, 'test_progress.md'), 'utf8')

    expect(secondPass).toBe(firstPass)
    expect((firstPass.match(/\[!\]/g) || []).length).toBe(1)
    expect((firstPass.match(/\[~\]/g) || []).length).toBe(1)
  })

  it('flips per-scenario **Status:** lines to match result status', async () => {
    const md = [
      '# Test Progress',
      '',
      '## Status Summary',
      '- Total: 3',
      '- Completed: 0',
      '- Failed: 0',
      '- Blocked: 0',
      '- Pending: 3',
      '',
      '### scenario-01',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
      '### scenario-02',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
      '### scenario-03',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
    ].join('\n')
    await writeFile(join(runDir, 'test_progress.md'), md, 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-01.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-02.json'), JSON.stringify({
      scenario_id: 'scenario-02', status: 'fail', steps_total: 1, steps_pass: 0,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-03.json'), JSON.stringify({
      scenario_id: 'scenario-03', status: 'blocked', steps_total: 1, steps_pass: 0,
    }), 'utf8')

    await reconcileProgress(runDir)
    const out = await readFile(join(runDir, 'test_progress.md'), 'utf8')

    const s1 = out.match(/### scenario-01[\s\S]*?(?=### scenario-|$)/)[0]
    const s2 = out.match(/### scenario-02[\s\S]*?(?=### scenario-|$)/)[0]
    const s3 = out.match(/### scenario-03[\s\S]*?(?=### scenario-|$)/)[0]
    expect(s1).toMatch(/\*\*Status:\*\* ✅ Pass/)
    expect(s2).toMatch(/\*\*Status:\*\* ❌ Fail/)
    expect(s3).toMatch(/\*\*Status:\*\* 🚫 Blocked/)
  })
})
