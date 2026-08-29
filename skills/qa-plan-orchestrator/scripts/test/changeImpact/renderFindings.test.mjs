import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  FINDINGS_HEADER_LINE,
  FINDINGS_SEPARATOR_LINE,
  insertChangeImpactSection,
  renderFindings,
} from '../../lib/changeImpact/renderFindings.mjs'

const PROTOTYPE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../.scratch/qpo-pr-suspicion-and-defect-refine/prototypes/18-change-impact-findings-bcin-9016.md',
)

const COVERED = {
  change_id: 'PR-1655',
  kind: 'named-coordinate-drop',
  subject: 'Library-Report/authoring',
  mint: 'surfaces',
  state: 'merged',
  status: 'covered',
  covers: '[happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar',
  reason: '—',
}

describe('renderFindings', () => {
  it('renders the empty-state sentence and no table when there are zero atoms', () => {
    expect(renderFindings([])).toBe(
      '## Change-impact findings\n\nNo Change-impact findings minted\n',
    )
  })

  it('uses the prototype 18 eight-column header byte-for-byte', () => {
    const prototype = readFileSync(PROTOTYPE, 'utf8')
    const header = prototype.split('\n').find((line) => line.startsWith('| change_id |'))
    const separator = prototype.split('\n').find((line) => line.startsWith('| --- |'))
    expect(header).toBe('| change_id | kind | subject | mint | state | status | covers | reason |')
    expect(separator).toBe('| --- | --- | --- | --- | --- | --- | --- | --- |')
    expect(FINDINGS_HEADER_LINE).toBe(header)
    expect(FINDINGS_SEPARATOR_LINE).toBe(separator)
    const rendered = renderFindings([COVERED])
    expect(rendered.split('\n').slice(2, 4)).toEqual([header, separator])
  })

  it('joins covers with semicolon-space and uses em-dash for covered reason', () => {
    const row = {
      ...COVERED,
      covers: '[happy-path] Authoring last-updated; [interruption] Pause a Library grid in authoring keeps the pause footer and hides Last Updated',
    }
    const tableLine = renderFindings([row]).split('\n')[4]
    expect(tableLine).toContain('; [interruption] Pause a Library grid')
    expect(tableLine.endsWith('| — |')).toBe(true)
  })
})

describe('insertChangeImpactSection', () => {
  const section = renderFindings([])
  const sta = '## Source Traceability Audit\n\n| source_family |\n'
  const jst = '## Journey Synthesis Table\n\n| journey_name |\n'

  it('places the section after Source Traceability Audit and before Journey Synthesis Table', () => {
    const plan = `## Coverage Draft\n\n${sta}\n${jst}`
    const inserted = insertChangeImpactSection(plan, section)
    expect(inserted.indexOf('## Source Traceability Audit')).toBeLessThan(inserted.indexOf('## Change-impact findings'))
    expect(inserted.indexOf('## Change-impact findings')).toBeLessThan(inserted.indexOf('## Journey Synthesis Table'))
    expect(inserted).toContain('No Change-impact findings minted')
  })

  it('replaces an existing Change-impact findings section', () => {
    const plan = `${sta}\n## Change-impact findings\n\n| old |\n\n${jst}`
    const inserted = insertChangeImpactSection(plan, renderFindings([COVERED]))
    expect(inserted).toContain('Library-Report/authoring')
    expect(inserted).not.toContain('| old |')
    expect(inserted.match(/## Change-impact findings/g)).toHaveLength(1)
  })

  it('inserts before Journey Synthesis Table when Source Traceability Audit is missing', () => {
    const inserted = insertChangeImpactSection(`## Coverage Draft\n\n${jst}`, section)
    expect(inserted.indexOf('## Change-impact findings')).toBeLessThan(inserted.indexOf('## Journey Synthesis Table'))
  })
})
