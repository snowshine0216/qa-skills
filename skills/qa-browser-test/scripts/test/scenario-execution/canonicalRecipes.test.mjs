import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const libraryDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../strategy-test/domain-skills/library',
)

const consumptionView = readFileSync(join(libraryDir, 'consumption-view.md'), 'utf8')
const reportAuthoring = readFileSync(join(libraryDir, 'report-authoring.md'), 'utf8')

function headingIndex(source, heading) {
  const index = source.indexOf(heading)
  expect(index, heading).toBeGreaterThan(-1)
  return index
}

describe('canonical Keep Only / Filter Data / caret recipe index', () => {
  it('places a Canonical recipe index at the Keep Only, Filter Data, and caret clusters', () => {
    const keepOnly = headingIndex(
      consumptionView,
      '## Library report consumption cell and header menus do not expose Keep Only or Exclude',
    )
    const filterData = headingIndex(
      consumptionView,
      '## Library report consumption Filter Data opener is [data-feature-id=navbar-report-filter]',
    )
    const caret = headingIndex(
      consumptionView,
      '## The consumption Edit caret menu opens on mouseenter',
    )

    const indexes = [...consumptionView.matchAll(/^## Canonical recipe\b/gm)].map((match) => match.index)
    expect(indexes.length).toBeGreaterThanOrEqual(3)
    expect(indexes.some((index) => index < keepOnly && keepOnly - index < 800)).toBe(true)
    expect(indexes.some((index) => index < filterData && filterData - index < 800)).toBe(true)
    expect(indexes.some((index) => index < caret && caret - index < 800)).toBe(true)
  })

  it('links existing authoritative sections and states postconditions without a global unsupported claim', () => {
    const canonical = [...consumptionView.matchAll(/^## Canonical recipe\n+([\s\S]*?)(?=\n## )/gm)]
      .map((match) => match[1])
      .join('\n')
    expect(canonical).toMatch(/VIEW FILTER/i)
    expect(canonical).toContain('.mstrd-EditItemContainer')
    expect(canonical).toContain('navbar-authoring-enter')
    expect(canonical).toContain('report-authoring.md')
    expect(canonical).toMatch(/context-bound/i)
    expect(canonical).not.toMatch(/Library reports never have Keep Only/i)
  })

  it('points bounded ordinary-Edit misclick recovery at report-authoring evidence instead of copying it', () => {
    expect(reportAuthoring).toMatch(/excludeData/i)
    expect(reportAuthoring).toContain('.mstrd-EditItemContainer')
    expect(consumptionView).toMatch(/ordinary Edit/i)
    expect(consumptionView).toMatch(/do not call that Keep Only absence|do not treat that as Keep Only absence/i)
  })
})
