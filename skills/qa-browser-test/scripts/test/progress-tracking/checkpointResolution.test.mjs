import { expect, it } from 'vitest'
import { resolveCheckpointRows } from '../../lib/progress-tracking/checkpointResolution.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'
const unit = 'scenario-01--Library-Report--authoring'
const other = 'scenario-02--Library-Report--authoring'
const text = 'Open [Sort.*]; “Sort” appears.'
const presentation = { entries: [{ unit_id: unit, check_id: 'a', text }, { unit_id: other, check_id: 'b', text }] }
const manifest = { execution_units: [{ id: unit }, { id: other }], checks: [{ check_id: 'a', unit_id: unit }, { check_id: 'b', unit_id: other }] }
const block = (id) => `### ${id} — Sort\n**Status:** ⏳ Pending\n**Checks:**\n- [ ] ${text}\n`
const markdown = `<!-- coverage_contract_version: 2 -->\n<!-- checkpoint_presentation_format: prose-v1 -->\n${block(unit)}${block(other)}`
it('resolves exact text within a unit and updates exactly its glyph', () => {
  const options = { checkpointPresentation: presentation, coverageManifest: manifest, unitId: other }
  const changed = updateCheckBoxById(markdown, 'b', 'pass', options)
  expect(changed).toBe(markdown.replace(`${block(other)}`, block(other).replace('- [ ]', '- [x]')))
  const parsed = parseTestProgress(changed, options)
  expect(parsed.scenarios.map((s) => s.checks[0])).toEqual([
    { check_id: 'a', status: 'pending', done: false, description: text },
    { check_id: 'b', status: 'pass', done: true, description: text },
  ])
})
it('fails on missing context, duplicate units, reordered, missing, unknown and invalid rows', () => {
  expect(() => parseTestProgress(markdown)).toThrow('CHECKPOINT_PRESENTATION_REQUIRED')
  expect(() => parseTestProgress(markdown + block(unit), { checkpointPresentation: presentation, coverageManifest: manifest })).toThrow('CHECKPOINT_ROW_DUPLICATE')
  for (const lines of [[], [`- [ ] ${text} `], [`- [?] ${text}`], [`- [ ] ${text}`, `- [ ] ${text}`]]) {
    expect(() => resolveCheckpointRows({ unitId: unit, lines, presentation, expectedCheckIds: ['a'] })).toThrow(/CHECKPOINT_/)
  }
})
