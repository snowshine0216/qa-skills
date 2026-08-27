import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { approvedPathAllowlist } from '../../lib/author/approvedPaths.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import {
  expectedAuthorDiff,
  expectedAuthorPrompt,
  expectedAuthorValidation,
  expectedSpawnManifest,
  formatEvidenceJson,
} from './stage3Evidence.mjs'

export { expectedSpawnManifest, expectedAuthorValidation }

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const EVIDENCE_DIR = resolve(SKILL_ROOT, '../../docs/evidence/qa-wdio-author-generic-v2/s3')
const CONTRACT = loadContractFixture('tc-shape')
const SPEC = CONTRACT.spec_paths[0]
const CONFIG = CONTRACT.config_path

const FORBIDDEN = Object.freeze([
  'BCED-5250',
  'ItemInfo',
  'item-description',
  'itemInfoDescription',
  'homeDashboard',
  '/Users/xuyin/Documents/Repository/web-dossier',
  'output/qa-wdio-author',
])

function readEvidence(name) {
  return readFileSync(resolve(EVIDENCE_DIR, name), 'utf8')
}

function assertForbidden(text) {
  for (const needle of FORBIDDEN) expect(text, needle).not.toContain(needle)
  expect(text).not.toMatch(/^\s*password\s*[:=]/im)
}

describe('Stage 3 eyeball evidence', () => {
  it('E1 equals buildAuthorManifest for the SQL View contract', () => {
    const committed = readEvidence('spawn_manifest_author.json')
    const prompt = readEvidence('author.prompt.txt')
    const filled = expectedAuthorPrompt()
    expect(committed).toBe(formatEvidenceJson(expectedSpawnManifest()))
    expect(prompt).toBe(filled)
    expect(committed).toContain('BCIN-9122')
    expect(committed).toContain('TC81200_1')
    expect(committed).toContain(SPEC)
    expect(committed).toContain(CONFIG)
    expect(committed).toContain('tqmsuser')
    expect(committed).toContain('refactor')
    expect(prompt).toMatch(/TDD/i)
    expect(prompt).toMatch(/permitted path/i)
    expect(prompt).toContain('tqmsuser')
    expect(prompt).toBe(JSON.parse(committed).requests[0].dispatch.args.task)
    assertForbidden(committed)
    assertForbidden(prompt)
  })

  it('E2 equals the allowlisted name-only validation report', () => {
    const committed = readEvidence('author-validation.json')
    const diff = readEvidence('author-diff.txt')
    const expected = expectedAuthorValidation()
    expect(committed).toBe(formatEvidenceJson(expected))
    expect(diff).toBe(expectedAuthorDiff())
    expect(expected.changed_paths.every((path) => expected.allowlist.includes(path))).toBe(true)
    expect(JSON.parse(committed).allowlist).toEqual(approvedPathAllowlist(CONTRACT))
    expect(JSON.parse(committed).changed_paths.every((path) => expected.allowlist.includes(path)))
      .toBe(true)
    expect(committed).toContain(SPEC)
    expect(committed).toContain(CONFIG)
    expect(diff).toContain(SPEC)
    expect(diff).not.toContain('output/qa-wdio-author')
    assertForbidden(committed)
    assertForbidden(diff)
    expect(committed).not.toMatch(/password/i)
    expect(diff).not.toMatch(/password/i)
  })
})
