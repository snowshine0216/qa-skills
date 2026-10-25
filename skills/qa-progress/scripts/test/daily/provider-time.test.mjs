import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
import { dailyProcess } from './fixtures/cli.mjs'
const QUERY = 'labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC'
const issue = (time, index) => ({ id: String(index + 1), key: `SYN-${index + 1}`, fields: {
  labels: ['ai-verify-pass'], comment: { startAt: 0, total: 1,
    comments: [{ created: time, body: 'ai-verify: pass — synthetic outcome' }] },
} })
test('public daily CLI admits precise equivalent Jira RTT offsets and reports invalid calendar times', () => {
  const s = space()
  try {
    const times = ['2026-10-25T09:00:00.123Z', '2026-10-25T09:00:00.123+00:00',
      '2026-10-25T09:00:00.123+0000', '2026-10-25T14:00:00.123+05:00', '2026-10-25T14:00:00.123+0500',
      '2026-10-25T04:00:00.123-0500', '2026-02-30T09:00:00.123+0000']
    const { collection, report } = dailyProcess(s, request({ sources: [{ sourceId: 'ai-verify-pass' }] }), {
      schema: 'qa-progress-source-package/v1', search: [{ jql: QUERY, pages: [{ token: null,
        response: { issues: times.map(issue) } }] }],
    })
    expect(collection.observations.map(item => item.key)).toEqual(['SYN-1', 'SYN-2', 'SYN-3', 'SYN-4', 'SYN-5', 'SYN-6'])
    expect(new Set(collection.observations.map(item => item.time))).toEqual(new Set(['2026-10-25T09:00:00.123Z']))
    expect(collection.sources[0].state).toBe('partial')
    expect(report.gaps.filter(gap => gap.code === 'invalid-event-time').map(gap => gap.key)).toEqual(['SYN-7'])
    expect(report.streams[0].details).toHaveLength(6)
  } finally { s.cleanup() }
})
