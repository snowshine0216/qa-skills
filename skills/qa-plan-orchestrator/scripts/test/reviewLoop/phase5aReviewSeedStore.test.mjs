import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buildPhase5aSeedManifest,
  buildPhase5aSeedModel,
  formatPhase5aSeedManifest,
  renderPhase5aSeed,
} from '../../lib/reviewLoop/phase5aReviewSeed.mjs'
import { ensurePhase5aSeed } from '../../lib/reviewLoop/phase5aReviewSeedStore.mjs'
import { resolvePhase5aSeedPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('hex')

const fixture = () => {
  const inputs = {
    contextArtifacts: [
      { relPath: 'context/jira_issue_BCIN-8194.md', content: '# Jira\n\nBody.\n' },
    ],
    priorDraftMarkdown: [
      '- EndToEnd',
      '  - Flow',
      '    * <P1> Happy path',
      '      - Open',
      '        - Opens',
    ].join('\n'),
    acceptanceCriteria: [{ acId: 'AC1', acText: 'Happy path works' }],
    riskVectors: [{ riskId: 'RISK-001', priority: 'P1' }],
  }
  const model = buildPhase5aSeedModel(inputs)
  const manifest = buildPhase5aSeedManifest({
    model,
    inputHashes: {
      prior_draft: sha256(inputs.priorDraftMarkdown),
      context_artifacts: sha256(JSON.stringify(inputs.contextArtifacts)),
      acceptance_criteria: sha256(JSON.stringify(inputs.acceptanceCriteria)),
      risk_vectors: sha256(JSON.stringify(inputs.riskVectors)),
    },
    generatorDigest: sha256('phase5a-review-seed-generator'),
  })
  return { model, manifest, markdown: renderPhase5aSeed(model) }
}

describe('resolvePhase5aSeedPaths', () => {
  it('places seed pair under seeds/ outside context/', () => {
    const paths = resolvePhase5aSeedPaths({ runDir: '/tmp/run', round: 2 })
    expect(paths.markdown).toBe('/tmp/run/seeds/phase5a_review_r2.md')
    expect(paths.manifest).toBe('/tmp/run/seeds/phase5a_review_r2.json')
    expect(paths.markdown.includes('/context/')).toBe(false)
    expect(paths.manifest.includes('/context/')).toBe(false)
  })
})

describe('ensurePhase5aSeed', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'phase5a-seed-store-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('atomically creates the markdown + manifest pair', async () => {
    const { model, manifest, markdown } = fixture()
    const paths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    const result = await ensurePhase5aSeed({ paths, model, manifest })
    expect(result).toBe('created')
    expect(readFileSync(paths.markdown, 'utf8')).toBe(markdown)
    expect(readFileSync(paths.manifest, 'utf8')).toBe(formatPhase5aSeedManifest(manifest))
  })

  it('reuses an identical existing seed pair idempotently', async () => {
    const { model, manifest } = fixture()
    const paths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    expect(await ensurePhase5aSeed({ paths, model, manifest })).toBe('created')
    expect(await ensurePhase5aSeed({ paths, model, manifest })).toBe('reused')
  })

  it('fails closed when only one seed file exists', async () => {
    const { model, manifest, markdown } = fixture()
    const paths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    mkdirSync(join(runDir, 'seeds'), { recursive: true })
    writeFileSync(paths.markdown, markdown)
    await expect(ensurePhase5aSeed({ paths, model, manifest })).rejects.toThrow(/PARTIAL|partial/i)
  })

  it('fails closed on changed-input drift instead of overwriting', async () => {
    const first = fixture()
    const paths = resolvePhase5aSeedPaths({ runDir, round: 1 })
    expect(await ensurePhase5aSeed({ paths, model: first.model, manifest: first.manifest })).toBe('created')

    const drifted = {
      ...first.manifest,
      input_hashes: {
        ...first.manifest.input_hashes,
        prior_draft: sha256('different-draft'),
      },
      seed_digest: sha256('drifted'),
    }
    await expect(ensurePhase5aSeed({
      paths,
      model: first.model,
      manifest: drifted,
    })).rejects.toThrow(/SEED_INPUT_DRIFT/)

    expect(readFileSync(paths.markdown, 'utf8')).toBe(first.markdown)
    expect(readFileSync(paths.manifest, 'utf8')).toBe(formatPhase5aSeedManifest(first.manifest))
  })

  it('never overwrites a non-identical existing pair', async () => {
    const { model, manifest, markdown } = fixture()
    const paths = resolvePhase5aSeedPaths({ runDir, round: 3 })
    mkdirSync(join(runDir, 'seeds'), { recursive: true })
    writeFileSync(paths.markdown, `${markdown}\n# tampered\n`)
    writeFileSync(paths.manifest, formatPhase5aSeedManifest(manifest))
    await expect(ensurePhase5aSeed({ paths, model, manifest })).rejects.toThrow(/SEED_INPUT_DRIFT/)
    expect(readFileSync(paths.markdown, 'utf8')).toContain('# tampered')
  })
})
