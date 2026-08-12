import { describe, expect, it } from 'vitest'
import { parseRealCommand } from '../../lib/realEvidence/options.mjs'

describe('real evidence CLI parsing', () => {
  it('rejects missing, duplicate, unknown, and trailing options', () => {
    const valid = ['--source-manifest', '/source', '--exact-commit', 'a'.repeat(40), '--output-dir', '/output']
    expect(parseRealCommand('prepare', valid)).toEqual({ sourceManifest: '/source', exactCommit: 'a'.repeat(40), outputDir: '/output' })
    for (const args of [valid.slice(0, -1), [...valid, '--exact-commit', 'b'.repeat(40)], [...valid, '--other', 'x'], [...valid, 'tail']]) {
      expect(() => parseRealCommand('prepare', args)).toThrow('REAL_E2_USAGE')
    }
  })

  it('accepts only the closed v4 renderer version', () => {
    const args = ['--attempt-version', 'v4', '--source-manifest', '/source', '--source-records', '/records',
      '--acceptance-output', '/acceptance', '--inventory-output', '/inventory']
    expect(parseRealCommand('render', args)).toMatchObject({ attemptVersion: 'v4' })
    expect(() => parseRealCommand('render', [...args.slice(0, 2), 'v5', ...args.slice(3)])).toThrow('REAL_E2_USAGE')
  })

})
