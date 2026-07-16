import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildSiblingManifest,
  validateSiblingManifest,
  publishSiblingGeneration,
} from '../../lib/sibling/manifest.mjs'

const tempDirs = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'sibling-manifest-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true })
  }
})

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

// Writes real files into a real temp "repo root" so validateSiblingManifest
// exercises its actual fs.realpath + hash checks, not a mock. Returns the
// repo-root-relative POSIX generation_path plus a helper to build artifact
// rows that point at files it actually wrote.
async function makeGeneration(repoRoot, { generationId = 'gen-1' } = {}) {
  const generationPathRel = `output/qa-plan-orchestrator/BCIN-TEST/context/sibling_plans_BCIN-TEST/generations/hash1/${generationId}`
  const generationDirAbs = join(repoRoot, generationPathRel)
  await mkdir(generationDirAbs, { recursive: true })

  async function writeArtifactFile(filename, content) {
    const absPath = join(generationDirAbs, filename)
    await writeFile(absPath, content, 'utf8')
    return { path: `${generationPathRel}/${filename}`, byte_size: Buffer.byteLength(content), sha256: sha256(content) }
  }

  return { generationPathRel, generationDirAbs, writeArtifactFile }
}

function baseGeneration(overrides = {}) {
  return {
    generation_id: 'gen-1',
    generation_path: 'placeholder',
    created_at: '2026-07-15T00:00:00.000Z',
    index_page_id: '4895441192',
    outcome: 'used',
    profile_hash: 'profilehash1',
    ranker_version: 'sibling-ranker-v1',
    ranker_config_hash: 'rankerconfighash1',
    degraded: false,
    ...overrides,
  }
}

