import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { QUEUE_URL, THIS_BUILD } from '../ci/fixtures/canned.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import {
  expectedExecutionIdentity,
  expectedExecutionIdentityText,
  expectedLocalRunCommand,
  formatEvidenceJson,
} from './stage4Evidence.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const EVIDENCE_DIR = resolve(SKILL_ROOT, '../../docs/evidence/qa-wdio-author-generic-v2/s4')
const CONTRACT = loadContractFixture('tc-shape')
const { sqlView } = localRunSuites()

const FORBIDDEN = Object.freeze([
  'BCED-5250',
  'ItemInfo',
  'item-description',
  'itemInfoDescription',
  'bohu_mstr',
  'auto-merge',
])

function readEvidence(name) {
  return readFileSync(resolve(EVIDENCE_DIR, name), 'utf8')
}

function assertForbidden(text) {
  for (const needle of FORBIDDEN) expect(text, needle).not.toContain(needle)
  expect(text).not.toMatch(/password=\S/)
}

describe('Stage 4 eyeball evidence', () => {
  it('E1 equals buildLocalRunCommand for the SQL View contract', () => {
    const committed = readEvidence('local-run-command.txt')
    expect(committed).toBe(expectedLocalRunCommand())
    expect(committed).toContain('reportEditor/reportSqlView.config.xml')
    expect(committed).toContain(sqlView.baseUrl)
    expect(committed).toContain('--params.credentials.username=tqmsuser')
    expect(committed).toContain('HEADLESS=1')
    expect(committed).toContain('npm run regression')
    expect(committed).toMatch(/--params\.credentials\.password=$/m)
    expect(committed).not.toContain('--tcList')
    expect(committed).not.toMatch(/spectre/i)
    assertForbidden(committed)
  })

  it('E2 equals contract + canned one-trigger identity', () => {
    const committed = readEvidence('execution-identity.json')
    const expected = expectedExecutionIdentity()
    expect(committed).toBe(expectedExecutionIdentityText())
    expect(committed).toBe(formatEvidenceJson(expected))
    expect(committed).toContain('reportSqlView.config.xml')
    expect(committed).toContain(sqlView.base)
    expect(committed).toContain(sqlView.head)
    expect(committed).toContain(CONTRACT.pr.title)
    expect(committed).toContain(QUEUE_URL)
    expect(committed).toContain(String(THIS_BUILD))
    expect(committed).toContain('queue/item/99')
    expect(JSON.parse(committed).ci.must_match.tcList).toBe('')
    expect(JSON.parse(committed).ci.trigger.Password).toBe('')
    expect(JSON.parse(committed).ci.trigger).not.toHaveProperty('ConfigFile')
    expect(JSON.parse(committed).ci.trigger).not.toHaveProperty('tcList')
    expect(JSON.parse(committed).pr.assignee).toBeNull()
    assertForbidden(committed)
  })
})
