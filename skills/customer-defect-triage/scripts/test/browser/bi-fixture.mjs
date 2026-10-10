import { readFile } from 'node:fs/promises'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from '../biIntake/fixtures.mjs'

export async function biFixture({ empty = false, resolved = false } = {}) {
  const h = await harness([
    bundle('BI-1'),
    bundle('BI-10', { issuetype: { name: 'Story' }, summary: 'Customer folder navigation enhancement' }),
    ...(empty ? [] : [
      bundle('BI-2', { components: [], customfield_project: { value: 'EXTERNAL' } }),
      bundle('BI-3', { components: resolved ? [{ name: 'BCFR' }] : [] }),
    ]),
  ])
  const result = await refreshHour(h.options)
  return JSON.parse(await readFile(result.projectionPath, 'utf8'))
}
