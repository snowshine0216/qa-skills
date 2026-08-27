import { describe, it, expect } from 'vitest'
import { nextAfterAuthor } from '../../lib/pipeline/nextAfterAuthor.mjs'

function authorOf({ status = 'in_progress', spawn, fail } = {}) {
  return {
    task: { stages: { author: { status } } },
    ...(spawn ? { spawn } : {}),
    ...(fail ? { fail } : {}),
  }
}

describe('nextAfterAuthor', () => {
  it('returns spawn when spawn is present', () => {
    expect(nextAfterAuthor(authorOf({
      spawn: { manifestPath: '/tmp/spawn_manifest_author.json' },
      fail: { stderr: 'ignored' },
      status: 'completed',
    }))).toEqual({
      action: 'spawn',
      manifestPath: '/tmp/spawn_manifest_author.json',
    })
  })

  it('returns fail when fail is present', () => {
    expect(nextAfterAuthor(authorOf({
      fail: { stderr: 'TC81200_1 is absent from spec' },
      status: 'completed',
    }))).toEqual({
      action: 'fail',
      stderr: 'TC81200_1 is absent from spec',
    })
  })

  it('returns fail when author is in_progress without spawn or fail', () => {
    expect(nextAfterAuthor(authorOf({ status: 'in_progress' }))).toEqual({
      action: 'fail',
      stderr: 'author is not complete',
    })
  })

  it('returns continue when author is completed', () => {
    expect(nextAfterAuthor(authorOf({ status: 'completed' }))).toEqual({
      action: 'continue',
    })
  })
})
