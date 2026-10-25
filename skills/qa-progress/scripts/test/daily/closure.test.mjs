import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
const QUERY = 'issuetype = Defect AND statusCategory = Done AND status CHANGED BY 5c6689ca27daf22edc5dc5be AFTER "2026-10-24 05:59" AND (labels IS EMPTY OR labels != ai-fix-confirmation) AND resolved >= "2026-10-24 06:00" AND resolved < "2026-10-25 08:00" ORDER BY resolved ASC'
test('daily closure source broadens strict provider lower bounds then admits exact inclusive resolved time', async () => {
  const s = space()
  try {
    const times = ['2026-10-24T09:59:59.999Z', '2026-10-24T10:00:00Z', '2026-10-25T09:59:59.999Z', '2026-10-25T10:00:00Z']
    const result = await s.cli(request({ now: '2026-10-25T18:00:00+08:00', sources: [{ sourceId: 'ai-close-candidates' }] }), {
      schema: 'qa-progress-source-package/v1', search: [{ jql: QUERY, pages: [{ token: null, response: { issues:
        times.map((resolutiondate, index) => ({ id: String(index + 1), key: `SYN-${index + 1}`, fields: {
          resolutiondate, labels: [], status: { name: 'Done' }, resolution: { name: 'Fixed' } } })) } }] }],
    })
    expect(result.exitCode).toBe(0)
    const report = JSON.parse(readFileSync(result.paths.reportPath))
    expect(report.confirmation.items.map(item => item.issueKey)).toEqual(['SYN-3', 'SYN-2'])
    expect(report.confirmation.items.map(item => item.itemNo)).toEqual(['R1', 'R2'])
  } finally { s.cleanup() }
})
