import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  hashSourceTree,
  isAllowedFixtureRoot,
  shouldExcludeFromPrePhase5a,
  snapshotPrePhase5aRun,
} from '../lib/fixtureSnapshot.mjs'

async function fakeSource(root) {
  await mkdir(join(root, 'context'), { recursive: true })
  await mkdir(join(root, 'drafts'), { recursive: true })
  await writeFile(join(root, 'run.json'), JSON.stringify({ provenance: { git_commit: 'abc123' } }), 'utf8')
  await writeFile(join(root, 'task.json'), JSON.stringify({
    feature_id: 'BCIN-8194',
    current_phase: 'phase_7_finalization',
    phase5a_round: 4,
    latest_draft_path: '/abs/drafts/qa_plan_phase6_r1.md',
  }), 'utf8')
  await writeFile(join(root, 'context', 'jira_issue_BCIN-8194.md'), '# jira\n', 'utf8')
  await writeFile(join(root, 'drafts', 'qa_plan_phase4b_r1.md'), '- draft\n', 'utf8')
  await writeFile(join(root, 'drafts', 'qa_plan_phase5a_r1.md'), '- phase5a draft\n', 'utf8')
  await writeFile(join(root, 'phase5a_review_output_r1.md'), '# review\n', 'utf8')
  await writeFile(join(root, 'phase3_output.md'), '# phase3\n', 'utf8')
  return root
}

describe('fixtureSnapshot safety', () => {
  it('classifies phase5a+ paths for exclusion', () => {
    expect(shouldExcludeFromPrePhase5a('phase5a_review_output_r1.md')).toBe(true)
    expect(shouldExcludeFromPrePhase5a('drafts/qa_plan_phase5a_r2.md')).toBe(true)
    expect(shouldExcludeFromPrePhase5a('phase3_output.md')).toBe(false)
    expect(shouldExcludeFromPrePhase5a('drafts/qa_plan_phase4b_r1.md')).toBe(false)
  })

  it('refuses fixture roots outside gitignored eval-harness output', () => {
    const mainRoot = '/repo'
    expect(isAllowedFixtureRoot('/repo/output/eval-harness/phase5a-review-seed/fixtures/a', mainRoot)).toBe(true)
    expect(isAllowedFixtureRoot('/repo/skills/tmp-fixture', mainRoot)).toBe(false)
    expect(isAllowedFixtureRoot('/tmp/escape', mainRoot)).toBe(false)
  })

  it('copies sorted hashes, strips phase5a+, rewinds task, and does not mutate source', async () => {
    const mainRoot = await mkdtemp(join(tmpdir(), 'phase5a-fixture-main-'))
    await writeFile(join(mainRoot, 'VERSION'), '0.16.31.0\n', 'utf8')
    const sourceRunDir = await fakeSource(await mkdtemp(join(tmpdir(), 'phase5a-source-')))
    const before = await hashSourceTree(sourceRunDir)
    const fixtureDir = join(mainRoot, 'output/eval-harness/phase5a-review-seed/fixtures/demo')

    const manifest = await snapshotPrePhase5aRun({ sourceRunDir, fixtureDir, mainRoot })

    expect(manifest.files.map((f) => f.path)).toEqual([...manifest.files.map((f) => f.path)].sort())
    expect(manifest.files.some((f) => f.path.includes('phase5a'))).toBe(false)
    expect(manifest.files.some((f) => f.path === 'phase3_output.md')).toBe(true)
    expect(manifest.source_run_id).toBeTruthy()
    expect(manifest.source_commit).toBe('abc123')
    expect(manifest.version).toBe('0.16.31.0')
    expect(manifest.generator_sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(manifest.fixture_digest).toMatch(/^[a-f0-9]{64}$/)

    const { assertFixtureUnchanged } = await import('../lib/fixtureSnapshot.mjs')
    await expect(assertFixtureUnchanged(fixtureDir, manifest)).resolves.toBe(true)

    const task = JSON.parse(await readFile(join(fixtureDir, 'task.json'), 'utf8'))
    expect(task.phase5a_round).toBe(0)
    expect(task.current_phase).toBe('phase_5a_review_refactor')
    expect(task.latest_draft_path).toContain('qa_plan_phase4b_r1.md')
    expect(await hashSourceTree(sourceRunDir)).toBe(before)
    expect(await readFile(join(sourceRunDir, 'phase5a_review_output_r1.md'), 'utf8')).toBe('# review\n')
  })

  it('throws when asked to write outside the allowed output root', async () => {
    const mainRoot = await mkdtemp(join(tmpdir(), 'phase5a-fixture-main-'))
    const sourceRunDir = await fakeSource(await mkdtemp(join(tmpdir(), 'phase5a-source-')))
    await expect(snapshotPrePhase5aRun({
      sourceRunDir,
      fixtureDir: join(mainRoot, 'not-output/fixtures/x'),
      mainRoot,
    })).rejects.toThrow(/FIXTURE_ROOT_FORBIDDEN/)
  })
})
