import { describe, it, expect } from 'vitest'
import { scriptPathFromConfigXml } from '../../lib/job/scriptPathFromConfigXml.mjs'

describe('scriptPathFromConfigXml', () => {
  it('returns the first scriptPath text', () => {
    const xml = [
      '<flow-definition>',
      '  <definition>',
      '    <scriptPath>libraryTest/Jenkinsfile_web.groovy</scriptPath>',
      '    <scriptPath>ignored/second.groovy</scriptPath>',
      '  </definition>',
      '</flow-definition>',
    ].join('\n')
    expect(scriptPathFromConfigXml(xml)).toBe('libraryTest/Jenkinsfile_web.groovy')
  })

  it('returns null when the tag is missing', () => {
    expect(scriptPathFromConfigXml('<flow-definition />')).toBeNull()
  })

  it('returns null when the tag is empty', () => {
    expect(scriptPathFromConfigXml('<scriptPath></scriptPath>')).toBeNull()
    expect(scriptPathFromConfigXml('<scriptPath>   </scriptPath>')).toBeNull()
  })

  it('returns null for missing or non-string xml', () => {
    expect(scriptPathFromConfigXml('')).toBeNull()
    expect(scriptPathFromConfigXml(null)).toBeNull()
    expect(scriptPathFromConfigXml(undefined)).toBeNull()
  })
})