describe('buildSiblingManifest + validateSiblingManifest', () => {
  it('validates ok with a stable digest for 2 selected pages (page-md + xmind-md)', async () => {
    const repoRoot = makeTempDir()
    const { generationPathRel, writeArtifactFile } = await makeGeneration(repoRoot)

    const pageArtifact = await writeArtifactFile('111.page.md', '# Page 111\n\nBody.\n')
    const xmindMdArtifact = await writeArtifactFile('222__att1__plan.xmind.md', 'Central Topic\n- A\n')

    const artifacts = [
      { kind: 'page-md', page_id: '111', status: 'usable', ...pageArtifact },
      {
        kind: 'xmind-md',
        page_id: '222',
        attachment_id: 'att1',
        attachment_version: 1,
        original_filename: 'plan.xmind',
        media_type: 'application/vnd.xmind.workbook',
        status: 'usable',
        ...xmindMdArtifact,
      },
    ]
    const ranking = {
      selected: [
        { page_id: '111', title: 'Sibling A', stage1_score: 20, stage2_score: 24, score_reasons: ['2 title phrase match(es)'] },
        { page_id: '222', title: 'Sibling B', stage1_score: 18, stage2_score: 22, score_reasons: ['1 XMind phrase match(es)'] },
      ],
      rejected: [{ page_id: '999', title: 'Not pertinent', stage: 'stage1', score: 4, reason_code: 'below-threshold', reason: 'stage score 4 is below the required minimum 12' }],
    }

    const manifest = buildSiblingManifest({
      generation: baseGeneration({ generation_path: generationPathRel }),
      profile: { current_key: 'BCIN-TEST' },
      ranking,
      artifacts,
      failures: [],
    })

    expect(manifest.schema_version).toBe(2)
    expect(manifest.count).toBe(2)
    expect(manifest.usable_artifact_count).toBe(2)
    expect(manifest.outcome).toBe('used')

    const pageRow = manifest.selected.find((s) => s.page_id === '111')
    expect(pageRow.artifact_ids).toEqual(['111#page'])
    const xmindRow = manifest.selected.find((s) => s.page_id === '222')
    expect(xmindRow.artifact_ids).toEqual(['222#attachment:att1@v1:markdown'])

    const artifactRow = manifest.artifacts.find((a) => a.kind === 'xmind-md')
    expect(artifactRow.artifact_id).toBe('222#attachment:att1@v1:markdown')
    expect(artifactRow.source_token).toBe('sibling:222#attachment:att1@v1')
    const pageArtifactRow = manifest.artifacts.find((a) => a.kind === 'page-md')
    expect(pageArtifactRow.artifact_id).toBe('111#page')
    expect(pageArtifactRow.source_token).toBe('sibling:111#page')

    const result = await validateSiblingManifest({ manifest, repoRoot })
    expect(result.errors).toEqual([])
    expect(result.ok).toBe(true)
    expect(result.digest).toMatch(/^[0-9a-f]{64}$/)

    // Re-validating an identical manifest object is deterministic.
    const result2 = await validateSiblingManifest({ manifest, repoRoot })
    expect(result2.digest).toBe(result.digest)
  })

  it('digest excludes created_at — two manifests differing only in created_at share a digest', async () => {
    const repoRoot = makeTempDir()
    const { generationPathRel, writeArtifactFile } = await makeGeneration(repoRoot)
    const pageArtifact = await writeArtifactFile('111.page.md', '# Page 111\n')

    const buildWithCreatedAt = (createdAt) =>
      buildSiblingManifest({
        generation: baseGeneration({ generation_path: generationPathRel, created_at: createdAt }),
        profile: {},
        ranking: { selected: [{ page_id: '111', title: 'Sibling A', stage1_score: 20, stage2_score: 24, score_reasons: [] }], rejected: [] },
        artifacts: [{ kind: 'page-md', page_id: '111', status: 'usable', ...pageArtifact }],
        failures: [],
      })

    const manifestA = buildWithCreatedAt('2026-07-15T00:00:00.000Z')
    const manifestB = buildWithCreatedAt('2026-07-16T12:34:56.000Z')
    expect(manifestA.created_at).not.toBe(manifestB.created_at)

    const resultA = await validateSiblingManifest({ manifest: manifestA, repoRoot })
    const resultB = await validateSiblingManifest({ manifest: manifestB, repoRoot })
    expect(resultA.digest).toBe(resultB.digest)
  })

  it('fails validation when an artifact byte is tampered after the manifest was built', async () => {
    const repoRoot = makeTempDir()
    const { generationPathRel, writeArtifactFile, generationDirAbs } = await makeGeneration(repoRoot)
    const pageArtifact = await writeArtifactFile('111.page.md', '# Page 111\n')

    const manifest = buildSiblingManifest({
      generation: baseGeneration({ generation_path: generationPathRel }),
      profile: {},
      ranking: { selected: [{ page_id: '111', title: 'Sibling A', stage1_score: 20, stage2_score: 24, score_reasons: [] }], rejected: [] },
      artifacts: [{ kind: 'page-md', page_id: '111', status: 'usable', ...pageArtifact }],
      failures: [],
    })

    const before = await validateSiblingManifest({ manifest, repoRoot })
    expect(before.ok).toBe(true)

    await writeFile(join(generationDirAbs, '111.page.md'), '# Page 111 TAMPERED\n', 'utf8')

    const after = await validateSiblingManifest({ manifest, repoRoot })
    expect(after.ok).toBe(false)
    expect(after.errors.some((e) => /byte_size mismatch|sha256 mismatch/.test(e))).toBe(true)
  })

  it('allows a retained-binary row for a failed conversion, with its failure recorded (not a usable artifact)', async () => {
    const repoRoot = makeTempDir()
    const { generationPathRel, writeArtifactFile } = await makeGeneration(repoRoot)
    const pageArtifact = await writeArtifactFile('111.page.md', '# Page 111\n')
    const binaryArtifact = await writeArtifactFile('111__att1__plan.xmind', 'not-a-real-zip')

    const artifacts = [
      { kind: 'page-md', page_id: '111', status: 'usable', ...pageArtifact },
      {
        kind: 'xmind-binary',
        page_id: '111',
        attachment_id: 'att1',
        attachment_version: 1,
        original_filename: 'plan.xmind',
        media_type: 'application/vnd.xmind.workbook',
        status: 'retained-binary',
        ...binaryArtifact,
      },
    ]
    const failures = [{ stage: 'hydration', code: 'malformed', message: 'archive failed safety inspection', page_id: '111', attachment_id: 'att1', retryable: false }]

    const manifest = buildSiblingManifest({
      generation: baseGeneration({ generation_path: generationPathRel }),
      profile: {},
      ranking: { selected: [{ page_id: '111', title: 'Sibling A', stage1_score: 20, stage2_score: 24, score_reasons: [] }], rejected: [] },
      artifacts,
      failures,
    })

    // The retained-binary artifact exists as evidence but is never named by
    // the selected row's artifact_ids (only the usable page-md is).
    expect(manifest.selected[0].artifact_ids).toEqual(['111#page'])
    const binaryRow = manifest.artifacts.find((a) => a.kind === 'xmind-binary')
    expect(binaryRow.status).toBe('retained-binary')
    expect(binaryRow.source_token).toBeUndefined()
    expect(manifest.failures).toEqual(failures)
    expect(manifest.usable_artifact_count).toBe(1)

    const result = await validateSiblingManifest({ manifest, repoRoot })
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
  })

  it('downgrades an impossible "used with zero usable artifacts" outcome to empty', async () => {
    const repoRoot = makeTempDir()
    const { generationPathRel } = await makeGeneration(repoRoot)
    const manifest = buildSiblingManifest({
      generation: baseGeneration({ generation_path: generationPathRel, outcome: 'used' }),
      profile: {},
      ranking: { selected: [], rejected: [] },
      artifacts: [],
      failures: [],
    })
    expect(manifest.outcome).toBe('empty')
  })
})

