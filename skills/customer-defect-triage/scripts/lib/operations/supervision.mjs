import { HOURLY_CRON, SHANGHAI_TZ } from './schedule.mjs'

const INTERVAL = ['set', 'Interval'].join('')
const TIMEOUT = ['set', 'Timeout'].join('')
const OPENAI = ['api', '.open', 'ai'].join('')
const ANTHROPIC = ['api', '.anthro', 'pic'].join('')
const CODEX = ['co', 'dex'].join('')
const CLAUDE = ['cla', 'ude'].join('')
const GHA = ['.git', 'hub/work', 'flows'].join('')

const has = (text, token) => (text ?? '').includes(token)
const spawnOf = (name) => new RegExp(String.raw`(?:spawn|exec)(?:Sync|File|FileSync)?\s*\(\s*['"\`]${name}`)

export const inspectOperationsSurface = ({ jenkins = '', plist = '' } = {}) => {
  const text = `${jenkins}\n${plist}`
  const forbiddenHits = []
  if (has(text, INTERVAL) || has(text, TIMEOUT)) forbiddenHits.push('in-process-timer')
  if (has(text, OPENAI) || has(text, ANTHROPIC)) forbiddenHits.push('hosted-model')
  if (spawnOf(CODEX).test(text) || spawnOf(CLAUDE).test(text)) forbiddenHits.push('agent-cli')
  if (has(text, GHA)) forbiddenHits.push('github-actions')
  return Object.freeze({ forbiddenHits })
}

const jenkinsCron = (jenkins) => {
  const match = (jenkins ?? '').match(/cron\(\s*TZ\s*=\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/)
  return { timezone: match?.[1] ?? null, cron: match?.[2] ?? null }
}

export const validateSupervision = ({ jenkins, plist } = {}) => {
  const cron = jenkinsCron(jenkins)
  const hourlyCron = cron.cron === HOURLY_CRON
  const aroundTheClock = hourlyCron && !/\b1-5\b/.test(cron.cron ?? '')
  const jenkinsRunsOnceOnly = /\brun-once\b/.test(jenkins ?? '') && !/\b--resume\b/.test(jenkins ?? '')
  const jenkinsDoesNotSuperviseServe = !/\bserve\b/.test(jenkins ?? '')
  const launchdSupervisesServe = /\bserve\b/.test(plist ?? '') && /KeepAlive/.test(plist ?? '')
  const launchdDoesNotRunOnce = !/\brun-once\b/.test(plist ?? '')
  const bindHost = /0\.0\.0\.0/.test(plist ?? '') ? '0.0.0.0' : null
  const bindPort = /\b4319\b/.test(plist ?? '') ? 4319 : null
  const qaSkillsHomeSet = /QA_SKILLS_HOME/.test(plist ?? '')
  const forbidden = inspectOperationsSurface({ jenkins, plist }).forbiddenHits
  const serveSupervisionPass = launchdSupervisesServe && jenkinsDoesNotSuperviseServe
    && launchdDoesNotRunOnce && forbidden.length === 0
  const bindCheckPass = bindHost === '0.0.0.0' && bindPort === 4319 && qaSkillsHomeSet
  return Object.freeze({
    hourlyCron,
    timezone: cron.timezone === SHANGHAI_TZ ? SHANGHAI_TZ : cron.timezone,
    aroundTheClock,
    jenkinsRunsOnceOnly,
    jenkinsDoesNotSuperviseServe,
    launchdSupervisesServe,
    launchdDoesNotRunOnce,
    bindHost,
    bindPort,
    qaSkillsHomeSet,
    serveSupervisionPass,
    bindCheckPass,
    forbiddenHits: forbidden,
  })
}
