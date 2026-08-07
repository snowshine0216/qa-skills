import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { reviewCenterAcceptanceEvidence } from './reviewCenterAcceptanceEvidence.mjs'
import { verifyReviewCenterEvidence } from './verifyReviewCenterEvidence.mjs'

const roots = []
const browserProofTitles = [...new Set(reviewCenterAcceptanceEvidence.flatMap(item => (Array.isArray(item.proof) ? item.proof : [item.proof]))
  .filter(proof => proof.source_file?.endsWith('reviewCenter.browser.test.mjs')).map(proof => proof.test_title))]
const sheets = ['desktop-dark', 'desktop-light', 'tablet-dark', 'tablet-light', 'mobile-dark', 'mobile-light']
const completeA11y = () => {
  const viewports = ['desktop', 'tablet', 'mobile']
  const themes = ['dark', 'light']
  const actionProof = Object.freeze({ initial_textarea_focus: true, reverse_wrap: true, forward_wrap: true, close_returns_to_trigger: true })
  return {
    schema_version: 6,
    checked_states: 78,
    serious_or_critical: 0,
    maximum_horizontal_overflow_px: 0,
    undersized_target_count: 0,
    review_center_interactions: {
      actions: Object.fromEntries(['promote', 'approve', 'request-changes', 'reject', 'feedback'].map(action => [action, actionProof])),
      success: { initial_status_region_count: 0, status_region_count: 1, meaningful_dynamic_announcements: 1, banner_close_focused: true, keyboard_banner_close: true },
    },
    interaction_valid: true,
    valid: true,
    results: Array.from({ length: 78 }, (_, index) => ({
      viewport: viewports[index % viewports.length], theme: themes[index % themes.length],
      state: 'Review Center', serious_or_critical: [], horizontal_overflow_px: 0, targets: [{ width: 44, height: 44, valid: true }],
    })),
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
  writeFileSync(join(root, 'review-summary.md'), reviewCenterAcceptanceEvidence.map(item => (
    `Acceptance criterion ${item.id}: ${item.criterion}\nProof: ${(Array.isArray(item.proof) ? item.proof : [item.proof]).map(proof => proof.assertion).join('\nProof: ')}`
  )).join('\n\n'))
}

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('verifyReviewCenterEvidence', () => {
  it('accepts a complete exact map', async () => {
    const root = freshRoot()
    writeFixture(root)
    await expect(verifyReviewCenterEvidence(root)).resolves.toMatchObject({ ok: true, acceptanceIds: Array.from({ length: 32 }, (_, index) => index + 1) })
  })

  it('rejects a bare valid a11y flag without the required accessibility evidence', async () => {
    const root = freshRoot()
    writeFixture(root)
    writeFileSync(join(root, 'a11y.json'), JSON.stringify({ valid: true }))
    await expect(verifyReviewCenterEvidence(root)).resolves.toMatchObject({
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
  ].forEach(([name, mutate, expected]) => it(`rejects ${name}`, async () => {
    const root = freshRoot()
    writeFixture(root)
    mutate(root)
    await expect(verifyReviewCenterEvidence(root)).resolves.toMatchObject({ ok: false, errors: expect.arrayContaining([expect.stringContaining(expected)]) })
  }))
})
