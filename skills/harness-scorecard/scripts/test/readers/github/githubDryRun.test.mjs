import { describe, expect, it } from 'vitest'
import { keysFromTsv } from '../../../lib/readers/github/githubDryRun.mjs'

describe('keysFromTsv', () => {
  it('takes valid Jira keys from the first column, once each', () => {
    const tsv = 'BCIN-10776\tai-discovered\tDone\nkey\tlabels\nBCED-7905\tai-filed\n\nBCIN-10776\tdup\n'
    expect(keysFromTsv(tsv)).toEqual(['BCIN-10776', 'BCED-7905'])
  })
})
