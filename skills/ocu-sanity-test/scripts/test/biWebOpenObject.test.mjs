import { describe, it, expect } from 'vitest'
import { resolveBiWebFolderName, resolveBiWebProjectName } from '../lib/handlers/biWebOpenObject.mjs'

describe('resolveBiWebProjectName', () => {
  it('maps the requested Platform Analysis project to the live BI Web label', () => {
    expect(resolveBiWebProjectName('Platform Analysis')).toBe('Platform Analytics')
  })

  it('leaves other project names unchanged', () => {
    expect(resolveBiWebProjectName('MicroStrategy Tutorial')).toBe('MicroStrategy Tutorial')
  })
})

describe('resolveBiWebFolderName', () => {
  it('defaults to the historical Shared Reports folder when none is provided', () => {
    expect(resolveBiWebFolderName()).toBe('Shared Reports')
  })

  it('uses the requested folder for objects saved outside Shared Reports', () => {
    expect(resolveBiWebFolderName('My Reports')).toBe('My Reports')
  })
})
