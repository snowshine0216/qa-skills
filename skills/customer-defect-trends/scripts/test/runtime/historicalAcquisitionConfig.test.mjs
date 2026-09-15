import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import { validateHistoricalAcquisitionConfig } from '../../lib/runtime/historicalAcquisitionConfig.mjs'

const PILOTS = ['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942']
const FAMILIES = ['confluence-page', 'portal-plan', 'xmind-attachment', 'planner-plan', 'execution-source']
const DIGEST = 'a'.repeat(64)
const ref = (path) => ({ path, digest: DIGEST })

const caseRow = (caseKey) => ({
  caseKey, caseRevision: DIGEST,
  complaintIssueRef: ref(`/src/${caseKey}/issue.json`),
  complaintCommentsRef: ref(`/src/${caseKey}/comments.json`),
  sourceIssueRef: ref(`/src/${caseKey}/source.json`),
  sourceCommentsRef: ref(`/src/${caseKey}/source-comments.json`),
  source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
  cutoff: { at: '2026-01-15T12:00:00.000Z', kind: 'complaint', evidenceRef: ref(`/src/${caseKey}/cutoff.json`) },
  behaviorSources: [],
  productContext: {
    artifactRef: null, configurationRef: null, surfaceRef: null, dataUpgradeRef: null,
    missingReason: 'not-supplied',
  },
  confluence: { indexPageId: '111', targetFolder: 'QA', pageIds: ['111'], sourceEvidenceRefs: [] },
  portalLinks: [{ href: 'http://127.0.0.1/view?key=PLAN-1', provenance: { commentId: '1', locator: 'comment:1', digest: DIGEST } }],
  xmindAttachments: [],
  plannerSources: [{ sourceKey: 'BCIN-9122', runDirectory: 'runs/r1', manifestDigest: DIGEST, planPath: 'qa_plan_final.md', planDigest: DIGEST }],
  executionSources: [{ sourceKey: 'BCIN-9122', runDirectory: 'runs/r1', originalManifestDigest: DIGEST }],
  requirementSourceRefs: [{ path: `/src/${caseKey}/requirements.md`, digest: DIGEST, admission: { sourceKind: 'requirements' } }],
  sourceFamilies: FAMILIES.map((family) => ({
    family, scope: caseKey, locators: [], prerequisiteState: 'ready', reason: null, nextAction: 'retrieve',
  })),
})

function validConfig(root) {
  const planner = join(root, 'planner')
  const execution = join(root, 'execution')
  const capture = join(root, 'capture')
  mkdirSync(planner, { recursive: true })
  mkdirSync(execution, { recursive: true })
  mkdirSync(capture, { recursive: true })
  return {
    schemaVersion: 'customer-defect-trends-case-acquisition-budget/v2',
    mode: 'historical-tests',
    pilotKeys: PILOTS,
    requestCeiling: 120, elapsedMs: 900000, concurrency: 1, retryCeiling: 1,
    singleRequestTimeoutMs: 15000, requestReservation: 12, maxRedirects: 2,
    providerCeilings: {
      'confluence-page': 48, 'portal-plan': 24, 'xmind-attachment': 18, 'jira-context-delta': 18, github: 0,
    },
    pageLimits: {
      confluenceChildrenPageSize: 50, confluenceChildrenPageCeiling: 4,
      confluenceVersionsPageSize: 50, confluenceVersionsPageCeiling: 2,
      confluenceBodyPages: 12, versionsPerPage: 4, attachmentListPageSize: 50,
      attachmentListPageCeiling: 2, portalLinksPerCase: 2, attachmentsPerCase: 1,
      jiraCommentPageSize: 100, jiraCommentPageCeiling: 3,
    },
    localLimits: {
      maxRuns: 30, maxRunsPerCasePerFamily: 5, maxFiles: 120, maxFileBytes: 8388608,
      maxTotalBytes: 134217728, maxDirectoryEntries: 600, maxDirectoryDepth: 5,
      maxSourceKeys: 12, maxFolders: 36,
    },
    xmindLimits: {
      maxConversions: 6, timeoutMs: 30000, maxCompressedBytes: 8388608,
      maxUncompressedBytes: 33554432, maxEntries: 1000, maxPathSegments: 8, maxConvertedBytes: 2097152,
    },
    historical: {
      runtimeMode: 'fixture',
      runId: '2026-09-15-stage4-historical',
      sourceManifestPath: join(root, 'manifest.json'),
      sourceManifestDigest: DIGEST,
      expectedContext: {
        snapshotId: 'snap', reviewRevision: 1, lineageRevision: DIGEST,
        featureRelease: null, bundleVersion: null, caseRevision: null,
        definitionVersion: 'customer-origins/v1',
      },
      confluence: { deployment: 'cloud-v2', profileName: null, cliConfigPath: null, allowedOrigin: 'http://127.0.0.1:9' },
      portal: { allowedOrigins: ['http://127.0.0.1:9'], readPath: '/api/plan', keyQueryParameter: 'key' },
      roots: {
        primaryOutputRoot: root, plannerRoot: planner, executionRoots: [execution], captureRoot: capture,
      },
      replay: { sourceIndexes: [], requireVerifiedBytes: true, allowJiraContextDelta: false },
      requirements: { manifestPath: join(root, 'requirements.json'), manifestDigest: DIGEST, contract: 'readRequirementInventory' },
      publication: { republishOwningRelease: true, sourceBundles: [] },
      fixtureRoot: root,
    },
  }
}

describe('historical acquisition config', () => {
  it('historical config rejects unmapped sources and managed-clone roots', () => {
    const root = mkdtempSync(join(tmpdir(), 'cdt-s45-hist-config-'))
    try {
      const config = validConfig(root)
      const manifest = {
        schemaVersion: 'customer-defect-trends-historical-source-manifest/v1',
        cases: PILOTS.map((key) => caseRow(key)),
      }
      const manifestBytes = `${JSON.stringify(manifest, null, 2)}\n`
      writeFileSync(config.historical.sourceManifestPath, manifestBytes)
      const budget = {
        ...config,
        historical: { ...config.historical, sourceManifestDigest: sha256Hex(manifestBytes) },
      }
      expect(validateHistoricalAcquisitionConfig({ budget, sourceManifest: manifest })).toMatchObject({
        mode: 'historical-tests', requestCeiling: 120, concurrency: 1, retryCeiling: 1,
      })
      const unmapped = {
        ...manifest,
        cases: manifest.cases.map((row, index) => (index === 0
          ? { ...row, sourceFamilies: row.sourceFamilies.slice(1) }
          : row)),
      }
      expect(() => validateHistoricalAcquisitionConfig({ budget, sourceManifest: unmapped }))
        .toThrow(/unmapped|sourceFamilies|family/i)
      const managed = {
        ...budget,
        historical: {
          ...budget.historical,
          runtimeMode: 'production',
          fixtureRoot: null,
          roots: {
            ...budget.historical.roots,
            plannerRoot: '/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills/output/planner',
          },
        },
      }
      expect(() => validateHistoricalAcquisitionConfig({ budget: managed, sourceManifest: manifest }))
        .toThrow(/managed-clone|managed checkout|primary/i)
      expect(() => validateHistoricalAcquisitionConfig({
        budget: { ...budget, historical: { ...budget.historical, runtimeMode: 'production', fixtureRoot: root } },
        sourceManifest: manifest,
      })).toThrow(/fixtureRoot/i)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
