import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { preflightPaths, readCausationArtifacts } from '../../lib/publish/causation-preflight.mjs'
import { reproducedCommentDraft } from '../draft/comment-draft.mjs'
import { baseLedger, provenRegressionLedger } from '../causation/fixtures.mjs'

const temps = []
const PREFLIGHT = fileURLToPath(new URL('../../lib/publish/causation-preflight.mjs', import.meta.url))
const EVIDENCE_FILES = fileURLToPath(new URL('../../lib/publish/evidence-files.mjs', import.meta.url))

function tempDir(prefix = 'cda-preflight-') {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  temps.push(dir)
  return dir
}

function writeArtifact(root, locator, content = 'captured evidence') {
  const path = join(root, locator.replace(/#.*$/, '').replace(/:\d+(?:-\d+)?$/, ''))
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function materializeBaseEvidence(root) {
  for (const locator of [
    'requirements/supported-behavior.md',
    'inhouse/repro.png',
    'src/guard.ts:10',
    'analysis/git-blame-guard.txt',
  ]) writeArtifact(root, locator)
}

function materializeProvenEvidence(root) {
  for (const locator of [
    'requirements/supported-behavior.md',
    'inhouse/repro.png',
    'analysis/git-blame-guard.txt',
    'good/repro.png',
    'bad/repro.png',
    'diff/pr-10.patch',
    'tests/setting-control.txt',
    'tests/revert-pr-10.txt',
    'src/resize.ts:20',
    'src/load.ts:30',
    'comparisons/first-bad-window.md',
    'deploy/prod-b.txt',
  ]) writeArtifact(root, locator)
}

function writeArtifacts(root, ledger) {
  const findingsPath = join(root, 'analysis', 'jira-comment.md')
  const causationPath = join(root, 'analysis', 'causation.json')
  mkdirSync(dirname(findingsPath), { recursive: true })
  writeFileSync(findingsPath, reproducedCommentDraft(ledger))
  writeFileSync(causationPath, JSON.stringify(ledger, null, 2))
  return { findingsPath, causationPath }
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

describe('preflightPaths evidence boundary', () => {
  it('reads every materialized run-root-relative proof artifact', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root })).not.toThrow()
  })

  it('loads a sibling complaint lock and fails when Investigation result omits lock.primary', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    const paths = writeArtifacts(root, ledger)
    expect(readCausationArtifacts(paths).lock).toBeNull()
    writeFileSync(join(root, 'analysis', 'complaint-lock.json'), JSON.stringify({
      schemaVersion: 1,
      primary: {
        surface: 'authoring',
        objectKind: 'grid',
        objectId: null,
        symptom: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
        evidence: ['ticket/description.md'],
      },
      secondary: [{
        surface: 'consumption',
        objectKind: 'field-group',
        objectId: '2B9B600F5D486487DD4E50A46B5C63B6',
        symptom: 'Submit highlights the whole Approval Comments column',
        evidence: ['ticket/description.md'],
      }],
    }))
    expect(readCausationArtifacts(paths).lock.primary.surface).toBe('authoring')
    expect(() => preflightPaths({ ...paths, runRoot: root }))
      .toThrow(/Investigation result first paragraph must restate lock\.primary/)
  })

  it('emits the exact validated findings bytes from the preflight CLI', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    const paths = writeArtifacts(root, ledger)
    const expected = readFileSync(paths.findingsPath)

    const result = spawnSync(process.execPath, [PREFLIGHT, paths.findingsPath, paths.causationPath], {
      encoding: null,
      timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toEqual(expected)
    expect(result.stderr.length).toBe(0)
  })

  it.each(['findings', 'causation'])('rejects oversized %s before reading it', (artifact) => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    const paths = writeArtifacts(root, ledger)
    truncateSync(artifact === 'findings' ? paths.findingsPath : paths.causationPath, (5 * 1024 * 1024) + 1)

    expect(() => preflightPaths({ ...paths, runRoot: root }))
      .toThrow(new RegExp(`${artifact} artifact exceeds the 5 MiB limit`))
  })

  it('uses a bounded one-byte readability probe for evidence files', () => {
    const source = readFileSync(EVIDENCE_FILES, 'utf8')
    expect(source).not.toContain('readFileSync(realArtifact)')
    expect(source).toMatch(/readSync\([^\n]+,\s*0,\s*1,\s*0\)/)
  })

  it('rejects a missing proof artifact', () => {
    const root = tempDir()
    const ledger = baseLedger()

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root }))
      .toThrow(/missing evidence artifact/)
  })

  it('rejects a remote URL without a captured local artifact in the same evidence field', () => {
    const root = tempDir()
    const ledger = baseLedger({
      expectedContractEvidence: ['https://docs.example/product-contract'],
    })
    materializeBaseEvidence(root)

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root }))
      .toThrow(/remote evidence URL requires a captured local artifact/)
  })

  it('accepts a remote URL paired with a readable anchored local capture', () => {
    const root = tempDir()
    const ledger = baseLedger({
      expectedContractEvidence: [
        'https://docs.example/product-contract',
        'requirements/supported-behavior.md#contract',
      ],
    })
    materializeBaseEvidence(root)

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root })).not.toThrow()
  })

  it('rejects traversal outside the run root', () => {
    const root = tempDir()
    const ledger = baseLedger({
      observedFacts: [{ id: 'fact-1', statement: 'The action fails.', evidence: ['../outside.png'] }],
    })
    materializeBaseEvidence(root)

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root }))
      .toThrow(/evidence locator escapes the run root/)
  })

  it('rejects a symlink whose target escapes the run root', () => {
    const root = tempDir()
    const outside = tempDir('cda-outside-')
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    writeFileSync(join(outside, 'capture.png'), 'outside')
    rmSync(join(root, 'inhouse', 'repro.png'))
    symlinkSync(join(outside, 'capture.png'), join(root, 'inhouse', 'repro.png'))

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root }))
      .toThrow(/evidence symlink escapes the run root/)
  })

  it('requires findings and causation to share one directory named analysis', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    const paths = writeArtifacts(root, ledger)
    const otherCausation = join(root, 'other', 'causation.json')
    mkdirSync(dirname(otherCausation), { recursive: true })
    writeFileSync(otherCausation, JSON.stringify(ledger, null, 2))

    expect(() => preflightPaths({
      findingsPath: paths.findingsPath,
      causationPath: otherCausation,
      runRoot: root,
    })).toThrow(/findings and causation must share the same analysis directory/)
  })

  it('rejects a causation symlink whose physical parent belongs to another run', () => {
    const root = tempDir()
    const otherRoot = tempDir('cda-other-run-')
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    const paths = writeArtifacts(root, ledger)
    const otherPaths = writeArtifacts(otherRoot, ledger)
    rmSync(paths.causationPath)
    symlinkSync(otherPaths.causationPath, paths.causationPath)

    expect(() => preflightPaths({ ...paths, runRoot: root }))
      .toThrow(/findings and causation must share the same physical analysis directory/)
  })

  it('requires the artifact directory to be named analysis', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    const findingsPath = join(root, 'jira-comment.md')
    const causationPath = join(root, 'causation.json')
    writeFileSync(findingsPath, reproducedCommentDraft(ledger))
    writeFileSync(causationPath, JSON.stringify(ledger, null, 2))

    expect(() => preflightPaths({ findingsPath, causationPath, runRoot: root }))
      .toThrow(/findings and causation must be inside a directory named analysis/)
  })

  it('does not let explicit runRoot override the analysis parent identity', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)

    expect(() => preflightPaths({
      ...writeArtifacts(root, ledger),
      runRoot: dirname(root),
    })).toThrow(/explicit runRoot must equal the parent of the analysis directory/)
  })

  it.each([
    'analysis/jira-comment.md',
    'analysis/causation.json',
  ])('rejects proof evidence that references a publish artifact: %s', (locator) => {
    const root = tempDir()
    const ledger = baseLedger({
      observedFacts: [{ id: 'fact-1', statement: 'The action fails.', evidence: [locator] }],
    })
    materializeBaseEvidence(root)

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root }))
      .toThrow(/evidence cannot reference findings or causation artifacts/)
  })

  it('rejects a hardlinked findings file used as evidence', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    const paths = writeArtifacts(root, ledger)
    const evidencePath = join(root, 'inhouse', 'repro.png')
    rmSync(evidencePath)
    linkSync(paths.findingsPath, evidencePath)

    expect(() => preflightPaths({ ...paths, runRoot: root }))
      .toThrow(/evidence cannot reference findings or causation artifacts/)
  })

  it('rejects hardlinked good and bad evidence as the same physical artifact', () => {
    const root = tempDir()
    const ledger = provenRegressionLedger()
    materializeProvenEvidence(root)
    const paths = writeArtifacts(root, ledger)
    const badEvidence = join(root, 'bad', 'repro.png')
    rmSync(badEvidence)
    linkSync(join(root, 'good', 'repro.png'), badEvidence)

    expect(() => preflightPaths({ ...paths, runRoot: root }))
      .toThrow(/good and bad evidence must be physically distinct/)
  })

  it('rejects hardlinked supported and falsified evidence as the same physical artifact', () => {
    const root = tempDir()
    const ledger = provenRegressionLedger()
    materializeProvenEvidence(root)
    const paths = writeArtifacts(root, ledger)
    const falsifiedEvidence = join(root, 'tests', 'setting-control.txt')
    rmSync(falsifiedEvidence)
    linkSync(join(root, 'diff', 'pr-10.patch'), falsifiedEvidence)

    expect(() => preflightPaths({ ...paths, runRoot: root }))
      .toThrow(/supported and falsified evidence must be physically distinct/)
  })

  it('rejects a discriminating artifact that is the causation ledger itself', () => {
    const root = tempDir()
    const ledger = baseLedger({
      discriminatingTests: [{
        id: 'test-1',
        hypothesisIds: ['hyp-1'],
        outcome: 'The control result is recorded.',
        evidence: ['analysis/causation.json'],
      }],
    })
    materializeBaseEvidence(root)

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root }))
      .toThrow(/discriminating and counterfactual evidence cannot be the causation ledger/)
  })

  it('rejects an empty evidence artifact', () => {
    const root = tempDir()
    const ledger = baseLedger()
    materializeBaseEvidence(root)
    writeFileSync(join(root, 'requirements', 'supported-behavior.md'), '')

    expect(() => preflightPaths({ ...writeArtifacts(root, ledger), runRoot: root }))
      .toThrow(/evidence artifact is empty/)
  })
})
