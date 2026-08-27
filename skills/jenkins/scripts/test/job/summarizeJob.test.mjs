import { describe, it, expect } from 'vitest'
import { JOB_API_TREE, isLeafJob, summarizeJob } from '../../lib/job/summarizeJob.mjs'

const WORKFLOW = 'org.jenkinsci.plugins.workflow.job.WorkflowJob'
const MULTIJOB = 'com.tikal.jenkins.plugins.multijob.MultiJobProject'
const FOLDER = 'com.cloudbees.hudson.plugins.folder.Folder'

describe('JOB_API_TREE', () => {
  it('requests class, scriptPath, and parameter defaults', () => {
    expect(JOB_API_TREE).toContain('_class')
    expect(JOB_API_TREE).toContain('definition[scriptPath]')
    expect(JOB_API_TREE).toContain('property[parameterDefinitions[name,type,defaultParameterValue[value]]]')
  })
})

describe('isLeafJob', () => {
  it('is true only for a Pipeline WorkflowJob', () => {
    expect(isLeafJob(WORKFLOW)).toBe(true)
  })

  it('is false for a MultiJob', () => {
    expect(isLeafJob(MULTIJOB)).toBe(false)
  })

  it('is false for a folder', () => {
    expect(isLeafJob(FOLDER)).toBe(false)
  })
})

describe('summarizeJob', () => {
  it('maps WorkflowJob api json to leaf, scriptPath, and parameter defaults', () => {
    const summary = summarizeJob({
      _class: WORKFLOW,
      name: 'LibraryWeb_ItemInfo_Description',
      url: 'http://ci/job/LibraryWeb_ItemInfo_Description/',
      definition: { scriptPath: 'libraryTest/Jenkinsfile_web.groovy' },
      property: [
        {
          parameterDefinitions: [
            { name: 'Branch', type: 'StringParameterDefinition', defaultParameterValue: { value: 'm2021' } },
            { name: 'ConfigFile', type: 'StringParameterDefinition', defaultParameterValue: { value: 'ItemInfo_Description.config.xml' } },
            { name: 'tcList', type: 'StringParameterDefinition', defaultParameterValue: { value: '' } },
            { name: 'Tester', type: 'StringParameterDefinition', defaultParameterValue: { value: 'app' } },
          ],
        },
      ],
    })
    expect(summary).toEqual({
      name: 'LibraryWeb_ItemInfo_Description',
      url: 'http://ci/job/LibraryWeb_ItemInfo_Description/',
      _class: WORKFLOW,
      leaf: true,
      scriptPath: 'libraryTest/Jenkinsfile_web.groovy',
      parameters: {
        Branch: 'm2021',
        ConfigFile: 'ItemInfo_Description.config.xml',
        tcList: '',
        Tester: 'app',
      },
    })
  })

  it('keeps extra parameters such as Tester in the map', () => {
    const summary = summarizeJob({
      _class: WORKFLOW,
      name: 'X',
      url: 'http://ci/job/X/',
      definition: { scriptPath: 'libraryTest/Jenkinsfile_web.groovy' },
      property: [
        {
          parameterDefinitions: [
            { name: 'Tester', type: 'StringParameterDefinition', defaultParameterValue: { value: 'app' } },
            { name: 'Team', type: 'StringParameterDefinition', defaultParameterValue: { value: 'CT' } },
          ],
        },
      ],
    })
    expect(summary.parameters.Tester).toBe('app')
    expect(summary.parameters.Team).toBe('CT')
  })

  it('uses an empty string when a parameter default is missing', () => {
    const summary = summarizeJob({
      _class: WORKFLOW,
      name: 'X',
      url: 'http://ci/job/X/',
      definition: { scriptPath: 'libraryTest/Jenkinsfile_web.groovy' },
      property: [
        {
          parameterDefinitions: [
            { name: 'tcList', type: 'StringParameterDefinition' },
            { name: 'Password', type: 'PasswordParameterDefinition', defaultParameterValue: {} },
          ],
        },
      ],
    })
    expect(summary.parameters.tcList).toBe('')
    expect(summary.parameters.Password).toBe('')
  })

  it('marks a MultiJob as not a leaf', () => {
    const summary = summarizeJob({
      _class: MULTIJOB,
      name: 'LibraryWeb_CustomApp_Multijob',
      url: 'http://ci/job/LibraryWeb_CustomApp_Multijob/',
      definition: { scriptPath: 'Jenkinsfile_Library_Customapp_Multijob.groovy' },
      property: [],
    })
    expect(summary.leaf).toBe(false)
    expect(summary.scriptPath).toBe('Jenkinsfile_Library_Customapp_Multijob.groovy')
  })

  it('marks a folder as not a leaf and has no scriptPath', () => {
    const summary = summarizeJob({
      _class: FOLDER,
      name: 'LibraryWeb',
      url: 'http://ci/job/LibraryWeb/',
    })
    expect(summary.leaf).toBe(false)
    expect(summary.scriptPath).toBeNull()
    expect(summary.parameters).toEqual({})
  })
})
