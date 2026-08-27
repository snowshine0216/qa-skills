export const JOB_API_TREE = '_class,name,url,definition[scriptPath],property[parameterDefinitions[name,type,defaultParameterValue[value]]]'

export const WORKFLOW_JOB_CLASS = 'org.jenkinsci.plugins.workflow.job.WorkflowJob'
export const MULTIJOB_CLASS = 'com.tikal.jenkins.plugins.multijob.MultiJobProject'
export const FOLDER_CLASS = 'com.cloudbees.hudson.plugins.folder.Folder'

function isFolderClass(className) {
  if (className === FOLDER_CLASS) return true
  return typeof className === 'string' && className.toLowerCase().includes('folder')
}

// Pure: a leaf is a Pipeline WorkflowJob, not a MultiJob or folder.
export function isLeafJob(className) {
  if (className === MULTIJOB_CLASS) return false
  if (isFolderClass(className)) return false
  return className === WORKFLOW_JOB_CLASS
}

function parameterDefault(definition) {
  const value = definition?.defaultParameterValue?.value
  return value == null ? '' : String(value)
}

function parameterMap(properties) {
  const parameters = {}
  for (const property of properties ?? []) {
    for (const definition of property.parameterDefinitions ?? []) {
      if (!definition?.name) continue
      parameters[definition.name] = parameterDefault(definition)
    }
  }
  return parameters
}

// Pure: Jenkins job api/json → skill-facing summary.
export function summarizeJob(apiJson) {
  const job = apiJson ?? {}
  return {
    name: job.name,
    url: job.url,
    _class: job._class,
    leaf: isLeafJob(job._class),
    scriptPath: job.definition?.scriptPath ?? null,
    parameters: parameterMap(job.property),
  }
}
