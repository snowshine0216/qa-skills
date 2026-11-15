// Raw Jenkins view dumps ({ jobs: [{ name, color, lastBuild }] }) from before the Review Bot
// summaries existed. Counts only: they carry job results but no triage. Pure.
const FAILED = new Set(['FAILURE', 'UNSTABLE'])

const VIEW_BY_FILE = {
  'libraryhome.json': 'LibraryHome',
  'customappwebtest.json': 'CustomAppWebTest',
  'customapp.json': 'CustomAppWebTest',
  'subscriptionwebtest.json': 'SubscriptionWebTest',
  'subscription.json': 'SubscriptionWebTest',
}

export const viewFromFile = ({ fileName = '', folder = '' }) =>
  VIEW_BY_FILE[fileName.toLowerCase()] ?? (fileName === 'view.json' && /^r\d|reporteditor/i.test(folder) ? 'ReportEditor' : null)

const shanghaiDate = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(ms))

export const jenkinsView = {
  id: 'jenkins-view',
  matches: (json) => Array.isArray(json.jobs) && json.jobs.every((j) => j && typeof j.name === 'string' && 'color' in j),
  counts: (json) => ({
    jobs: json.jobs.length,
    passed: json.jobs.filter((j) => j.lastBuild?.result === 'SUCCESS').length,
    failed: json.jobs.filter((j) => FAILED.has(j.lastBuild?.result)).length,
    notAssessed: json.jobs.filter((j) => !j.lastBuild || !j.lastBuild.result).length,
  }),
  date: (json) => {
    const newest = Math.max(...json.jobs.map((j) => j.lastBuild?.timestamp ?? 0))
    return newest > 0 ? shanghaiDate(newest) : null
  },
  parse: () => ({ entries: [], warnings: [{ reason: 'COUNTS_ONLY' }] }),
}
