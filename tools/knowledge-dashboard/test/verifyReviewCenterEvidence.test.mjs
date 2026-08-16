import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { reviewCenterAcceptanceEvidence } from './reviewCenterAcceptanceEvidence.mjs'
import { verifyReviewCenterEvidence } from './verifyReviewCenterEvidence.mjs'
import { createVerificationReceipt, REVIEW_CENTER_EVIDENCE_PATHS } from './verificationReceipt.mjs'

const roots = []
const reviewedCommit = 'a'.repeat(40)
const browserProofTitles = [...new Set(reviewCenterAcceptanceEvidence.flatMap(item => (Array.isArray(item.proof) ? item.proof : [item.proof]))
  .filter(proof => proof.source_file?.endsWith('reviewCenter.browser.test.mjs')).map(proof => proof.test_title))]
const sheets = ['desktop-dark', 'desktop-light', 'tablet-dark', 'tablet-light', 'mobile-dark', 'mobile-light']
const completeA11y = () => {
  const viewports = ['desktop', 'tablet', 'mobile']
  const themes = ['dark', 'light']
  const actionProof = Object.freeze({ initial_textarea_focus: true, reverse_wrap: true, forward_wrap: true, close_returns_to_trigger: true })
  const geometry = viewports.flatMap(viewport => themes.map(theme => ({
    viewport, theme, row_containment_valid: true, dialog_layout_valid: true, heading_close_overlap_px: 0,
  })))
  const states = ['Inventory', 'Review Center', 'Sync', 'Evaluations', 'Golden Plans', 'Retrieval lab', 'Glossary', 'Activity', 'Artifact detail', 'Review action', 'Evaluation detail', 'Golden Plan detail', 'Golden exact component']
  return {
    schema_version: 6,
    checked_states: 78,
    serious_or_critical: 0,
    total_violations: 0,
    maximum_horizontal_overflow_px: 0,
    undersized_target_count: 0,
    review_center_interactions: {
      actions: Object.fromEntries(['promote', 'approve', 'request-changes', 'reject', 'feedback'].map(action => [action, actionProof])),
      success: { initial_status_region_count: 0, status_region_count: 1, meaningful_dynamic_announcements: 1, banner_close_focused: true, keyboard_banner_close: true },
    },
    interaction_valid: true,
    review_center_geometry: geometry,
    valid: true,
    results: viewports.flatMap(viewport => themes.flatMap(theme => states.map(state => ({
      viewport, theme, state, violations: [], serious_or_critical: [], horizontal_overflow_px: 0, targets: [{ selector: '[data-primary-target]', width: 44, height: 44, valid: true }],
    })))),
  }
}
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'review-center-evidence-'))
  roots.push(root)
  return root
}
const writeFixture = root => {
  mkdirSync(join(root, 'contact-sheets'), { recursive: true })
  sheets.forEach(name => writeFileSync(join(root, 'contact-sheets', `review-center-${name}.png`), 'png'))
  ;['review-center-queue.png', 'review-center-snapshot.txt'].forEach(name => writeFileSync(join(root, name), name))
  writeFileSync(join(root, 'results.json'), JSON.stringify({ status: 'passed', summary: { complete: true }, tests: browserProofTitles.map(title => ({ title, status: 'passed' })) }))
  writeFileSync(join(root, 'console.txt'), 'Unexpected console diagnostics: 0')
  writeFileSync(join(root, 'failed-requests.json'), '[]')
  writeFileSync(join(root, 'a11y.json'), JSON.stringify(completeA11y()))
  writeFileSync(join(root, 'acceptance-evidence.json'), JSON.stringify(reviewCenterAcceptanceEvidence))
  const unitProofs = reviewCenterAcceptanceEvidence.flatMap(item => (Array.isArray(item.proof) ? item.proof : [item.proof]))
    .filter(proof => proof.source_file && !proof.source_file.endsWith('reviewCenter.browser.test.mjs'))
  const bySource = Map.groupBy(unitProofs, proof => proof.source_file)
  const unitResults = {
    success: true, numTotalTests: unitProofs.length, numPassedTests: unitProofs.length, numFailedTests: 0,
    testResults: [...bySource].map(([sourceFile, proofs]) => ({
      name: sourceFile, status: 'passed',
      assertionResults: proofs.map(proof => ({ title: proof.test_title, status: 'passed' })),
    })),
  }
  const unitBytes = Buffer.from(JSON.stringify(unitResults))
  writeFileSync(join(root, 'unit-results.json'), unitBytes)
  writeFileSync(join(root, 'review-summary.md'), reviewCenterAcceptanceEvidence.map(item => (
    `Acceptance criterion ${item.id}: ${item.criterion}\nProof: ${(Array.isArray(item.proof) ? item.proof : [item.proof]).map(proof => proof.assertion).join('\nProof: ')}`
  )).join('\n\n'))
  const evidenceFiles = Object.fromEntries(REVIEW_CENTER_EVIDENCE_PATHS.map(path => [path, readFileSync(join(root, path))]))
  writeFileSync(join(root, 'verification-receipt.json'), JSON.stringify(createVerificationReceipt({
    commit: reviewedCommit, command: 'npx vitest run focused --reporter=json', exitStatus: 0,
    passed: unitResults.numPassedTests, failed: 0, timestamp: '2026-08-08T00:00:00.000Z',
    evidenceFiles,
  })))
}
const verify = (root, options = {}) => verifyReviewCenterEvidence(root, { commit: reviewedCommit, ...options })

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('verifyReviewCenterEvidence', () => {
  it('maps browser proofs only to the canonical release browser result source', () => {
    const sources = reviewCenterAcceptanceEvidence
      .flatMap(item => (Array.isArray(item.proof) ? item.proof : [item.proof]))
      .map(proof => proof.source_file)
      .filter(sourceFile => sourceFile?.endsWith('.browser.test.mjs'))
    expect(new Set(sources)).toEqual(new Set(['tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs']))
  })

  it('accepts a complete exact map', async () => {
    const root = freshRoot()
    writeFixture(root)
    await expect(verify(root)).resolves.toMatchObject({ ok: true, acceptanceIds: Array.from({ length: 32 }, (_, index) => index + 1) })
  })

  it('resolves the main evidence root once per verification', async () => {
    const root = freshRoot()
    writeFixture(root)
    let resolutions = 0

    await expect(verify(root, {
      resolveMainRoot: () => {
        resolutions += 1
        return process.cwd()
      },
    })).resolves.toMatchObject({ ok: true })

    expect(resolutions).toBe(1)
  })

  it('rejects a bare valid a11y flag without the required accessibility evidence', async () => {
    const root = freshRoot()
    writeFixture(root)
    writeFileSync(join(root, 'a11y.json'), JSON.stringify({ valid: true }))
    await expect(verify(root)).resolves.toMatchObject({
      ok: false,
      errors: expect.arrayContaining([expect.stringContaining('a11y evidence')]),
    })
  })

  it('rejects duplicate state identities and any axe severity', async () => {
    const root = freshRoot(); writeFixture(root)
    const report = completeA11y()
    report.results[1] = { ...report.results[0] }
    report.results[2].violations = [{ id: 'minor-color', impact: 'minor', targets: ['button'] }]
    report.total_violations = 1
    writeFileSync(join(root, 'a11y.json'), JSON.stringify(report))
    await expect(verify(root)).resolves.toMatchObject({ ok: false, errors: expect.arrayContaining([expect.stringContaining('a11y evidence')]) })
  })

  it('rejects row overflow and dialog collision accessibility evidence', async () => {
    const root = freshRoot(); writeFixture(root)
    const report = completeA11y()
    report.review_center_geometry[1] = {
      ...report.review_center_geometry[1],
      row_containment_valid: false,
      dialog_layout_valid: false,
      heading_close_overlap_px: 4,
    }
    writeFileSync(join(root, 'a11y.json'), JSON.stringify(report))

    await expect(verify(root)).resolves.toMatchObject({
      ok: false,
      errors: expect.arrayContaining([expect.stringContaining('a11y evidence')]),
    })
  })

  it('maps Approve to durable transition and the immutable-staging processor proof', () => {
    const criterion = reviewCenterAcceptanceEvidence.find(item => item.id === 5)
    const proofs = Array.isArray(criterion?.proof) ? criterion.proof : [criterion?.proof]
    expect(proofs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        source_file: 'tools/knowledge-dashboard/test/reviewTransitionService.test.mjs',
        test_title: 'serializes concurrent identical requests to one append and a completed replay',
      }),
      expect.objectContaining({
        source_file: 'skills/strategy-knowledge/scripts/test/process/processingWorkflow.test.mjs',
        test_title: 'preserves the Review Center immutable staging baseline after processing',
        assertion: expect.stringMatching(/processor preserves.*staging bytes/i),
      }),
    ]))
  })

  it('maps Draft actions and repair recovery to exact executable assertions', () => {
    const draft = reviewCenterAcceptanceEvidence.find(item => item.id === 1)
    expect(draft?.criterion).toContain('direct Promote, Request changes, and Reject')
    expect(draft?.proof.assertion).toContain('direct Promote, Request changes, and Reject')
    const repairProofs = reviewCenterAcceptanceEvidence.find(item => item.id === 32)?.proof
    expect(repairProofs).toEqual(expect.arrayContaining([
      expect.objectContaining({ test_title: 'accepts only a separately validated replacement for committed corruption' }),
      expect.objectContaining({ test_title: 'reconciles durable effects, rebuilds projection, appends recovery, and writes a durable report' }),
      expect.objectContaining({ test_title: 'derives one deterministic recovery event ID from the repair and validated journal' }),
    ]))
  })

  it('rejects missing or failed unit proof results', async () => {
    const root = freshRoot()
    writeFixture(root)
    const path = join(root, 'unit-results.json')
    const results = JSON.parse(require('node:fs').readFileSync(path))
    const proof = results.testResults[0].assertionResults[0]
    proof.status = 'failed'
    results.success = false
    results.numPassedTests -= 1
    results.numFailedTests = 1
    writeFileSync(path, JSON.stringify(results))

    await expect(verify(root)).resolves.toMatchObject({
      ok: false, errors: expect.arrayContaining([expect.stringContaining('unit results')]),
    })
  })

  it('rejects a receipt for another commit or altered unit log', async () => {
    const root = freshRoot()
    writeFixture(root)
    await expect(verify(root, { commit: 'b'.repeat(40) })).resolves.toMatchObject({
      ok: false, errors: expect.arrayContaining([expect.stringContaining('verification receipt')]),
    })
    writeFileSync(join(root, 'unit-results.json'), '{}')
    await expect(verify(root)).resolves.toMatchObject({
      ok: false, errors: expect.arrayContaining([expect.stringContaining('verification receipt')]),
    })
  })

  it('reports the exact JSON path and parse failure for corrupt evidence', async () => {
    const root = freshRoot()
    writeFixture(root)
    const path = join(root, 'results.json')
    writeFileSync(path, '{not json')

    const result = await verify(root)

    expect(result).toMatchObject({ ok: false })
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(new RegExp(`results\\.json.*(?:Expected|Unexpected)|(?:Expected|Unexpected).*results\\.json`)),
    ]))
    expect(result.errors.some(error => error.includes(path))).toBe(true)
  })

  it('reports the exact directory path and filesystem failure for absent contact sheets', async () => {
    const root = freshRoot()
    writeFixture(root)
    const path = join(root, 'contact-sheets')
    rmSync(path, { recursive: true, force: true })

    const result = await verify(root)

    expect(result).toMatchObject({ ok: false })
    expect(result.errors.some(error => error.includes(path) && /ENOENT|no such file/i.test(error))).toBe(true)
  })

  it('reports the exact JSON path and filesystem failure for missing evidence', async () => {
    const root = freshRoot()
    writeFixture(root)
    const path = join(root, 'results.json')
    unlinkSync(path)

    const result = await verify(root)

    expect(result).toMatchObject({ ok: false })
    expect(result.errors.some(error => error.includes(path) && /ENOENT|no such file/i.test(error))).toBe(true)
  })

  it('reports the exact contact-sheet path and filesystem failure for a missing sheet', async () => {
    const root = freshRoot()
    writeFixture(root)
    const path = join(root, 'contact-sheets', 'review-center-mobile-light.png')
    unlinkSync(path)

    const result = await verify(root)

    expect(result).toMatchObject({ ok: false })
    expect(result.errors.some(error => error.includes(path) && /ENOENT|no such file/i.test(error))).toBe(true)
  })

  ;[
    ['browser results', 'results.json'],
    ['accessibility report', 'a11y.json'],
    ['contact sheet', 'contact-sheets/review-center-mobile-light.png'],
  ].forEach(([name, path]) => it(`rejects byte-tampered ${name} through the evidence receipt`, async () => {
    const root = freshRoot()
    writeFixture(root)
    writeFileSync(join(root, path), Buffer.concat([readFileSync(join(root, path)), Buffer.from('\n')]))
    await expect(verify(root)).resolves.toMatchObject({
      ok: false, errors: expect.arrayContaining([expect.stringContaining('verification receipt')]),
    })
  }))

  ;[
    ['partial browser results', root => writeFileSync(join(root, 'results.json'), JSON.stringify({ status: 'passed', summary: { complete: true }, tests: [browserProofTitles[0]] })), 'browser results'],
    ['failed browser result', root => writeFileSync(join(root, 'results.json'), JSON.stringify({ status: 'passed', summary: { complete: true }, tests: browserProofTitles.map(title => ({ title, status: title === browserProofTitles[0] ? 'failed' : 'passed' })) })), 'browser results'],
    ['invalid a11y', root => writeFileSync(join(root, 'a11y.json'), JSON.stringify({ valid: false })), 'a11y evidence'],
    ['console diagnostic', root => writeFileSync(join(root, 'console.txt'), 'Unexpected console diagnostics: 1'), 'console diagnostics'],
    ['missing contact sheet', root => unlinkSync(join(root, 'contact-sheets', 'review-center-mobile-light.png')), 'contact sheets'],
    ['duplicate acceptance ID', root => { const path = join(root, 'acceptance-evidence.json'); const value = JSON.parse(require('node:fs').readFileSync(path)); value[31].id = 31; writeFileSync(path, JSON.stringify(value)) }, 'acceptance mappings'],
    ['missing raw screenshot', root => unlinkSync(join(root, 'review-center-queue.png')), 'missing review-center-queue.png'],
    ['missing raw snapshot', root => unlinkSync(join(root, 'review-center-snapshot.txt')), 'missing review-center-snapshot.txt'],
    ['empty raw screenshot', root => writeFileSync(join(root, 'review-center-queue.png'), ''), 'missing review-center-queue.png'],
    ['empty raw snapshot', root => writeFileSync(join(root, 'review-center-snapshot.txt'), ''), 'missing review-center-snapshot.txt'],
    ['invalid unit results', root => writeFileSync(join(root, 'unit-results.json'), '{'), 'unit results'],
    ['missing unit results', root => unlinkSync(join(root, 'unit-results.json')), 'missing unit-results.json'],
    ['missing verification receipt', root => unlinkSync(join(root, 'verification-receipt.json')), 'missing verification-receipt.json'],
  ].forEach(([name, mutate, expected]) => it(`rejects ${name}`, async () => {
    const root = freshRoot()
    writeFixture(root)
    mutate(root)
    await expect(verify(root)).resolves.toMatchObject({ ok: false, errors: expect.arrayContaining([expect.stringContaining(expected)]) })
  }))
})
