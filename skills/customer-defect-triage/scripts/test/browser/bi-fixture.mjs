import { readFile } from 'node:fs/promises'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from '../biIntake/fixtures.mjs'

export async function biFixture() {
  const h = await harness([
    bundle('BI-1'),
    bundle('BI-10', { issuetype: { name: 'Story' }, summary: 'Customer folder navigation enhancement' }),
    bundle('BI-2', { components: [], customfield_team: { value: 'EXTERNAL' } }),
    bundle('BI-3', { components: [] }),
  ])
  const result = await refreshHour(h.options)
  return JSON.parse(await readFile(result.projectionPath, 'utf8'))
}
