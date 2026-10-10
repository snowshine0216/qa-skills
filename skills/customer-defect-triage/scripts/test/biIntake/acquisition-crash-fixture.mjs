import { mkdir, writeFile } from 'node:fs/promises'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from './fixtures.mjs'

const h = await harness([bundle('BI-1')], { baseline: false })
const publicationIO = {
  mkdir: async (path, options) => {
    await mkdir(path, options)
    if (process.argv[3] === 'before-owner' && /\/claim-|\/lock$/.test(path)) process.exit(24)
  },
  writeFile: async (path, value) => {
    if (process.argv[3] === 'owner-write') process.exit(24)
    await writeFile(path, value)
  },
}
await refreshHour({ ...h.options, outputDir: process.argv[2], publicationIO })
