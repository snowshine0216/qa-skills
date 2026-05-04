import { describe, it } from 'vitest'
describe('screenshotAuditor', () => {
  it.todo('moves stray <runDir>/*.png into objects/<name>/screenshots/')
  it.todo('renumbers moved files to continue the unit sequence')
  it.todo('parks unattributable strays under _orphan_screenshots/<isoTimestamp>/')
  it.todo('rewrites result.json.errors[].screenshot paths after a move')
  it.todo('is a no-op when no strays exist')
})
