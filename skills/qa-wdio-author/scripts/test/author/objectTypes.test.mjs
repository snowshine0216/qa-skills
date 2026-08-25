import { describe, it, expect } from 'vitest'
import { OBJECT_TYPE_BY_ROLE, typeForRole } from '../../lib/author/objectTypes.mjs'

describe('OBJECT_TYPE_BY_ROLE', () => {
  it('bakes Report as 3 and Dashboard/Document as 55', () => {
    expect(OBJECT_TYPE_BY_ROLE.homeReport).toBe(3)
    expect(OBJECT_TYPE_BY_ROLE.folderReport).toBe(3)
    expect(OBJECT_TYPE_BY_ROLE.homeDashboard).toBe(55)
    expect(OBJECT_TYPE_BY_ROLE.folderDocument).toBe(55)
  })

  it('does not assign a type to project or folderPath', () => {
    expect(OBJECT_TYPE_BY_ROLE).not.toHaveProperty('project')
    expect(OBJECT_TYPE_BY_ROLE).not.toHaveProperty('folderPath')
  })
})

describe('typeForRole', () => {
  it('returns the baked type for each object role', () => {
    expect(typeForRole('homeReport')).toBe(3)
    expect(typeForRole('folderReport')).toBe(3)
    expect(typeForRole('homeDashboard')).toBe(55)
    expect(typeForRole('folderDocument')).toBe(55)
  })

  it('returns undefined for roles that have no type', () => {
    expect(typeForRole('project')).toBeUndefined()
    expect(typeForRole('folderPath')).toBeUndefined()
  })
})
