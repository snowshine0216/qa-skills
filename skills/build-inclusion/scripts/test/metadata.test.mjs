import { describe, it, expect } from 'vitest'
import { metadataRequirement } from '../lib/metadata.mjs'

const PATCH = [
  '@@ -441,7 +441,7 @@',
  '-  <DSSOBJECT TYPE="PropertySet" NAME="ConfigurationProperties" ID="$syspropset114" INCREMENTAL_UPDATE="11.06.10.0000">',
  '+  <DSSOBJECT TYPE="PropertySet" NAME="ConfigurationProperties" ID="$syspropset114" INCREMENTAL_UPDATE="11.06.12.0000">',
  '+    <PROPERTYDEF NAME="ApplyAllPDFSettingsForReportInLibrary" TYPE="integer" DEFAULT="0"  GROUPS="Project"/>',
].join('\n')

describe('metadataRequirement', () => {
  it('a PDS change that bumps INCREMENTAL_UPDATE needs that metadata update (binsource#1402)', () => {
    expect(metadataRequirement([{ filename: 'CNFGPROP.PDS', patch: PATCH }])).toEqual({ metadataUpdate: '11.06.12.0000', files: ['CNFGPROP.PDS'] })
  })
  it('a newly added INCREMENTAL_UPDATE counts too; the highest version wins', () => {
    const files = [
      { filename: 'CNFGPROP.PDS', patch: PATCH },
      { filename: 'sub/GUIPROP.pds', patch: '+<DSSOBJECT INCREMENTAL_UPDATE="11.07.01.0000">' },
    ]
    expect(metadataRequirement(files)).toEqual({ metadataUpdate: '11.07.01.0000', files: ['CNFGPROP.PDS', 'sub/GUIPROP.pds'] })
  })
  it('null when the version only moves within the patch (same value removed and added)', () => {
    const patch = '-<X INCREMENTAL_UPDATE="11.06.10.0000" A="1">\n+<X INCREMENTAL_UPDATE="11.06.10.0000" A="2">'
    expect(metadataRequirement([{ filename: 'CNFGPROP.PDS', patch }])).toBeNull()
  })
  it('ignores non-PDS files', () => {
    expect(metadataRequirement([{ filename: 'README.md', patch: '+INCREMENTAL_UPDATE="11.06.12.0000"' }])).toBeNull()
  })
  it('a PDS file without a patch (GitHub omits large diffs) makes the requirement unknown, not absent', () => {
    expect(metadataRequirement([{ filename: 'A.PDS', patch: null }])).toEqual({
      unknown: 'GitHub sent no patch for A.PDS (large or binary diff); check its INCREMENTAL_UPDATE by hand',
    })
    expect(metadataRequirement([{ filename: 'CNFGPROP.PDS', patch: PATCH }, { filename: 'A.PDS' }])).toEqual({
      metadataUpdate: '11.06.12.0000',
      files: ['CNFGPROP.PDS'],
      unknown: 'GitHub sent no patch for A.PDS (large or binary diff); check its INCREMENTAL_UPDATE by hand',
    })
  })
})
