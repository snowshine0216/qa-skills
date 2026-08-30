import { describe, expect, it } from 'vitest'
import { stripTrailingUsageSection } from '../../lib/generator/stripTrailingUsageSection.mjs'

const BODY = '# Intact v5 plan\nfull coverage draft\n'

describe('stripTrailingUsageSection', () => {
  it('returns the original markdown when there is no ## Usage heading', () => {
    expect(stripTrailingUsageSection(BODY)).toBe(BODY)
  })

  it('strips a trailing ## Usage section through EOF', () => {
    const withUsage = `${BODY}\n## Usage\n\n- input_tokens: 0\n- output_tokens: 0\n`
    const stripped = stripTrailingUsageSection(withUsage)
    expect(stripped).toBe(BODY)
    expect(stripped).not.toMatch(/^##\s+Usage\s*$/m)
  })

  it('does not strip a non-trailing ## Usage when a later level-2 heading exists', () => {
    const nested = `${BODY}\n## Usage\n\n- input_tokens: 0\n\n## Journey Synthesis Table\n| journey_name |\n`
    expect(stripTrailingUsageSection(nested)).toBe(nested)
  })

  it('does not strip ## Usage reporting', () => {
    const reporting = `${BODY}\n## Usage reporting\n\nAt the end of your output.\n`
    expect(stripTrailingUsageSection(reporting)).toBe(reporting)
  })
})
