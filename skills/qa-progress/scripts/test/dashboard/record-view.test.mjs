import { expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'

const asset = name => readFileSync(new URL(`../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
function view() {
  const dom = new JSDOM('<!doctype html>', { runScripts: 'outside-only' })
  runInContext(asset('render.js'), dom.getInternalVMContext())
  runInContext(asset('record-view.js'), dom.getInternalVMContext())
  return { dom, render: dom.window.qaRecordView }
}
const base = { id: 'jira:1', key: 'SYN-1', stream: 'rtt', kind: 'verification', revision: 2,
  rawValue: null, effectiveValue: null, eventTime: '2026-10-27T01:00:00Z', evidence: null,
  identity: { state: 'resolved', recordId: 'jira:1', reason: 'Immutable provider ID recorded.' },
  eligibility: { state: 'excluded', code: 'SOURCE_ORDER_AMBIGUOUS', reason: 'Equal latest source facts conflict.' },
  selection: { state: 'ambiguous', reason: 'Equal latest source facts conflict.', candidates: [
    { sourceId: 'source-a', sourcePath: 'a.json', sourceSha256: 'a'.repeat(64), rawValue: 'ai-verify-pass' },
    { sourceId: 'source-b', sourcePath: 'b.json', sourceSha256: 'b'.repeat(64), rawValue: 'ai-verify-blocked' },
  ] }, conflict: { active: false }, summary: { passed: 0, failed: 0, blocked: 0, timed: 0, untimed: 0,
    excluded: 1 }, history: [] }

it('renders ambiguous source candidates and dated metric exclusion without inventing a current source', () => {
  const { dom, render } = view()
  try {
    const text = new JSDOM(render.detailHtml(base)).window.document.body.textContent
    expect(text).toContain('Observation order is ambiguous')
    expect(text).toContain('Excluded from verification totals')
    expect(text).toContain('2026-10-27T01:00:00Z')
    expect(text).toContain('source-a')
    expect(text).toContain('source-b')
    expect(text).not.toContain('1 passed')
  } finally { dom.window.close() }
})

it('explains immutable-identity exclusion independently of a known verification time', () => {
  const { dom, render } = view()
  try {
    const record = { ...base, rawValue: 'ai-verify-pass', effectiveValue: 'ai-verify-pass',
      evidence: { sourceId: 'one', sourcePath: 'one.json', sourceSha256: 'a'.repeat(64), sourceRef: 'evidence' },
      selection: { state: 'single', reason: 'Single retained observation.', candidates: [] },
      identity: { state: 'qualified', recordId: 'rtt:SYN-1', reason: 'Immutable provider ID is not recorded.' },
      eligibility: { state: 'excluded', code: 'IMMUTABLE_IDENTITY_MISSING',
        reason: 'Immutable provider ID is not recorded.' } }
    expect(new JSDOM(render.detailHtml(record)).window.document.body.textContent)
      .toContain('Excluded from verification totals · Immutable provider ID is not recorded.')
  } finally { dom.window.close() }
})

it('uses reason-specific source review wording without inventing an outcome change', () => {
  const { dom, render } = view()
  try {
    const resolved = { ...base, rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass',
      evidence: { sourceId: 'resolved', sourcePath: 'resolved.json', sourceSha256: 'a'.repeat(64) },
      selection: { state: 'latest', reason: 'Latest authoritative item observation selected.', candidates: [] },
      conflict: { active: true, reason: 'source-resolved' } }
    const resolvedText = new JSDOM(render.detailHtml(resolved)).window.document.body.textContent
    expect(resolvedText).toContain('Source selection is now resolved while the owner correction remains effective.')
    expect(resolvedText).not.toContain('Source changed while owner correction remains effective.')

    const changedText = new JSDOM(render.detailHtml({ ...resolved,
      conflict: { active: true, reason: 'raw-value-changed' } })).window.document.body.textContent
    expect(changedText).toContain('Source changed while owner correction remains effective.')
    expect(changedText).not.toContain('Source selection is now resolved while the owner correction remains effective.')
  } finally { dom.window.close() }
})

it('explains a timed eligible record whose effective outcome is unresolved', () => {
  const { dom, render } = view()
  try {
    const unresolved = { ...base,
      selection: { state: 'single', reason: 'Single retained observation.', candidates: [] },
      identity: { state: 'resolved', recordId: 'jira:1', reason: 'Immutable provider ID recorded.' },
      eligibility: { state: 'included', code: 'ELIGIBLE',
        reason: 'Authoritative identity and verification time recorded.' },
      summary: { passed: 0, failed: 0, blocked: 0, timed: 1, untimed: 0, excluded: 0 } }
    const text = new JSDOM(render.detailHtml(unresolved)).window.document.body.textContent
    expect(text).toContain('No recognized effective verification outcome is recorded')
    expect(text).toContain('Apply a reasoned correction or retain this record as unresolved')
  } finally { dom.window.close() }
})
