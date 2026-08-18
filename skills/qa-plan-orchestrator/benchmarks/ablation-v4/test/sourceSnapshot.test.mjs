import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSourceSnapshot, validateSnapshot } from '../lib/sourceSnapshot.mjs'

const FAMILY_FILES = Object.freeze({
  jira: ['context/jira_issue_BCIN-8194.md'],
  confluence: ['context/confluence_design_BCIN-8194.md'],
  github: ['context/github_diff_BCIN-8194.md'],
  figma: ['context/figma_metadata_BCIN-8194.md'],
  wiki: ['context/wiki_knowledge_BCIN-8194.md'],
  xf: ['xf_audit.json'],
})

function isOmitted(omit, family) {
  return Array.isArray(omit) ? omit.includes(family) : family === omit
}

async function fixture({ omit } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'qpo-ablation-source-'))
  for (const [family, paths] of Object.entries(FAMILY_FILES)) {
    if (isOmitted(omit, family)) continue
    for (const relPath of paths) {
      const path = join(root, relPath)
      await mkdir(join(path, '..'), { recursive: true })
      await writeFile(path, `${family}\n`, 'utf8')
    }
  }
  return root
}

describe('BCIN-8194 v4 source snapshot', () => {
  it('freezes all six required families behind one digest', async () => {
    const sourceRunDir = await fixture()
    const outputDir = await mkdtemp(join(tmpdir(), 'qpo-ablation-output-'))
    const snapshot = await buildSourceSnapshot({ sourceRunDir, outputDir, featureId: 'BCIN-8194' })

    expect(snapshot.families.map((row) => row.id)).toEqual(Object.keys(FAMILY_FILES))
    expect(snapshot.files).toHaveLength(6)
    expect(snapshot.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.parse(await readFile(join(outputDir, 'source_snapshot.json'), 'utf8'))).toEqual(snapshot)
  })

  it('refuses a snapshot missing any required family', async () => {
    const sourceRunDir = await fixture({ omit: 'xf' })
    const outputDir = await mkdtemp(join(tmpdir(), 'qpo-ablation-output-'))
    await expect(buildSourceSnapshot({ sourceRunDir, outputDir, featureId: 'BCIN-8194' }))
      .rejects.toThrow('missing required source family: xf')
  })

  it('accepts a requested-only jira+github snapshot when requiredFamilies is passed', async () => {
    const sourceRunDir = await fixture({ omit: ['confluence', 'figma', 'wiki', 'xf'] })
    const outputDir = await mkdtemp(join(tmpdir(), 'qpo-ablation-requested-'))
    const snapshot = await buildSourceSnapshot({
      sourceRunDir, outputDir, featureId: 'BCIN-8194', requiredFamilies: ['jira', 'github'],
    })
    expect(snapshot.families.map((row) => row.id)).toEqual(['jira', 'github'])
    expect(snapshot.files).toHaveLength(2)
  })

  it('treats xf as optional when requiredFamilies omits it', async () => {
    const sourceRunDir = await fixture({ omit: 'xf' })
    const outputDir = await mkdtemp(join(tmpdir(), 'qpo-ablation-no-xf-'))
    await expect(buildSourceSnapshot({
      sourceRunDir, outputDir, featureId: 'BCIN-8194', requiredFamilies: ['jira', 'github'],
    })).resolves.toMatchObject({ feature_id: 'BCIN-8194' })
  })

  it('still fail-closes on a missing requested family when requiredFamilies is passed', async () => {
    const sourceRunDir = await fixture({ omit: 'jira' })
    const outputDir = await mkdtemp(join(tmpdir(), 'qpo-ablation-missing-jira-'))
    await expect(buildSourceSnapshot({
      sourceRunDir, outputDir, featureId: 'BCIN-8194', requiredFamilies: ['jira', 'github'],
    })).rejects.toThrow('missing required source family: jira')
  })

  it('detects a changed copied file and traversal-shaped manifest paths', async () => {
    const sourceRunDir = await fixture()
    const outputDir = await mkdtemp(join(tmpdir(), 'qpo-ablation-output-'))
    const snapshot = await buildSourceSnapshot({ sourceRunDir, outputDir, featureId: 'BCIN-8194' })
    await writeFile(join(outputDir, 'sources/context/jira_issue_BCIN-8194.md'), 'changed\n', 'utf8')
    await expect(validateSnapshot(snapshot, outputDir)).rejects.toThrow('digest mismatch')
    await expect(validateSnapshot({ ...snapshot, files: [{ ...snapshot.files[0], path: '../escape' }] }, outputDir))
      .rejects.toThrow('unsafe source path')
  })
})
