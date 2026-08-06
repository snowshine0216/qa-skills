// Immutable Phase 5a review-seed storage. Creates seeds/phase5a_review_rN.{md,json}
// outside context/ so they never become recursive context-audit inputs.
import { readFile } from 'node:fs/promises'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import {
  formatPhase5aSeedManifest,
  renderPhase5aSeed,
} from './phase5aReviewSeed.mjs'

const readOrNull = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

const driftError = (paths) => {
  const error = new Error(
    `SEED_INPUT_DRIFT: existing seed pair differs from requested inputs: ${paths.markdown}, ${paths.manifest}`,
  )
  error.code = 'SEED_INPUT_DRIFT'
  return error
}

const partialError = (paths, present, missing) => {
  const error = new Error(
    `PHASE5A_PARTIAL_SEED: seed pair is incomplete (present=${present}; missing=${missing}): ` +
    `${paths.markdown}, ${paths.manifest}`,
  )
  error.code = 'PHASE5A_PARTIAL_SEED'
  return error
}

async function writeExclusive(path, content) {
  try {
    await writeFileAtomicExclusive(path, content)
  } catch (error) {
    if (error?.code === 'EEXIST') {
      const existing = await readFile(path, 'utf8')
      if (existing === content) return
      const drift = new Error(`SEED_INPUT_DRIFT: refused to overwrite ${path}`)
      drift.code = 'SEED_INPUT_DRIFT'
      throw drift
    }
    throw error
  }
}

/**
 * @returns {Promise<'created' | 'reused'>}
 */
export async function ensurePhase5aSeed({ paths, model, manifest }) {
  const expectedMarkdown = renderPhase5aSeed(model)
  const expectedManifest = formatPhase5aSeedManifest(manifest)
  const [existingMarkdown, existingManifest] = await Promise.all([
    readOrNull(paths.markdown),
    readOrNull(paths.manifest),
  ])

  const markdownPresent = existingMarkdown !== null
  const manifestPresent = existingManifest !== null
  if (markdownPresent !== manifestPresent) {
    throw partialError(
      paths,
      markdownPresent ? 'markdown' : 'manifest',
      markdownPresent ? 'manifest' : 'markdown',
    )
  }

  if (markdownPresent && manifestPresent) {
    if (existingMarkdown === expectedMarkdown && existingManifest === expectedManifest) {
      return 'reused'
    }
    throw driftError(paths)
  }

  await writeExclusive(paths.markdown, expectedMarkdown)
  try {
    await writeExclusive(paths.manifest, expectedManifest)
  } catch (error) {
    // Second-file failure after first create leaves a detectable partial pair.
    throw error
  }
  return 'created'
}