describe('publishSiblingGeneration', () => {
  it('writes _fetch.json atomically only after validation passes', async () => {
    const repoRoot = makeTempDir()
    const { generationPathRel, writeArtifactFile } = await makeGeneration(repoRoot)
    const pageArtifact = await writeArtifactFile('111.page.md', '# Page 111\n')

    const manifest = buildSiblingManifest({
      generation: baseGeneration({ generation_path: generationPathRel }),
      profile: {},
      ranking: { selected: [{ page_id: '111', title: 'Sibling A', stage1_score: 20, stage2_score: 24, score_reasons: [] }], rejected: [] },
      artifacts: [{ kind: 'page-md', page_id: '111', status: 'usable', ...pageArtifact }],
      failures: [],
    })

    const manifestPath = join(repoRoot, 'output/qa-plan-orchestrator/BCIN-TEST/context/sibling_plans_BCIN-TEST/_fetch.json')
    expect(existsSync(manifestPath)).toBe(false)

    const { digest } = await publishSiblingGeneration({ manifest, manifestPath, repoRoot })
    expect(existsSync(manifestPath)).toBe(true)
    const onDisk = JSON.parse(await readFile(manifestPath, 'utf8'))
    expect(onDisk.generation_id).toBe('gen-1')

    const revalidated = await validateSiblingManifest({ manifest, repoRoot })
    expect(digest).toBe(revalidated.digest)
  })

  it('never writes _fetch.json when validation fails', async () => {
    const repoRoot = makeTempDir()
    const { generationPathRel, writeArtifactFile } = await makeGeneration(repoRoot)
    const pageArtifact = await writeArtifactFile('111.page.md', '# Page 111\n')

    // Tamper the recorded hash so validation fails before publish ever writes.
    const manifest = buildSiblingManifest({
      generation: baseGeneration({ generation_path: generationPathRel }),
      profile: {},
      ranking: { selected: [{ page_id: '111', title: 'Sibling A', stage1_score: 20, stage2_score: 24, score_reasons: [] }], rejected: [] },
      artifacts: [{ kind: 'page-md', page_id: '111', status: 'usable', ...pageArtifact, sha256: 'deadbeef'.repeat(8) }],
      failures: [],
    })

    const manifestPath = join(repoRoot, 'output/qa-plan-orchestrator/BCIN-TEST/context/sibling_plans_BCIN-TEST/_fetch.json')
    await expect(publishSiblingGeneration({ manifest, manifestPath, repoRoot })).rejects.toThrow(/failed validation/)
    expect(existsSync(manifestPath)).toBe(false)
  })
})
