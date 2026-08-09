import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { materializeFrozenEvidence } from '../../lib/frozenEvidence/materialize.mjs'
import { readFrozenRuntime } from '../../lib/frozenEvidence/runtime.mjs'
import { FROZEN_EVIDENCE_FAMILIES } from '../../lib/frozenEvidence/manifestSchema.mjs'
import { readFrozenManifestSnapshot } from '../../lib/frozenEvidence/manifestIO.mjs'

const tempDirs = []
const sha256 = (content) => createHash('sha256').update(content).digest('hex')

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-frozen-evidence-'))
  tempDirs.push(dir)
  return dir
}

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function writeManifest(fixture) {
  write(fixture.manifestPath, `${JSON.stringify(fixture.manifest, null, 2)}\n`)
}

function makeFixture() {
  const root = tempDir()
  const manifestPath = join(root, 'frozen-inputs', 'BCVE-6124', 'frozen-evidence-manifest.json')
  const runDir = join(root, 'run')
  const jira = '# BCVE-6124 Jira\n'
  const excludedGithub = 'private defect PR bytes\n'
  write(join(dirname(manifestPath), 'shared', 'jira', 'issue.md'), jira)
  write(join(dirname(manifestPath), 'shared', 'github', 'excluded.md'), excludedGithub)
  const notApplicableFamilies = Object.fromEntries(FROZEN_EVIDENCE_FAMILIES
    .filter((family) => family !== 'jira' && family !== 'github')
    .map((family) => [family, { status: 'not_applicable', reason: `${family} is not invoked for this fixture` }]))
  const manifest = {
    schema_version: 1,
    manifest_path: manifestPath,
    feature_id: 'BCVE-6124',
    lane: 'cutoff_clean',
    trial: 1,
    as_of: '2026-07-20T00:00:00.000Z',
    qpo_commit: 'b'.repeat(40),
    captured_at: '2026-08-08T13:13:32.000Z',
    families: {
      jira: {
        status: 'frozen',
        files: [{
          source_path: 'shared/jira/issue.md',
          target_path: 'context/jira_issue_BCVE-6124.md',
          byte_size: Buffer.byteLength(jira),
          sha256: sha256(jira),
        }],
      },
      github: { status: 'not_applicable', reason: 'no cutoff-valid non-defect Jira keys resolved' },
      ...notApplicableFamilies,
    },
  }
  write(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return {
    manifestPath,
    runDir,
    sourcePath: join(dirname(manifestPath), 'shared', 'jira', 'issue.md'),
    targetPath: join(runDir, 'context', 'jira_issue_BCVE-6124.md'),
    excludedTargetPath: join(runDir, 'context', 'github_excluded.md'),
    manifest,
  }
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('materializeFrozenEvidence', () => {
  it('atomically materializes only included hash-bound files and writes frozen runtime identity', async () => {
    const fixture = makeFixture()

    const result = await materializeFrozenEvidence(fixture)

    expect(readFileSync(fixture.targetPath, 'utf8')).toBe('# BCVE-6124 Jira\n')
    expect(existsSync(fixture.excludedTargetPath)).toBe(false)
    expect(result.materialized).toEqual([expect.objectContaining({
      family: 'jira', sourcePath: fixture.sourcePath, targetPath: fixture.targetPath,
    })])
    expect(result.manifestDigest).toMatch(/^[0-9a-f]{64}$/)
    await expect(readFrozenRuntime({ runDir: fixture.runDir, verifyBinding: false })).resolves.toEqual({
      manifestPath: fixture.manifestPath, manifestDigest: result.manifestDigest,
      featureId: 'BCVE-6124', lane: 'cutoff_clean', trial: 1,
      asOf: '2026-07-20T00:00:00.000Z', families: fixture.manifest.families,
    })
  })

  it('is idempotent when the bound source, target, and runtime are unchanged', async () => {
    const fixture = makeFixture()
    const first = await materializeFrozenEvidence(fixture)
    const second = await materializeFrozenEvidence(fixture)

    expect(second).toEqual(first)
    expect(readFileSync(fixture.targetPath, 'utf8')).toBe('# BCVE-6124 Jira\n')
  })

  it('refuses re-entry when an existing target differs from the frozen bytes', async () => {
    const fixture = makeFixture()
    await materializeFrozenEvidence(fixture)
    writeFileSync(fixture.targetPath, 'tampered target\n')

    await expect(materializeFrozenEvidence(fixture)).rejects.toThrow(/target.*changed|target.*drift/i)
  })

  it('refuses materialization when a source changes after the manifest was frozen', async () => {
    const fixture = makeFixture()
    writeFileSync(fixture.sourcePath, 'changed source\n')

    await expect(materializeFrozenEvidence(fixture)).rejects.toThrow(/source.*sha256|source.*drift/i)
    expect(existsSync(fixture.targetPath)).toBe(false)
  })

  it('refuses a symlink source before it can enter the run', async () => {
    const fixture = makeFixture()
    const linkedSource = `${fixture.sourcePath}.linked`
    symlinkSync(fixture.sourcePath, linkedSource)
    fixture.manifest.families.jira.files[0].source_path = 'shared/jira/issue.md.linked'
    writeManifest(fixture)

    await expect(materializeFrozenEvidence(fixture)).rejects.toThrow(/symbolic link/i)
    expect(existsSync(fixture.targetPath)).toBe(false)
  })

  it('refuses a symlinked run-directory component before copying a target', async () => {
    const fixture = makeFixture()
    const outside = join(dirname(fixture.runDir), 'outside')
    mkdirSync(fixture.runDir, { recursive: true })
    mkdirSync(outside, { recursive: true })
    symlinkSync(outside, join(fixture.runDir, 'context'))

    await expect(materializeFrozenEvidence(fixture)).rejects.toThrow(/symbolic link/i)
    expect(existsSync(join(outside, 'jira_issue_BCVE-6124.md'))).toBe(false)
  })

  it('refuses a symlinked runtime-path component even when no declared target uses context', async () => {
    const fixture = makeFixture()
    const outside = join(dirname(fixture.runDir), 'runtime-outside')
    fixture.manifest.families.jira.files[0].target_path = 'frozen/jira_issue_BCVE-6124.md'
    writeManifest(fixture)
    mkdirSync(fixture.runDir, { recursive: true })
    mkdirSync(outside, { recursive: true })
    symlinkSync(outside, join(fixture.runDir, 'context'))

    await expect(materializeFrozenEvidence(fixture)).rejects.toThrow(/runtime path.*symbolic link/i)
    expect(existsSync(join(outside, 'frozen_evidence_runtime.json'))).toBe(false)
  })

  it('refuses a supplied manifest object that differs from the bound on-disk manifest', async () => {
    const fixture = makeFixture()
    fixture.manifest.lane = 'design_shadow'

    await expect(materializeFrozenEvidence(fixture)).rejects.toThrow(/manifest.*object.*match|manifest.*mismatch/i)
    expect(existsSync(fixture.targetPath)).toBe(false)
  })

  it('materializes the one canonical manifest snapshot even if its path changes afterwards', async () => {
    const fixture = makeFixture()
    const snapshot = await readFrozenManifestSnapshot(fixture.manifestPath)
    writeFileSync(fixture.manifestPath, '{not valid JSON}', 'utf8')

    await expect(materializeFrozenEvidence({ snapshot, runDir: fixture.runDir })).resolves.toEqual(expect.objectContaining({
      manifestDigest: snapshot.manifestDigest,
    }))
    expect(readFileSync(fixture.targetPath, 'utf8')).toBe('# BCVE-6124 Jira\n')
  })
})
