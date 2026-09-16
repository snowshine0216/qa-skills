const UNSAFE_PATTERNS = [
  { re: /\/Users\//, label: '/Users/' },
  { re: /\/home\//, label: '/home/' },
  { re: /\/tmp\//, label: '/tmp/' },
  { re: /C:\\Users\\/, label: 'C:\\Users\\' },
  { re: /C:\\Users\//, label: 'C:\\Users/' },
  { re: /password\s*=/i, label: 'password=' },
  { re: /api_key\s*=/i, label: 'api_key=' },
  { re: /api_token\s*=/i, label: 'api_token=' },
  { re: /token\s*=/i, label: 'token=' },
  { re: /JIRA_API_TOKEN/, label: 'JIRA_API_TOKEN' },
  { re: /TEAMS_WEBHOOK/, label: 'TEAMS_WEBHOOK' },
  { re: /webhook\.office\.com/i, label: 'webhook.office.com' },
  { re: /hooks\.slack\.com/i, label: 'hooks.slack.com' },
  { re: /Authorization:/, label: 'Authorization:' },
  { re: /Bearer /, label: 'Bearer ' },
]

export function assertSafeCommentText(text) {
  if (typeof text !== 'string') return
  const hit = UNSAFE_PATTERNS.find(({ re }) => re.test(text))
  if (hit) throw new Error(`unsafe comment text: ${hit.label}`)
}
