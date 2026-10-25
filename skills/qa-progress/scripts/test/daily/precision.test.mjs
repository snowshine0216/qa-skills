import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
import { dailyProcess } from './fixtures/cli.mjs'
const NOW = '2026-10-25T10:00:00.500Z'
const TIMES = ['2026-10-24T10:00:00.499Z', '2026-10-24T10:00:00.500Z',
  '2026-10-25T10:00:00.499Z', '2026-10-25T10:00:00.500Z']
const OFFSETS = ['Z', '+00:00', '+0000', '+08:00', '+0800']
function withOffset(time, offset) {
  if (offset === 'Z') return time
  const shifted = offset.startsWith('+08') ? new Date(Date.parse(time) + 28800000).toISOString() : time
  return shifted.replace('Z', offset)
}
const queries = {
  'ai-label-candidates': '((reporter = 5c6689ca27daf22edc5dc5be AND issuetype = Defect) OR labels = xuyin_q4_2026) AND (labels IS EMPTY OR labels not in (ai-discovered, ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped)) AND created >= "2026-10-24 06:00" AND created < "2026-10-25 08:00" ORDER BY created ASC',
  'ai-close-candidates': 'issuetype = Defect AND statusCategory = Done AND status CHANGED BY 5c6689ca27daf22edc5dc5be AFTER "2026-10-24 05:59" AND (labels IS EMPTY OR labels != ai-fix-confirmation) AND resolved >= "2026-10-24 06:00" AND resolved < "2026-10-25 08:00" ORDER BY resolved ASC',
}
function issue(index, time, source) {
  return { id: String(index + 1), key: `SYN-${index + 1}`, fields: { labels: [],
    [source === 'ai-label-candidates' ? 'created' : 'resolutiondate']: time,
    project: { key: 'SYN' }, issuetype: { name: 'Defect' }, reporter: { accountId: '5c6689ca27daf22edc5dc5be' },
    status: { name: 'Done' }, resolution: { name: 'Fixed' } } }
}
test.each(Object.keys(queries))('public daily CLI preserves millisecond D/R boundaries and equivalent offsets for %s', source => {
  const s = space()
  try {
    const times = OFFSETS.flatMap(offset => TIMES.map(time => withOffset(time, offset)))
    const { result, collection, report } = dailyProcess(s, request({ now: NOW, sources: [{ sourceId: source }] }), {
      schema: 'qa-progress-source-package/v1', search: [{ jql: queries[source], pages: [{ token: null,
        response: { issues: times.map((time, index) => issue(index, time, source)) } }] }],
    })
    expect(result.window).toMatchObject({ start: '2026-10-24T10:00:00.500Z', end: NOW })
    expect(collection.sources[0].state).toBe('complete')
    const expected = ['SYN-2', 'SYN-3', 'SYN-6', 'SYN-7', 'SYN-10', 'SYN-11', 'SYN-14', 'SYN-15', 'SYN-18', 'SYN-19']
    expect(collection.observations.map(item => item.key)).toEqual(expected)
    expect(new Set(report.confirmation.items.map(item => item.issueKey))).toEqual(new Set(expected))
    expect(new Set(collection.observations.map(item => item.time))).toEqual(new Set([TIMES[1], TIMES[2]]))
    expect(collection.candidateEvents).toHaveLength(20)
    expect(collection.candidateEvents.find(item => item.key === 'SYN-4').time).toBe(NOW)
  } finally { s.cleanup() }
})
