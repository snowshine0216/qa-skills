import { describe, expect, it } from 'vitest'
import { adaptHierarchySource, adaptSource } from '../lib/sourceAdapter.mjs'
import { buildXmindForest } from '../../../../strategy-knowledge/scripts/lib/corpus/xmindHierarchy.mjs'
import { snapshotGlossary } from '../../../../strategy-knowledge/scripts/lib/corpus/glossary.mjs'

describe('adaptSource', () => {
  it('keeps path-qualified terminal XMindMark leaves distinct', () => {
    const source = '- Axis A\n  - Shared\n- Axis B\n  - Shared\n'
    expect(adaptSource({ source_kind: 'xmindmark' }, source)).toEqual([
      { id: 'axis-a-shared', path: 'Axis A > Shared', text: 'Shared' },
      { id: 'axis-b-shared', path: 'Axis B > Shared', text: 'Shared' },
    ])
  })

  it('extracts executable current-plan scenarios and carries Iterates declarations', () => {
    const source = `Feature QA Plan (BCIN-1)\n- Functional\n    * <P1> Export report\n        - Iterates: format = Excel; CSV\n        - Choose a format\n            - Export completes\n`
    expect(adaptSource({ source_kind: 'qa-plan-markdown' }, source)).toEqual([
      {
        id: 'functional-export-report',
        path: 'Functional > Export report',
        text: 'Export report',
        iterates: [{ dimension: 'format', values: ['Excel', 'CSV'] }],
      },
    ])
  })

  it('adapts legacy trailing-priority scenarios without flattening their section', () => {
    const source = '# Feature QA Plan (BCIN-1)\n- Security\n    - Export is hidden without privilege <P1>\n        - Sign in\n            - Export is hidden\n'
    expect(adaptSource({ source_kind: 'qa-plan-markdown' }, source)).toEqual([{
      id: 'security-export-is-hidden-without-privilege',
      path: 'Security > Export is hidden without privilege',
      text: 'Export is hidden without privilege',
      iterates: [],
    }])
  })

  it('adapts bounded page sections without treating every paragraph as a leaf', () => {
    const source = '## Key Facts\n### API contract\n- Save returns 204.\n### UI state\n- Spinner clears.\n'
    expect(adaptSource({ source_kind: 'confluence-page', section: 'Key Facts' }, source)).toEqual([
      { id: 'key-facts-api-contract', path: 'Key Facts > API contract', text: 'API contract' },
      { id: 'key-facts-ui-state', path: 'Key Facts > UI state', text: 'UI state' },
    ])
  })

  it('uses top-level facts when a bounded page section has no subsections', () => {
    const source = '## Key Facts\n- **Wire contract:** Save returns 204.\n- UI clears the spinner.\n## Evidence\n- ignored\n'
    expect(adaptSource({ source_kind: 'confluence-page', section: 'Key Facts' }, source)).toEqual([
      { id: 'key-facts-wire-contract-save-returns-204', path: 'Key Facts > Wire contract: Save returns 204.', text: 'Wire contract: Save returns 204.' },
      { id: 'key-facts-ui-clears-the-spinner', path: 'Key Facts > UI clears the spinner.', text: 'UI clears the spinner.' },
    ])
  })

  it('loads hierarchy v2 through the same terminal-leaf scoring seam', () => {
    const glossarySnapshot = snapshotGlossary({ schema_version: 1, entries: [] })
    const hierarchy = buildXmindForest({
      page: { page_id: '1' }, glossarySnapshot,
      attachments: [{
        attachment_id: 'a', attachment_version: 1, title: 'Plan.xmind',
        source_sha256: 'source', derived_sha256: 'derived', content: 'Plan\n- branch\n    - leaf',
      }],
    })
    expect(adaptHierarchySource(hierarchy)).toEqual([
      expect.objectContaining({ raw_path: 'Plan.xmind > branch > leaf', text: 'leaf' }),
    ])
  })
})
