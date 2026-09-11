import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import {
  applyCopiedReviewSkip,
  copiedShardReviewMatches,
  decideCopiedReviewShards,
} from '../../lib/test-plan/planReuseReviewSkip.mjs'

const SHARD = '<!-- unit: scenario-01 -->\n'
const HEADER = '# Header\n'

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function passReview(targetId, bytes) {
  return {
    target: targetId === 'header' ? { kind: 'header' } : { kind: 'shard', shard_id: targetId },
    verdict: 'PASS',
    input_hashes: { target_sha256: sha256Bytes(bytes) },
  }
}

describe('copiedShardReviewMatches', () => {
  it('is true when a copied PASS still matches dest shard bytes', () => {
    expect(copiedShardReviewMatches({
      reviewResult: passReview('library-01', SHARD),
      shardBytes: SHARD,
    })).toBe(true)
  })

  it('is false when dest shard bytes drifted', () => {
    expect(copiedShardReviewMatches({
      reviewResult: passReview('library-01', SHARD),
      shardBytes: `${SHARD}changed\n`,
    })).toBe(false)
  })
})

describe('decideCopiedReviewShards', () => {
  it('skips matching shards and rewrites drifted ones without skipping the whole stage', () => {
    const result = decideCopiedReviewShards({
      reviewsById: {
        'library-01': passReview('library-01', SHARD),
        'library-02': passReview('library-02', 'old\n'),
        header: passReview('header', HEADER),
      },
      shardBytesById: {
        'library-01': SHARD,
        'library-02': 'new\n',
        header: HEADER,
      },
    })
    expect(result.skip).toEqual(['header', 'library-01'])
    expect(result.rewrite).toEqual(['library-02'])
  })
})

describe('applyCopiedReviewSkip', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'plan-reuse-review-'))
    mkdirSync(join(runDir, 'test_progress', 'shards'), { recursive: true })
    mkdirSync(join(runDir, 'reviews', 'test-plan'), { recursive: true })
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'test_progress', 'header.md'), HEADER)
    writeFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), SHARD)
    writeFileSync(join(runDir, 'test_progress', 'shards', 'library-02.md'), 'new\n')
    writeJson(join(runDir, 'reviews', 'test-plan', 'header.json'), passReview('header', HEADER))
    writeJson(join(runDir, 'reviews', 'test-plan', 'library-01.json'), passReview('library-01', SHARD))
    writeJson(join(runDir, 'reviews', 'test-plan', 'library-02.json'), passReview('library-02', 'old\n'))
    writeJson(join(runDir, 'context', 'plan_reuse.json'), {
      source_run_dir: '/prior',
      fingerprint: 'abc',
      copied: ['coverage_execution_manifest.json', 'test_progress/', 'reviews/test-plan/'],
      skipped_reason: null,
    })
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('keeps matching copied reviews and removes drifted ones so Stage 4 rewrites them', async () => {
    const result = await applyCopiedReviewSkip(runDir)
    expect(result.skip).toEqual(['header', 'library-01'])
    expect(result.rewrite).toEqual(['library-02'])
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'library-01.json'))).toBe(true)
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'header.json'))).toBe(true)
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'library-02.json'))).toBe(false)
  })

  it('is a no-op when reuse did not copy reviews/test-plan/', async () => {
    writeJson(join(runDir, 'context', 'plan_reuse.json'), {
      source_run_dir: '/prior', fingerprint: 'abc', copied: [], skipped_reason: 'fingerprint_mismatch',
    })
    const result = await applyCopiedReviewSkip(runDir)
    expect(result).toEqual({ skip: [], rewrite: [] })
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'library-02.json'))).toBe(true)
  })
})
