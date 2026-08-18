import { afterEach, describe, expect, it } from 'vitest'
import { access, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { adaptReplaySourceRun } from '../../lib/campaign/replayAdapter.mjs'

const repoRoot = fileURLToPath(new URL('../../../../../../', import.meta.url))
const temps = []
const SHA = /^[0-9a-f]{64}$/
const XF_LOCK = (featureKey) => ({
  schema_version: 1,
  feature_key: featureKey,
  reservoir_size: 0,
  verdicts: [],
  reservoir_status: 'empty',
})
const BCFR_FIGMA = [
  '# Figma Metadata: BCFR-4963',
  '',
  'No approved Figma design exists for BCFR-4963.',
  '',
].join('\n')

const scratch = async () => {
  const root = await mkdtemp(join(tmpdir(), 'qpo-v5-replay-adapter-'))
  temps.push(root)
  return root
}

const listFiles = async (root, current = root) => {
  const entries = await readdir(current, { withFileTypes: true })
  const rows = await Promise.all(entries.map(async (entry) => {
    const path = join(current, entry.name)
    return entry.isDirectory() ? listFiles(root, path) : [path.slice(root.length + 1)]
  }))
  return rows.flat().sort()
}

const adapt = async (caseId, outputRoot) => adaptReplaySourceRun({ caseId, repoRoot, outputRoot })

afterEach(async () => {
  await Promise.all(temps.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('adaptReplaySourceRun', () => {
  it('rejects a case that is not in the sibling Replay campaign', async () => {
    await expect(adapt('BCIN-8194', await scratch())).rejects.toThrow(/case|unknown|campaign/i)
  })

  it('writes a six-family BCFR-4963 source-run with XF and Figma lock witnesses', async () => {
    const outputRoot = await scratch()
    const receipt = await adapt('BCFR-4963', outputRoot)
    const sourceRun = join(outputRoot, 'BCFR-4963', 'source-run')
    const files = await listFiles(sourceRun)
    expect(files, `adapter tree at ${sourceRun}`).toEqual(expect.arrayContaining([
      'context/jira_issue_BCFR-4963.md',
      'context/confluence_design_BCFR-4963.md',
      'context/github_diff_BCFR-4963.md',
      'context/figma_metadata_BCFR-4963.md',
      'context/wiki_knowledge_BCFR-4963.md',
      'xf_audit.json',
    ]))
    expect(files.some((path) => path === 'sources' || path.startsWith('sources/'))).toBe(false)
    expect(files).not.toContain('xf_audit_summary.json')
    expect(files).not.toContain('xf_feature_keyword_bag.json')
    expect(files.some((path) => path.startsWith('qpo/'))).toBe(false)

    const xf = JSON.parse(await readFile(join(sourceRun, 'xf_audit.json'), 'utf8'))
    const figma = await readFile(join(sourceRun, 'context/figma_metadata_BCFR-4963.md'), 'utf8')
    expect(xf).toEqual(XF_LOCK('BCFR-4963'))
    expect(figma).toBe(BCFR_FIGMA)
    expect(JSON.stringify(xf)).not.toMatch(/adapter/i)
    expect(figma).not.toMatch(/adapter/i)
    expect(figma).not.toMatch(/https?:\/\//)
    expect(figma).not.toMatch(/DEFERRED-EVIDENCE/)

    expect(receipt).toEqual({
      feature_id: 'BCFR-4963',
      source_run_id: 'source-run',
      sha256: expect.stringMatching(SHA),
    })
    expect(JSON.parse(await readFile(join(outputRoot, 'BCFR-4963', 'source-run.receipt.json'), 'utf8'))).toEqual(receipt)
  })

  it('reuses frozen BCED-5432 figma_metadata and writes only the empty XF lock witness', async () => {
    const outputRoot = await scratch()
    const receipt = await adapt('BCED-5432', outputRoot)
    const sourceRun = join(outputRoot, 'BCED-5432', 'source-run')
    const figma = await readFile(join(sourceRun, 'context/figma_metadata_BCED-5432.md'), 'utf8')
    const xf = JSON.parse(await readFile(join(sourceRun, 'xf_audit.json'), 'utf8'))
    expect(figma).toMatch(/BCED-5432/)
    expect(figma).not.toBe(BCFR_FIGMA)
    expect(xf).toEqual(XF_LOCK('BCED-5432'))
    await expect(access(join(sourceRun, 'context/figma_metadata_BCFR-4963.md'))).rejects.toThrow()
    expect(receipt).toMatchObject({ feature_id: 'BCED-5432', source_run_id: 'source-run' })
    expect(receipt.sha256).toMatch(SHA)
  })

  it('succeeds on identical bytes and fail-closes when a witness or materialized file drifts', async () => {
    const outputRoot = await scratch()
    const first = await adapt('BCFR-4963', outputRoot)
    const second = await adapt('BCFR-4963', outputRoot)
    expect(second).toEqual(first)
    const receiptPath = join(outputRoot, 'BCFR-4963', 'source-run.receipt.json')
    expect(await readFile(receiptPath, 'utf8')).toBe(`${JSON.stringify(first, null, 2)}\n`)

    const xfPath = join(outputRoot, 'BCFR-4963', 'source-run', 'xf_audit.json')
    await writeFile(xfPath, `${JSON.stringify({ ...XF_LOCK('BCFR-4963'), reservoir_size: 1 }, null, 2)}\n`)
    await expect(adapt('BCFR-4963', outputRoot)).rejects.toThrow(/drift/i)
    await writeFile(xfPath, `${JSON.stringify(XF_LOCK('BCFR-4963'), null, 2)}\n`)

    const jiraPath = join(outputRoot, 'BCFR-4963', 'source-run', 'context', 'jira_issue_BCFR-4963.md')
    const original = await readFile(jiraPath)
    await writeFile(jiraPath, `${original.toString('utf8')}\ndrifted\n`)
    await expect(adapt('BCFR-4963', outputRoot)).rejects.toThrow(/drift|changed/i)
  })
})
