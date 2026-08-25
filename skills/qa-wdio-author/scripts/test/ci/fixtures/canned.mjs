import { WDIO_BRANCH } from '../../../lib/plan/authoringTargets.mjs'
import { CONFIG_FILE, SCRIPT_PATH, STORED_BRANCH } from '../../../lib/ci/ciConstants.mjs'

export const CI_JOB_NAME = 'LibraryWeb_ItemInfo_Description_Pipeline'
export const QUEUE_URL = 'http://fake/queue/item/99/'
export const SIBLING_BUILD = 7
export const THIS_BUILD = 42

export function matchingJob(overrides = {}) {
  const { parameters: parameterOverrides, ...rest } = overrides
  return {
    name: CI_JOB_NAME,
    leaf: true,
    _class: 'org.jenkinsci.plugins.workflow.job.WorkflowJob',
    scriptPath: SCRIPT_PATH,
    parameters: {
      Branch: STORED_BRANCH,
      ConfigFile: CONFIG_FILE,
      tcList: '',
      Tester: 'app',
      ...parameterOverrides,
    },
    ...rest,
  }
}

export function customAppJob() {
  return matchingJob({ parameters: { ConfigFile: 'CustomApp.config.xml' } })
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
  number = THIS_BUILD,
  building = false,
  result = 'SUCCESS',
  configFile = CONFIG_FILE,
  branch = WDIO_BRANCH,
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
