import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/classification/digest.mjs'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import {
  normalizeExecutionSearch,
  projectExecutionSearch,
  projectStructuredLookupV2,
  sanitizeEvidenceText,
  sanitizeLookup,
  validateProjectedExecutionSearch,
} from '../../lib/evidence/sanitize.mjs'
import { mappedAssertions, privateLookupSource, supportedAttempts } from './fixtures/coverageCells.mjs'

describe('INT-04 evidence sanitization', () => {
  it('INT-04 strips credentials, customer names, and INC from persisted evidence text', () => {
    const raw = [
      '# QA Plan',
      'password: secret',
      'Authorization: Bearer abc',
      'Acme Fixture Co reported INC12345',
    ].join('\n')
    const sanitized = sanitizeEvidenceText(raw, ['Acme Fixture Co'])
    expect(sanitized).not.toContain('secret')
    expect(sanitized).not.toContain('Bearer abc')
    expect(sanitized).not.toContain('Acme Fixture Co')
    expect(sanitized).not.toMatch(/INC12345/i)
    expect(sanitized).toContain('password: [REDACTED]')
    expect(sanitized).toContain('Authorization: [REDACTED]')
  })

  it('INT-04 sanitizes lookup payloads without storing unsanitized bodies', () => {
    const lookup = sanitizeLookup({
      schemaVersion: 'customer-defect-trends-evidence-lookup/v1',
      sources: [{
        text: 'password: secret\nAuthorization: Bearer abc\nAcme Fixture Co INC12345',
      }],
      unknown: { reason: 'see INC12345', nextAction: 'ask Acme Fixture Co' },
    }, ['Acme Fixture Co'])
    const payload = JSON.stringify(lookup)
    expect(payload).not.toContain('secret')
    expect(payload).not.toContain('Bearer abc')
    expect(payload).not.toContain('Acme Fixture Co')
    expect(payload).not.toMatch(/INC12345/i)
  })

  it('structured lookup redaction preserves private source bytes and compound identity', () => {
    const source = privateLookupSource()
    const sourceBytes = canonicalJson(source)
    const sourceDigest = sha256Hex(sourceBytes)
    const projected = projectStructuredLookupV2({ source, names: [] })
    expect(canonicalJson(source)).toBe(sourceBytes)
    expect(source.content.text).toContain('qa@example.com')
    expect(source.content.text).toContain('sk-live-secret-value')
    expect(projected.sourceDigest).toBe(sourceDigest)
    expect(projected.projectionDigest).toMatch(/^[a-f0-9]{64}$/)
    expect(projected.projectionDigest).not.toBe(sourceDigest)
    expect(JSON.stringify(projected)).not.toContain('qa@example.com')
    expect(JSON.stringify(projected)).not.toContain('sk-live-secret-value')
    expect(JSON.stringify(projected)).not.toContain('/Users/xuyin/.private/capture.json')
    expect(projected.testEvidence.cells[0].id).toBe(source.testEvidence.cells[0].id)
    expect(projected.testEvidence.cells[0].assertionIds).toEqual(source.testEvidence.cells[0].assertionIds)
    expect(projected.testEvidence.cells[0].attemptIds).toEqual(source.testEvidence.cells[0].attemptIds)
    expect(projected.testEvidence.cells[0].assertionIds).toEqual([mappedAssertions()[0].assertionRef])
    expect(projected.testEvidence.cells[0].attemptIds).toEqual([supportedAttempts()[0].attemptRef])
    const throughSanitize = sanitizeLookup(source, [])
    expect(canonicalJson(throughSanitize)).not.toBe(sourceBytes)
    expect(canonicalJson(source)).toBe(sourceBytes)
  })

  it('public execution search preserves unknown status without exposing private root or run locators', () => {
    const privateRoot = '/Users/xuyin/secret/qa-browser-test'
    const runLocator = '/Users/xuyin/secret/qa-browser-test/BCIN-9122/runs/20260817T050707Z-24a6b8f8'
    const runtime = {
      schemaVersion: 'cdt-historical-search-provenance/v1',
      status: 'truncated',
      reason: 'max-runs',
      complete: true,
      inventoryComplete: true,
      truncated: true,
      scope: {
        featureKey: 'BCIN-9122',
        sourceRootIds: [privateRoot],
        inspectedRunIds: [runLocator],
        skippedRunIds: [],
        missingDimensions: [],
        localPaths: [privateRoot],
      },
      limits: { maxRuns: 1, maxFiles: 120 },
      requestCount: 5,
      pageCount: 0,
      itemCount: 3,
      contentDigests: [{
        representation: 'local-file',
        contentDigest: 'ab'.repeat(32),
        byteLength: 12,
        wireBytesDigest: null,
        sanitizedDerivativeDigest: null,
      }],
      acquisitionProvenance: {
        sourceRoot: privateRoot,
        runDirectory: runLocator,
        ioCounts: { directoryList: 1, fileRead: 4, providerRequest: 0 },
      },
      journal: { events: [{ id: 'secret-event' }] },
      query: { path: privateRoot },
    }
    const normalized = normalizeExecutionSearch(runtime)
    expect(normalized.complete).toBe(false)
    expect(normalized.inventoryComplete).toBe(false)
    expect(() => validateProjectedExecutionSearch({
      ...runtime,
      complete: true,
      inventoryComplete: true,
      truncated: true,
    })).toThrow()
    const projected = projectExecutionSearch(runtime)
    expect(projected.schemaVersion).toBe('cdt-historical-search-provenance/v1')
    expect(projected.status).toBe('truncated')
    expect(projected.complete).toBe(false)
    expect(projected.inventoryComplete).toBe(false)
    expect(Object.keys(projected).sort()).toEqual([
      'complete', 'contentDigests', 'inventoryComplete', 'itemCount', 'limits',
      'pageCount', 'reason', 'requestCount', 'schemaVersion', 'scope', 'status', 'truncated',
    ])
    const payload = JSON.stringify(projected)
    expect(payload).not.toContain(privateRoot)
    expect(payload).not.toContain(runLocator)
    expect(payload).not.toContain('/Users/xuyin')
    expect(payload).not.toContain('acquisitionProvenance')
    expect(projected.scope.sourceRootIds.every((id) => /^[a-f0-9]{64}$/.test(id))).toBe(true)
    expect(projected.scope.inspectedRunIds.every((id) => /^[a-f0-9]{64}$/.test(id))).toBe(true)
    const omitted = projectExecutionSearch(undefined)
    expect(omitted.status).toBe('not-attempted')
    expect(omitted.query).toBeUndefined()
    expect(omitted.requestCount).toBe(0)
    const legacy = projectExecutionSearch({})
    expect(legacy.reason).toBe('search-telemetry-unavailable')
    expect(legacy.complete).toBe(false)
    expect(legacy.inventoryComplete).toBe(false)
    expect(legacy.requestCount).toBeNull()
  })
})
