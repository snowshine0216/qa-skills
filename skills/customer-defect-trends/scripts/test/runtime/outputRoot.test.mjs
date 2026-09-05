import { describe, expect, it } from 'vitest'
import { defaultOutputRoot, resolveTrendsOutputRoot } from '../../lib/runtime/outputRoot.mjs'

describe('outputRoot', () => {
  it('defaults to <primary>/output/customer-defect-trends and not the CDT or ~/.qa-skills roots', () => {
    const path = defaultOutputRoot({ mainRoot: '/tmp/qa-skills-primary' })
    expect(path).toBe('/tmp/qa-skills-primary/output/customer-defect-trends')
    expect(path.endsWith('/output/customer-defect-trends')).toBe(true)
    expect(path).not.toContain('customer-defect-triage')
    expect(path).not.toContain('.qa-skills')
  })

  it('uses --output-dir as an injected temp root', () => {
    const path = resolveTrendsOutputRoot({ outputDir: '/tmp/cdt-trends-s1' })
    expect(path).toBe('/tmp/cdt-trends-s1')
    expect(path).not.toContain('customer-defect-triage')
  })

  it('resolves a live default path that stays off the CDT and qa-skills home trees', () => {
    const path = defaultOutputRoot()
    expect(path.endsWith('/output/customer-defect-trends')).toBe(true)
    expect(path).not.toContain('customer-defect-triage')
    expect(path).not.toContain('.qa-skills')
  })
})
