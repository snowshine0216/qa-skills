import { loadContractFixture } from '../../contract/loadFixture.mjs'

export const CI_JOB_NAME = 'LibraryWeb_SqlView'
export const SYNTHETIC_CI_JOB_NAME = 'LibraryWeb_FolderFilter'
export const QUEUE_URL = 'http://fake/queue/item/99/'
export const SIBLING_BUILD = 7
export const THIS_BUILD = 42

export function identityFromContract(contract) {
  return {
    configFile: contract.ci.config_file,
    storedBranch: contract.ci.base,
    scriptPath: contract.ci.script_path,
    head: contract.ci.head,
  }
}

export const SQL_VIEW_IDENTITY = identityFromContract(loadContractFixture('tc-shape'))
export const SYNTHETIC_IDENTITY = identityFromContract(loadContractFixture('synthetic-release'))

// Stored Tester of a passing job: the tc-shape primary automation user.
export const SQL_VIEW_TESTER = loadContractFixture('tc-shape')
  .user_roles.find((row) => row.role === 'primary').username

export function matchingJob(identity = SQL_VIEW_IDENTITY, overrides = {}) {
  const { parameters: parameterOverrides, ...rest } = overrides
  return {
    name: CI_JOB_NAME,
    leaf: true,
    _class: 'org.jenkinsci.plugins.workflow.job.WorkflowJob',
    scriptPath: identity.scriptPath,
    parameters: {
      Branch: identity.storedBranch,
      ConfigFile: identity.configFile,
      tcList: '',
      Tester: SQL_VIEW_TESTER,
      ...parameterOverrides,
    },
    ...rest,
  }
}

export function customAppJob(identity = SQL_VIEW_IDENTITY) {
  return matchingJob(identity, { parameters: { ConfigFile: 'CustomApp.config.xml' } })
}

export function buildReceipt({
  job = CI_JOB_NAME,
  queueUrl = QUEUE_URL,
  siblingNumber = SIBLING_BUILD,
} = {}) {
  return {
    ok: true,
    job,
    triggered: true,
    queueUrl,
    queueItem: { executable: { number: siblingNumber } },
  }
}

export function queueItemReceipt({
  url = QUEUE_URL,
  number = THIS_BUILD,
  gone = false,
} = {}) {
  return {
    ok: true,
    url,
    gone,
    executable: gone ? undefined : { number, url: `http://fake/job/${CI_JOB_NAME}/${number}/` },
  }
}

export function statusReceipt({
  identity = SQL_VIEW_IDENTITY,
  number = THIS_BUILD,
  building = false,
  result = 'SUCCESS',
  configFile = identity.configFile,
  branch = identity.head,
  tcList = '',
  omitTcList = false,
} = {}) {
  const parameters = [
    { name: 'Branch', value: branch },
    { name: 'ConfigFile', value: configFile },
  ]
  if (!omitTcList) parameters.push({ name: 'tcList', value: tcList })
  return {
    number,
    building,
    result,
    actions: [{ _class: 'hudson.model.ParametersAction', parameters }],
  }
}

export function jenkinsCannedEnv({
  job = matchingJob(),
  build = buildReceipt(),
  queueItem = queueItemReceipt(),
  status = statusReceipt(),
  jobExit,
} = {}) {
  const env = {
    QA_WDIO_JENKINS_JOB: JSON.stringify(job),
    QA_WDIO_JENKINS_BUILD: JSON.stringify(build),
    QA_WDIO_JENKINS_QUEUE_ITEM: JSON.stringify(queueItem),
    QA_WDIO_JENKINS_STATUS: JSON.stringify(status),
    QA_WDIO_CI_POLL_MS: '0',
  }
  if (jobExit != null) env.QA_WDIO_JENKINS_JOB_EXIT = String(jobExit)
  return env
}
