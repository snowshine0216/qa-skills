import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { prepareLiveSnapshot } from '../../lib/generator/liveSnapshotPrepare.mjs'

const dirs = []
const tempDir = (prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function writeJson(path, value) {
  write(path, `${JSON.stringify(value, null, 2)}\n`)
}

function productionRun(runDir, {
  featureId = 'LIVE-1',
  families = { jira: true, github: true },
  task = {},
} = {}) {
  if (families.jira) write(join(runDir, 'context', `jira_issue_${featureId}.md`), 'jira evidence\n')
  if (families.github) write(join(runDir, 'context', `github_diff_${featureId}.md`), 'github evidence\n')
  if (families.confluence) write(join(runDir, 'context', `confluence_design_${featureId}.md`), 'confluence evidence\n')
  if (families.figma) write(join(runDir, 'context', `figma_metadata_${featureId}.md`), 'figma evidence\n')
  if (families.wiki) write(join(runDir, 'context', `wiki_knowledge_${featureId}.md`), 'wiki evidence\n')
  if (families.xf) write(join(runDir, `xf_audit.json`), 'xf evidence\n')
  writeJson(join(runDir, 'task.json'), {
    feature_id: featureId,
    generator: 'simplified',
    requested_source_families: ['jira', 'github'],
    run_key: 'prod-run-key',
    current_phase: 'phase_2_5_coverage_spine',
    seed_confluence_url: null,
    seed_figma_url: null,
    provided_figma_frames_manifest: null,
    ...task,
  })
  writeJson(join(runDir, 'run.json'), {
    run_key: 'prod-run-key',
    generator: 'simplified',
  })
  return runDir
}

describe('prepareLiveSnapshot', () => {
  it('prepares a requested-only jira+github snapshot into the production runDir', async () => {
    const workspace = tempDir('qpo-live-prep-ok-')
    const runDir = productionRun(join(workspace, 'output', 'qa-plan-orchestrator', 'LIVE-1', 'runs', 'r1'))
    const manifest = await prepareLiveSnapshot({ featureId: 'LIVE-1', runDir })
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const snapshot = JSON.parse(readFileSync(join(runDir, 'source_snapshot.json'), 'utf8'))

    expect(manifest.run_dir).toBe(runDir)
    expect(snapshot.families.map((row) => row.id)).toEqual(['jira', 'github'])
    expect(snapshot.sha256).not.toBe('494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0')
    expect(task.generator).toBe('simplified')
    expect(task.requested_source_families).toEqual(['jira', 'github'])
    expect(readFileSync(join(runDir, 'qa-plan-coverage-boilerplate.md'), 'utf8')).toMatch(/template_sha256|Coverage/i)
    expect(() => readFileSync(join(workspace, 'output', 'qa-plan-orchestrator-dynamic-template-v5'))).toThrow()
  })

  it('fails closed when jira is missing', async () => {
    const runDir = productionRun(tempDir('qpo-live-missing-jira-'), { families: { github: true } })
    await expect(prepareLiveSnapshot({ featureId: 'LIVE-1', runDir }))
      .rejects.toThrow('missing required source family: jira')
  })

  it('fails closed when github is missing', async () => {
    const runDir = productionRun(tempDir('qpo-live-missing-github-'), { families: { jira: true } })
    await expect(prepareLiveSnapshot({ featureId: 'LIVE-1', runDir }))
      .rejects.toThrow('missing required source family: github')
  })

  it('allows xf absent and wiki miss at prepare', async () => {
    const runDir = productionRun(tempDir('qpo-live-no-xf-wiki-'), {
      families: { jira: true, github: true },
    })
    await expect(prepareLiveSnapshot({ featureId: 'LIVE-1', runDir })).resolves.toMatchObject({ run_dir: runDir })
  })

  it('requires confluence when design was ingested', async () => {
    const runDir = productionRun(tempDir('qpo-live-need-confluence-'), {
      families: { jira: true, github: true },
      task: { seed_confluence_url: 'https://example.invalid/wiki/pages/1' },
    })
    await expect(prepareLiveSnapshot({ featureId: 'LIVE-1', runDir }))
      .rejects.toThrow('missing required source family: confluence')
  })

  it('requires figma when --figma-url was stamped', async () => {
    const runDir = productionRun(tempDir('qpo-live-need-figma-'), {
      families: { jira: true, github: true },
      task: { seed_figma_url: 'https://www.figma.com/design/abc/Spec' },
    })
    await expect(prepareLiveSnapshot({ featureId: 'LIVE-1', runDir }))
      .rejects.toThrow('missing required source family: figma')
  })

  it('requires figma when --figma-frames-dir was stamped', async () => {
    const runDir = productionRun(tempDir('qpo-live-need-frames-'), {
      families: { jira: true, github: true },
      task: { provided_figma_frames_manifest: 'context/figma_frames_manifest_LIVE-1.json' },
    })
    await expect(prepareLiveSnapshot({ featureId: 'LIVE-1', runDir }))
      .rejects.toThrow('missing required source family: figma')
  })
})
