// #958/#961 through the phase dispatch seam: real `runPhase.mjs phase5b`
// subprocesses with SPAWN_BRIDGE=orchestrator. The test plays the parent: it
// reads each SPAWN_MANIFEST and fakes the qa-reviewer (checkpoint audit +
// delta + review output) and qa-refactor (draft + refactor output) results,
// over two review rounds, then resumes.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RUN_PHASE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib', 'runPhase.mjs')
const FEATURE = 'F5B-SEAM'
const BASE_DRAFT = [
  '- Sorting', '    - Ascending', '        - <P1> scenario alpha', '            - Applies to: Library-Report/grid',
  '            - Open the grid and sort ascending', '                - Rows appear in ascending order', '',
].join('\n')

const audit = (failing) => [
  '## Checkpoint Summary', '| group | checkpoint | status | evidence | required_action |', '| --- | --- | --- | --- | --- |',
  ...Array.from({ length: 17 }, (_, i) => (failing.includes(i + 1)
    ? `| quality | Checkpoint ${i + 1} | fail | draft | tighten wording ${i + 1} |`
    : `| quality | Checkpoint ${i + 1} | pass | draft | none |`)),
  '| readiness | supporting_context_and_gap_readiness | pass | no supporting issues requested | none |',
  '', '## Release Recommendation', '', '- Iterate.', '',
].join('\n')
const delta = (failing) => [
  '## Blocking Checkpoint Resolution', '| finding_id | owner | evidence | required_resolution | change_summary | status |', '| --- | --- | --- | --- | --- | --- |',
  ...failing.map((id) => `| P5B-CP${String(id).padStart(2, '0')} | phase5b | draft | tighten wording ${id} | reworded | open |`),
  '## Advisory Checkpoint Resolution', '- none', '## Final Disposition', '- return phase5b', '',
].join('\n')
const USAGE = '\n\n## Usage\n- output_tokens: 1\n'

const dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seed() {
  const runDir = mkdtempSync(join(tmpdir(), 'p5b-seam-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), BASE_DRAFT)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE, generator: 'simplified', current_phase: 'phase4_5' }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  writeFileSync(join(runDir, 'context', `artifact_lookup_${FEATURE}.md`), 'x\n')
  return runDir
}

// One dispatch-seam invocation; when it emits a manifest, fake every requested agent.
function step(runDir, failing, n) {
  const res = spawnSync(process.execPath, [RUN_PHASE, 'phase5b', FEATURE, runDir], {
    timeout: 20_000, encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
  })
  const out = `${res.stdout}${res.stderr}`
  const manifest = /^SPAWN_MANIFEST:\s*(\S+)$/m.exec(res.stdout)?.[1]
  const agents = []
  if (manifest) {
    for (const { dispatch } of JSON.parse(readFileSync(manifest, 'utf8')).requests) {
      const { args, agentName } = dispatch
      agents.push(agentName)
      if (agentName === 'qa-reviewer') {
        const [, auditPath, deltaPath] = /write (\S+checkpoint_audit\S+?\.md) and (\S+checkpoint_delta\S+?\.md)/.exec(args.task)
        writeFileSync(auditPath, audit(failing))
        writeFileSync(deltaPath, delta(failing))
        writeFileSync(args.output_file, `review findings${USAGE}`)
      } else {
        writeFileSync(args.output_draft_path, BASE_DRAFT.replace('ascending order', `ascending order (rewrite ${n})`))
        writeFileSync(args.output_file, `refactor done${USAGE}`)
      }
    }
  }
  return { status: res.status, out, agents }
}

// Two full review rounds: reviewer, refactor, reviewer, refactor, then post-validate.
function twoRounds(runDir, failing) {
  const seen = []
  for (let n = 0; n < 4; n += 1) {
    const r = step(runDir, failing, n)
    expect(r.status, r.out).toBe(0)
    seen.push(...r.agents)
  }
  expect(seen).toEqual(['qa-reviewer', 'qa-refactor', 'qa-reviewer', 'qa-refactor'])
  return step(runDir, failing, 4)
}

describe('phase 5b stall/residual flow through the dispatch seam', () => {
  it('a recurring non-blocking set halts with HALT_STALL naming the acceptance file; accepting it publishes residuals', () => {
    const runDir = seed()
    const halt = twoRounds(runDir, [1, 2, 7])
    expect(halt.status).toBe(10)
    expect(halt.out).toMatch(/^HALT_STALL$/m)
    expect(halt.out).toMatch(/Checkpoint 1[\s\S]*Checkpoint 2[\s\S]*Checkpoint 7/)
    expect(halt.out).toContain('context/phase5b_residual_acceptance.json')

    writeFileSync(join(runDir, 'context', 'phase5b_residual_acceptance.json'), JSON.stringify({ accepted_checkpoints: ['Checkpoint 1', 'Checkpoint 2', 'Checkpoint 7'] }))
    const resumed = step(runDir, [1, 2, 7], 5)
    expect(resumed.status, resumed.out).toBe(0)
    expect(resumed.out).toContain('PHASE_5B_COMPLETE')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.phase5b_residual_checkpoints).toEqual(['Checkpoint 1', 'Checkpoint 2', 'Checkpoint 7'])
    expect(task.review_transition).toMatchObject({ action: 'advance', reasonCode: 'review_residual' })
  }, 200_000)

  it('a recurring set with blocking Checkpoint 17 halts and acceptance cannot release it', () => {
    const runDir = seed()
    const halt = twoRounds(runDir, [7, 17])
    expect(halt.status).toBe(10)
    expect(halt.out).toMatch(/^HALT_STALL$/m)
    expect(halt.out).toContain('Checkpoint 17')
    writeFileSync(join(runDir, 'context', 'phase5b_residual_acceptance.json'), JSON.stringify({ accepted_checkpoints: ['Checkpoint 7', 'Checkpoint 17'] }))
    const resumed = step(runDir, [7, 17], 5)
    expect(resumed.status).toBe(10)
    expect(resumed.out).toMatch(/^HALT_STALL$/m)
    expect(resumed.out).not.toContain('PHASE_5B_COMPLETE')
  }, 200_000)
})
