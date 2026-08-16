import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runCli } from '../cli.mjs'
import { listIssueClosures } from '../lib/closed-inventory.mjs'
import { validEvidenceProfile } from '../lib/stageTrust/profiles.mjs'
import { fsDeps } from './knowledge/inventoryFixtures.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const FIXTURE = resolve(here, 'fixtures/closure-timeline.json')
const FORBIDDEN_ROOTS = [
  '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage',
  '/Users/xuyin/.qa-skills',
]
const SECRET = 'CustomerPass123'
const READY_REV = 'c'.repeat(64)
const REOPEN_REV = 'e'.repeat(64)
const RECLOSE_REV = 'f'.repeat(64)
const INCOMPLETE_REV = 'd'.repeat(64)
const SECRET_REV = '1'.repeat(64)
const oid = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const entrySeal = {
  sha256: 'c'.repeat(64),
  anchorCommit: 'd'.repeat(40),
  anchorTree: 'e'.repeat(40),
}

const runtime = {
  currentCommit: () => oid,
  currentTree: () => tree,
  entrySeal: () => entrySeal,
}

const walkFiles = async (root) => {
  const names = await readdir(root, { withFileTypes: true })
  const nested = await Promise.all(names.map((entry) => {
    const path = join(root, entry.name)
    return entry.isDirectory() ? walkFiles(path) : [path]
  }))
  return nested.flat()
}

const rawDirs = async (outputDir) => {
  const root = join(outputDir, 'knowledge', 'raw', 'customer-defect-triage')
  if (!existsSync(root)) return []
  const issues = await readdir(root)
  const dirs = []
  for (const issue of issues) {
    const issueDir = join(root, issue)
    for (const revision of await readdir(issueDir)) dirs.push(join(issueDir, revision))
  }
  return dirs
}

const draftFiles = async (outputDir) => {
  const dir = join(outputDir, 'knowledge', 'operational')
  if (!existsSync(dir)) return []
  return (await readdir(dir)).filter((name) => name.endsWith('.md'))
}

describe('closure replay', () => {
  it('replays mixed readiness and writes sanitized gate examples', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'closure-replay-'))
    const result = await runCli([
      'replay-closures', '--fixture', FIXTURE, '--output-dir', outputDir,
    ], runtime)
    const report = JSON.parse(await readFile(join(outputDir, 'knowledge-sync-report.json'), 'utf8'))
    const reportMd = await readFile(join(outputDir, 'knowledge-sync-report.md'), 'utf8')
    const readySummary = await readFile(join(outputDir, 'examples/ready/summary.md'), 'utf8')
    const readyDraft = await readFile(join(outputDir, 'examples/ready/draft.md'), 'utf8')
    const incomplete = await readFile(
      join(outputDir, 'examples/incomplete-and-reopened/summary.md'),
      'utf8',
    )
    const closures = await listIssueClosures({
      issueKey: 'BCDA-10880', outputRoot: outputDir,
    }, fsDeps())
    const incompleteClosures = await listIssueClosures({
      issueKey: 'BCDA-10881', outputRoot: outputDir,
    }, fsDeps())
    const rejectedClosures = await listIssueClosures({
      issueKey: 'BCDA-10882', outputRoot: outputDir,
    }, fsDeps())
    const raw = await rawDirs(outputDir)
    const drafts = await draftFiles(outputDir)
    const written = await Promise.all((await walkFiles(outputDir)).map((path) => readFile(path, 'utf8')))
    expect(result.exitCode).toBe(0)
    expect(FORBIDDEN_ROOTS.every((root) => !outputDir.startsWith(root))).toBe(true)
    expect(report.metrics).toMatchObject({
      operationalCount: 3, rawCount: 3, draftCount: 2, rejectedCount: 1, supersededCount: 1,
    })
    expect(report.replayMismatchCount).toBe(0)
    expect(report.operationalRawDraftMismatchCount).toBe(0)
    expect(closures).toHaveLength(2)
    expect(closures.map((item) => item.supersededByReopen)).toEqual([REOPEN_REV, null])
    expect(closures.map((item) => item.closureRevision)).toEqual([READY_REV, RECLOSE_REV])
    expect(incompleteClosures).toHaveLength(1)
    expect(incompleteClosures[0].knowledgeReadiness.status).toBe('incomplete')
    expect(incompleteClosures[0].closureRevision).toBe(INCOMPLETE_REV)
    expect(rejectedClosures).toEqual([])
    expect(raw).toHaveLength(3)
    expect(drafts).toHaveLength(2)
    expect(raw.some((dir) => dir.includes(SECRET_REV) || dir.includes('BCDA-10882'))).toBe(false)
    expect(written.join('\n')).not.toContain(SECRET)
    expect(validEvidenceProfile('stage5-replay', JSON.stringify(report), oid, tree, 0)).toBe(true)
    expect(validEvidenceProfile('stage5-replay', reportMd, oid, tree, 1)).toBe(true)
    expect(validEvidenceProfile('stage5-ready-review', readySummary, oid, tree, 0)).toBe(true)
    expect(validEvidenceProfile('stage5-ready-review', readyDraft, oid, tree, 1)).toBe(true)
    expect(validEvidenceProfile('stage5-incomplete-reopened-review', incomplete, oid, tree, 0)).toBe(true)
  })

  it('syncs one stored closure through the knowledge command', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'sync-knowledge-'))
    const replayed = await runCli([
      'replay-closures', '--fixture', FIXTURE, '--output-dir', outputDir,
    ], runtime)
    const result = await runCli([
      'sync-knowledge', '--issue', 'BCDA-10880', '--closure-revision', READY_REV,
      '--output-dir', outputDir,
    ], runtime)
    expect(replayed.exitCode).toBe(0)
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toMatch(/rawCollected: true/)
    expect(result.stdout).toMatch(/draftCompiled: true/)
  })
})
