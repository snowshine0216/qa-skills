// Task 1 (2026-07-14 parity-recall-residual follow-up): the review-only
// 96-row BCIN-8337 scope audit. Loads the REAL golden via loadGoldenLeaves
// and the REAL committed audit JSON — no mocking, no parallel
// reimplementation of the golden. Negative cases mutate a deep clone of the
// loaded audit so every assertion still starts from real, committed data.
import { describe, it, expect, beforeAll } from 'vitest'
import { readFile } from 'node:fs/promises'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadGoldenLeaves } from '../lib/goldenOracle.mjs'
import { validateScopeAudit } from './helpers/scopeAuditValidator.mjs'
import { scanForForbiddenRefs } from './helpers/forbiddenRefScanner.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const BENCHMARK_ROOT = resolve(__dirname, '..') // .../benchmarks/qa-plan-v2
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..', '..') // repo root
const AUDIT_PATH = resolve(BENCHMARK_ROOT, 'audits', 'BCIN-8337.scope-audit.json')

// Design §7: production code must never import or read the scope audit.
// These are the four surfaces the firewall test scans — scorer/lib, phase-2.5
// script lib, prompts (does not exist in this repo — the scanner skips
// nonexistent dirs rather than erroring), and the knowledge base.
const FORBIDDEN_REF_PATTERN = /BCIN-8337\.scope-audit|scopeAuditValidator/
const PRODUCTION_SCAN_DIRS = [
  resolve(BENCHMARK_ROOT, 'lib'),
  resolve(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'lib'),
  resolve(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'prompts'),
  resolve(REPO_ROOT, 'knowledge'),
]

// I/O boundary injected into the pure validator: reads a repo-relative path
// (already stripped of the `repo:` prefix and `#anchor`) as raw bytes.
async function readLocatorFile(path) {
  return readFile(resolve(REPO_ROOT, path))
}

async function loadAudit() {
  return JSON.parse(await readFile(AUDIT_PATH, 'utf8'))
}

function cloneAudit(audit) {
  return JSON.parse(JSON.stringify(audit))
}

