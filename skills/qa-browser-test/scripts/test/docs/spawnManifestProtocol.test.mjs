import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const repoRoot = resolve(skillRoot, '..', '..')
const SKILL_MD = resolve(skillRoot, 'SKILL.md')
const GROK_DISPATCH_DOC = resolve(repoRoot, 'docs/reference/grok-subagent-dispatch.md')

function readUtf8(path) {
  return readFileSync(path, 'utf8')
}

function assertSpawnManifestProtocolDocs(text) {
  expect(text).toMatch(/mark-dispatched[\s\S]{0,80}before spawn/)
  expect(text).toMatch(
    /serial lanes[\s\S]{0,160}`--resume`[\s\S]{0,80}immediately|serial lanes[\s\S]{0,160}immediately[\s\S]{0,80}`--resume`/i,
  )
  expect(text).toContain('parent_idle_after_spawn')
}

describe('spawn-manifest protocol docs', () => {
  it('docs mention mark-dispatched before spawn and immediate resume', () => {
    assertSpawnManifestProtocolDocs(readUtf8(SKILL_MD))
    assertSpawnManifestProtocolDocs(readUtf8(GROK_DISPATCH_DOC))
  })
})
