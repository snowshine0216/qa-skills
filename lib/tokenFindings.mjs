// Credential checks for text that leaves the machine (F4/F5 security audit), pure: the Jira ticket / comment,
// the draft PR body and the candidate's patch must not carry the value of a secret variable (JIRA_API_TOKEN,
// GH_TOKEN, GITHUB_TOKEN, a Jenkins *_TOKEN, any *_PASSWORD, *_SECRET or *_KEY … when set; Checkpoint F L8) or a
// well-known token shape. A finding names the kind,
// never the value, so an error message cannot leak it.
const TOKEN_VARIABLE = /(^|_)(?:TOKEN|PASSWORD|SECRET|KEY)$/
const MIN_SECRET_LENGTH = 8

const SHAPES = Object.freeze([
  ['an Atlassian API token', /\bATATT[A-Za-z0-9_=-]{20,}/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ['a Slack token', /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/],
])

const secretVariables = (env) => Object.entries(env ?? {})
  .filter(([name, value]) => TOKEN_VARIABLE.test(name) && typeof value === 'string' && value.trim().length >= MIN_SECRET_LENGTH)

/** The set values of the secret variables of env (*_TOKEN, *_PASSWORD, *_SECRET, *_KEY). */
export const secretEnvValues = (env) => secretVariables(env).map(([, value]) => value.trim())

/** @returns {string[]} the kinds found ("the value of JIRA_API_TOKEN", "a GitHub token" …), each once */
export const tokenFindings = (text, env = {}) => {
  const value = String(text ?? '')
  const fromEnv = secretVariables(env).filter(([, secret]) => value.includes(secret.trim())).map(([name]) => `the value of ${name}`)
  const shapes = SHAPES.filter(([, pattern]) => pattern.test(value)).map(([kind]) => kind)
  return [...new Set([...fromEnv, ...shapes])]
}
