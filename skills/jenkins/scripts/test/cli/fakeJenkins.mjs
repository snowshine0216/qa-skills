import { realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

const WORKFLOW = 'org.jenkinsci.plugins.workflow.job.WorkflowJob'
const MULTIJOB = 'com.tikal.jenkins.plugins.multijob.MultiJobProject'

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

function workflowJob(origin, name) {
  return {
    _class: WORKFLOW,
    name,
    url: `${origin}/job/${encodeURIComponent(name)}/`,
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
  }
}

function multiJob(origin, name) {
  return {
    _class: MULTIJOB,
    name,
    url: `${origin}/job/${encodeURIComponent(name)}/`,
    definition: { scriptPath: 'Jenkinsfile_Library_Customapp_Multijob.groovy' },
    property: [],
  }
}

function workflowJobWithoutDefinition(origin, name) {
  return {
    _class: WORKFLOW,
    name,
    url: `${origin}/job/${encodeURIComponent(name)}/`,
    property: workflowJob(origin, name).property,
  }
}

function scriptPathOnlyConfigXml() {
  return [
    '<?xml version="1.1" encoding="UTF-8"?>',
    '<flow-definition>',
    '  <definition>',
    '    <scriptPath>libraryTest/Jenkinsfile_web.groovy</scriptPath>',
    '  </definition>',
    '</flow-definition>',
    '',
  ].join('\n')
}

function reportEditorView(origin) {
  const job = (name) => `${origin}/job/${name}/`
  return {
    _class: 'hudson.model.ListView',
    jobs: [
      {
        _class: 'hudson.model.FreeStyleProject',
        name: 'Running_Job',
        url: job('Running_Job'),
        color: 'red_anime',
        buildable: true,
        inQueue: false,
        lastBuild: {
          _class: 'b', number: 12, url: `${job('Running_Job')}12/`, result: null, timestamp: 1700, building: true,
          actions: [{ _class: 'c', causes: [{ _class: 'u', upstreamProject: 'Multi', upstreamBuild: 3 }] }],
        },
        lastCompletedBuild: { _class: 'b', number: 11, url: `${job('Running_Job')}11/`, result: 'FAILURE', timestamp: 1600 },
      },
      { _class: 'hudson.model.FreeStyleProject', name: 'New_Job', url: job('New_Job'), color: 'notbuilt', buildable: true, inQueue: true, lastBuild: null, lastCompletedBuild: null },
    ],
  }
}

function viewNameFromPath(pathname) {
  const parts = pathname.split('/')
  return parts[1] === 'view' ? decodeURIComponent(parts[2] ?? '') : ''
}

function jobNameFromPath(pathname) {
  const parts = pathname.split('/')
  return parts[1] === 'job' ? decodeURIComponent(parts[2] ?? '') : ''
}

export function startFakeJenkins() {
  const posts = []
  const viewGets = []
  const buildGets = []
  let queueItemHits = 0

  const server = createServer((req, res) => {
    const origin = `http://${req.headers.host}`
    const url = new URL(req.url, origin)
    const { pathname } = url

    if (req.method === 'GET' && pathname === '/crumbIssuer/api/json') {
      sendJson(res, 200, { crumb: 'crumb-value', crumbRequestField: 'Jenkins-Crumb' })
      return
    }

    if (req.method === 'GET' && pathname === '/__test/posts') {
      sendJson(res, 200, posts)
      return
    }

    if (req.method === 'GET' && pathname === '/__test/view-gets') {
      sendJson(res, 200, viewGets)
      return
    }

    if (req.method === 'GET' && pathname === '/__test/build-gets') {
      sendJson(res, 200, buildGets)
      return
    }

    const buildMatch = pathname.match(/^\/job\/([^/]+)\/(\d+)\/api\/json$/)
    if (req.method === 'GET' && buildMatch) {
      buildGets.push({ job: decodeURIComponent(buildMatch[1]), build: buildMatch[2], tree: url.searchParams.get('tree') })
      sendJson(res, 200, { _class: 'b', number: Number(buildMatch[2]), building: false, timestamp: 9, result: 'SUCCESS' })
      return
    }

    if (pathname.startsWith('/view/') && pathname.endsWith('/api/json')) {
      const view = viewNameFromPath(pathname)
      viewGets.push({ method: req.method, view, tree: url.searchParams.get('tree') })
      if (req.method !== 'GET' || view !== 'Report Editor') {
        sendJson(res, 404, { error: 'no such view' })
        return
      }
      sendJson(res, 200, reportEditorView(origin))
      return
    }

    if (req.method === 'POST' && pathname.endsWith('/buildWithParameters')) {
      const name = jobNameFromPath(pathname)
      posts.push({ name, search: url.search })
      if (name === 'FailPost') {
        sendJson(res, 500, { error: 'cannot build' })
        return
      }
      res.writeHead(201, { Location: `${origin}/queue/item/99/` })
      res.end()
      return
    }

    if (req.method === 'POST' && pathname.endsWith('/build')) {
      posts.push({ name: jobNameFromPath(pathname), search: url.search })
      res.writeHead(201, { Location: `${origin}/queue/item/99/` })
      res.end()
      return
    }

    if (req.method === 'GET' && pathname === '/queue/api/json') {
      sendJson(res, 200, { items: [{ id: 1, task: { name: 'leftover-sibling' } }] })
      return
    }

    if (req.method === 'GET' && pathname === '/queue/item/99/api/json') {
      queueItemHits += 1
      if (queueItemHits === 1) {
        sendJson(res, 200, { _class: 'hudson.model.Queue$WaitingItem' })
        return
      }
      sendJson(res, 200, { executable: { number: 42, url: `${origin}/job/X/42/` } })
      return
    }

    if (req.method === 'GET' && pathname === '/queue/item/404/api/json') {
      sendJson(res, 404, { error: 'not found' })
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/job/') && pathname.endsWith('/config.xml')) {
      const name = jobNameFromPath(pathname)
      if (name === 'NoJsonScript') {
        res.writeHead(200, { 'Content-Type': 'application/xml' })
        res.end(scriptPathOnlyConfigXml())
        return
      }
      res.writeHead(404)
      res.end()
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/job/') && pathname.endsWith('/api/json')) {
      const name = jobNameFromPath(pathname)
      if (name === 'Multi') {
        sendJson(res, 200, multiJob(origin, name))
        return
      }
      if (name === 'X') {
        sendJson(res, 200, workflowJob(origin, name))
        return
      }
      if (name === 'NoJsonScript') {
        sendJson(res, 200, workflowJobWithoutDefinition(origin, name))
        return
      }
      sendJson(res, 404, { error: 'no such job' })
      return
    }

    res.writeHead(404)
    res.end()
  })

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      const baseUrl = `http://127.0.0.1:${port}`
      resolve({
        baseUrl,
        port,
        posts,
        close: () => new Promise((done, fail) => {
          server.close((err) => (err ? fail(err) : done()))
        }),
      })
    })
  })
}

const _resolvedSelf = fileURLToPath(import.meta.url)
const _resolvedArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (_resolvedSelf === _resolvedArgv1) {
  const fake = await startFakeJenkins()
  process.stdout.write(`FAKE_JENKINS ${fake.baseUrl}\n`)
  const shutdown = () => fake.close().then(() => process.exit(0))
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}