describe('BCIN-8337 scope audit', () => {
  let goldenLeaves
  let baseAudit

  beforeAll(async () => {
    goldenLeaves = await loadGoldenLeaves('BCIN-8337')
    baseAudit = await loadAudit()
  })

  describe('positive: the real committed audit against the real golden', () => {
    it('validates with no errors', async () => {
      const result = await validateScopeAudit(baseAudit, goldenLeaves, { readLocatorFile })
      expect(result.errors).toEqual([])
      expect(result.valid).toBe(true)
    })

    it('has 96 ordered eligible rows with correct digests', async () => {
      expect(goldenLeaves).toHaveLength(96)
      expect(baseAudit.outcomes).toHaveLength(96)
      baseAudit.outcomes.forEach((outcome, i) => {
        expect(outcome.index).toBe(i + 1)
        expect(outcome.leaf).toBe(goldenLeaves[i])
        expect(outcome.outcome).toBe('eligible')
      })
      expect(baseAudit.golden_sha256).toBe('25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a')
      expect(baseAudit.sources[0].content_sha256).toMatch(/^[0-9a-f]{64}$/)
    })
  })

  describe('integration: BCIN audit shape', () => {
    it('has exactly 96 rows and decision all-leaves-eligible', () => {
      expect(baseAudit.outcomes).toHaveLength(96)
      expect(baseAudit.decision).toBe('all-leaves-eligible')
      expect(baseAudit.feature_id).toBe('BCIN-8337')
    })

    it('has exactly the seven top-level keys', () => {
      expect(Object.keys(baseAudit).sort()).toEqual(
        ['approval', 'decision', 'feature_id', 'golden_sha256', 'outcomes', 'schema_version', 'sources'].sort(),
      )
    })
  })

  describe('negative: mutated deep clones', () => {
    it('fails on a missing row', async () => {
      const audit = cloneAudit(baseAudit)
      audit.outcomes = audit.outcomes.slice(0, -1)
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /outcomes length/.test(e))).toBe(true)
    })

    it('fails on a duplicate index', async () => {
      const audit = cloneAudit(baseAudit)
      audit.outcomes[1].index = audit.outcomes[0].index
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /index/.test(e))).toBe(true)
    })

    it('fails on an extra 97th row', async () => {
      const audit = cloneAudit(baseAudit)
      audit.outcomes.push({ ...audit.outcomes[95], index: 97 })
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /beyond the golden leaf count|outcomes length/.test(e))).toBe(true)
    })

    it('fails on reordered leaves', async () => {
      const audit = cloneAudit(baseAudit)
      const swap = audit.outcomes[0].leaf
      audit.outcomes[0].leaf = audit.outcomes[1].leaf
      audit.outcomes[1].leaf = swap
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /does not match golden leaf/.test(e))).toBe(true)
    })

    it('fails on a non-eligible outcome', async () => {
      const audit = cloneAudit(baseAudit)
      audit.outcomes[10].outcome = 'excluded'
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /must be "eligible"/.test(e))).toBe(true)
    })

    it('fails on golden-digest drift', async () => {
      const audit = cloneAudit(baseAudit)
      audit.golden_sha256 = '0'.repeat(64)
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /golden_sha256/.test(e))).toBe(true)
    })

    it('fails on a broken evidence id', async () => {
      const audit = cloneAudit(baseAudit)
      audit.outcomes[0].evidence_ids = ['NOT-A-REAL-SOURCE']
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /unknown source id/.test(e))).toBe(true)
    })

    it('fails on a bad approval record', async () => {
      const audit = cloneAudit(baseAudit)
      audit.approval.status = 'pending'
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /approval\.status/.test(e))).toBe(true)
    })

    it('fails on a source content_sha256 that does not match the locator file', async () => {
      const audit = cloneAudit(baseAudit)
      audit.sources[0].content_sha256 = '1'.repeat(64)
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /content_sha256 does not match/.test(e))).toBe(true)
    })

    it('fails on an extra unexpected top-level key', async () => {
      const audit = cloneAudit(baseAudit)
      audit.extra_field = 'not allowed'
      const result = await validateScopeAudit(audit, goldenLeaves, { readLocatorFile })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => /unexpected top-level key/.test(e))).toBe(true)
    })
  })

  describe('dependency-boundary firewall', () => {
    // Positive control (mandatory): proves the scanner itself can fail before
    // trusting its zero-matches verdict on the real production directories.
    it('positive control: the scanner finds an intentionally injected forbidden reference', () => {
      const tmpDir = mkdtempSync(join(tmpdir(), 'scope-audit-firewall-'))
      try {
        writeFileSync(
          join(tmpDir, 'offender.mjs'),
          "// intentionally references scopeAuditValidator to prove the scanner can fail\n",
        )
        writeFileSync(join(tmpDir, 'clean.mjs'), '// nothing forbidden here\n')

        const matches = scanForForbiddenRefs([tmpDir], FORBIDDEN_REF_PATTERN)

        expect(matches).toHaveLength(1)
        expect(matches[0]).toMatch(/offender\.mjs:1:/)
      } finally {
        rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('skips a directory that does not exist instead of erroring or masking other matches', () => {
      const missingDir = resolve(BENCHMARK_ROOT, 'this-directory-does-not-exist')
      const tmpDir = mkdtempSync(join(tmpdir(), 'scope-audit-firewall-missing-dir-'))
      try {
        writeFileSync(join(tmpDir, 'offender.mjs'), '// references BCIN-8337.scope-audit\n')

        const matches = scanForForbiddenRefs([missingDir, tmpDir], FORBIDDEN_REF_PATTERN)

        expect(matches).toHaveLength(1)
        expect(matches[0]).toMatch(/offender\.mjs:1:/)
      } finally {
        rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('is never referenced from production scorer, phase-2.5, prompts, or knowledge paths', () => {
      const matches = scanForForbiddenRefs(PRODUCTION_SCAN_DIRS, FORBIDDEN_REF_PATTERN, REPO_ROOT)
      expect(matches).toEqual([])
    })
  })
})
