// Pure + I/O: skip Stage 4 re-dispatch for copied reviews whose recorded
// target hash still matches dest shard bytes. Drifted shards are rewritten.

import { existsSync } from 'node:fs'
import { readdir, readFile, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'

export function copiedShardReviewMatches({ reviewResult, shardBytes } = {}) {
  if (reviewResult?.verdict !== 'PASS') return false
  const expected = reviewResult.input_hashes?.target_sha256
  if (typeof expected !== 'string' || expected === '') return false
  return sha256Bytes(shardBytes ?? '') === expected
}

export function decideCopiedReviewShards({ reviewsById, shardBytesById } = {}) {
  const skip = []
  const rewrite = []
  for (const id of Object.keys(shardBytesById ?? {}).sort()) {
    const review = reviewsById?.[id]
    if (copiedShardReviewMatches({ reviewResult: review, shardBytes: shardBytesById[id] })) {
      skip.push(id)
    } else if (review) {
      rewrite.push(id)
    }
  }
  return { skip, rewrite }
}

function shardFileFor(runDir, targetId) {
  return targetId === 'header'
    ? join(runDir, 'test_progress', 'header.md')
    : join(runDir, 'test_progress', 'shards', `${targetId}.md`)
}

async function loadCopiedReviews(runDir) {
  const dir = join(runDir, 'reviews', 'test-plan')
  if (!existsSync(dir)) return { reviewsById: {}, shardBytesById: {} }
  const reviewsById = {}
  const shardBytesById = {}
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.json')) continue
    const targetId = basename(name, '.json')
    reviewsById[targetId] = await readJson(join(dir, name), null)
    const shardPath = shardFileFor(runDir, targetId)
    shardBytesById[targetId] = existsSync(shardPath) ? await readFile(shardPath, 'utf8') : ''
  }
  return { reviewsById, shardBytesById }
}

export async function applyCopiedReviewSkip(runDir, { force = false } = {}) {
  const sidecar = await readJson(join(runDir, 'context', 'plan_reuse.json'), null)
  if (!force && (!Array.isArray(sidecar?.copied) || !sidecar.copied.includes('reviews/test-plan/'))) {
    return { skip: [], rewrite: [] }
  }
  const loaded = await loadCopiedReviews(runDir)
  const decision = decideCopiedReviewShards(loaded)
  for (const id of decision.rewrite) {
    const path = join(runDir, 'reviews', 'test-plan', `${id}.json`)
    if (existsSync(path)) await unlink(path)
  }
  return decision
}
