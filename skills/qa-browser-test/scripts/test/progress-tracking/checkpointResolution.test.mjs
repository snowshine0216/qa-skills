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
it('updates a first aggregate unit before a real next-unit anchor and ignores quoted unit headers in fences', () => {
  const markdown = `<!-- coverage_contract_version: 2 -->
<!-- checkpoint_presentation_format: prose-v1 -->
<!-- unit: ${unit} -->
### ${unit} — Sort
**Status:** ⏳ Pending
**Setup:**

~~~markdown
### ${unit} — Quoted setup example
## Expected source output
**Checks:**
<!-- unit: ${other} -->
~~~

**Checks:**
- [ ] ${text}
<!-- unit: ${other} -->
### ${other} — Sort
**Status:** ⏳ Pending
**Checks:**
- [ ] ${text}`
  const options = { checkpointPresentation: presentation, coverageManifest: manifest, unitId: unit }
  const changed = updateCheckBoxById(markdown, 'a', 'pass', options)
  expect(changed).toBe(markdown.replace(`- [ ] ${text}`, `- [x] ${text}`))
  const parsed = parseTestProgress(changed, options)
  expect(parsed.scenarios.map((scenario) => scenario.checks[0].status)).toEqual(['pass', 'pending'])
})
it('updates only the requested glyph across first, middle, last and isolated prose units', () => {
  const ids = ['scenario-01--Library-Report--authoring', 'scenario-02--Library-Report--authoring', 'scenario-03--Library-Report--authoring']
  const entries = ids.map((id, index) => ({ unit_id: id, check_id: `check-${index}`, text }))
  const rows = ids.map((id, index) => `<!-- unit: ${id} -->\n### ${id} — Sort\n**Status:** ⏳ Pending\n**Checks:**\n- [ ] ${text}`)
  const aggregate = `<!-- coverage_contract_version: 2 -->\n<!-- checkpoint_presentation_format: prose-v1 -->\n${rows.join('\n')}`
  const localManifest = { execution_units: ids.map((id) => ({ id })), checks: entries.map((e) => ({ check_id: e.check_id, unit_id: e.unit_id })) }
  const statuses = ['pass', 'fail', 'blocked', 'pending']
  for (let index = 0; index < ids.length; index += 1) {
    for (const status of statuses) {
      const options = { checkpointPresentation: { entries }, coverageManifest: localManifest, unitId: ids[index] }
      const before = aggregate
      const changed = updateCheckBoxById(before, `check-${index}`, status, options)
      const glyph = { pass: 'x', fail: '!', blocked: '~', pending: ' ' }[status]
      const targetRow = rows[index]
      const target = `- [ ] ${text}`
      expect(changed).toBe(before.replace(targetRow, targetRow.replace(target, `- [${glyph}] ${text}`)))
      expect(parseTestProgress(changed, options).scenarios.map((s) => s.checks[0].status)).toEqual(ids.map((_, i) => i === index ? status : 'pending'))
    }
  }
  for (const status of statuses) {
    const options = { checkpointPresentation: { entries }, coverageManifest: localManifest, unitId: ids[0] }
    const changed = updateCheckBoxById(rows[0], 'check-0', status, options)
    expect(parseTestProgress(changed, options).scenarios[0].checks[0].status).toBe(status)
  }
})
it('fails on missing context, duplicate units, reordered, missing, unknown and invalid rows', () => {
  expect(() => parseTestProgress(markdown)).toThrow('CHECKPOINT_PRESENTATION_REQUIRED')
  expect(() => parseTestProgress(markdown + block(unit), { checkpointPresentation: presentation, coverageManifest: manifest })).toThrow('CHECKPOINT_ROW_DUPLICATE')
  for (const lines of [[], [`- [ ] ${text} `], [`- [?] ${text}`], [`- [ ] ${text}`, `- [ ] ${text}`]]) {
    expect(() => resolveCheckpointRows({ unitId: unit, lines, presentation, expectedCheckIds: ['a'] })).toThrow(/CHECKPOINT_/)
  }
})
