import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { describeSpawn, spawnResilient } from '../../../../../test-support/spawnResilient.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(HERE, '../../jenkins.mjs')
const FAKE_SCRIPT = resolve(HERE, 'fakeJenkins.mjs')

function startFakeProcess() {
  return new Promise((resolveStart, reject) => {
    const child = spawn(process.execPath, [FAKE_SCRIPT], {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: NODE_TIMEOUT_MS,
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      reject(new Error(`fake jenkins did not start\nstdout=${stdout}\nstderr=${stderr}`))
    }, 5000)
    child.stdout.on('data', (chunk) => {
      stdout += chunk
      const match = stdout.match(/^FAKE_JENKINS (\S+)/m)
      if (!match) return
      clearTimeout(timer)
      resolveStart({ child, baseUrl: match[1] })
    })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
}

function stopFakeProcess(child) {
  return new Promise((resolveStop) => {
    if (child.exitCode != null) {
      resolveStop()
      return
    }
    child.on('exit', () => resolveStop())
    child.kill('SIGTERM')
  })
}

function runJenkins(fake, args, extraEnv = {}) {
  const env = {
    ...process.env,
    JENKINS_WEB_DOSSIER_CI_URL: fake.baseUrl,
    JENKINS_WEB_DOSSIER_CI_USER: 'test',
    JENKINS_WEB_DOSSIER_CI_TOKEN: 'tok',
    JENKINS_POLL_MS: '1',
    JENKINS_POLL_MAX: '50',
    NO_PROXY: '*',
    no_proxy: '*',
    ...extraEnv,
  }
  delete env.HTTP_PROXY
  delete env.HTTPS_PROXY
  delete env.http_proxy
  delete env.https_proxy
  return spawnResilient(process.execPath, [SCRIPT, '--ci', 'web_dossier_ci', ...args], {
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
    env,
  })
}

function parseStdout(result) {
  return JSON.parse(result.stdout)
}

describe('jenkins.mjs CLI against a local fake Jenkins', () => {
  let fake

  beforeEach(async () => {
    fake = await startFakeProcess()
  })

  afterEach(async () => {
    await stopFakeProcess(fake.child)
  })

  it('build queueUrl is this POST Location, not queue.items[0]', { timeout: 45000 }, async () => {
    const result = runJenkins(fake, [
      'build',
      '--job', 'X',
      '--params', '{"Branch":"BCED-5250-item-info-description"}',
    ])
    expect(result.status, describeSpawn(result)).toBe(0)
    const body = parseStdout(result)
    expect(body.ok).toBe(true)
    expect(body.triggered).toBe(true)
    expect(body.job).toBe('X')
    expect(body.queueUrl).toBe(`${fake.baseUrl}/queue/item/99/`)
    expect(body.queueItem).toEqual({ id: 1, task: { name: 'leftover-sibling' } })
    const posts = await fetch(`${fake.baseUrl}/__test/posts`).then((res) => res.json())
    expect(posts[0].search).toContain('Branch=BCED-5250-item-info-description')
  })

  it('non-parameterized build also exposes queueUrl from Location', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['build', '--job', 'X'])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result).queueUrl).toBe(`${fake.baseUrl}/queue/item/99/`)
  })

  it('job --job returns WorkflowJob leaf summary', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['job', '--job', 'X'])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result)).toEqual({
      name: 'X',
      url: `${fake.baseUrl}/job/X/`,
      _class: 'org.jenkinsci.plugins.workflow.job.WorkflowJob',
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

  it('job --job fills scriptPath from config.xml when JSON omits definition', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['job', '--job', 'NoJsonScript'])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result).scriptPath).toBe('libraryTest/Jenkinsfile_web.groovy')
  })

  it('job MultiJob _class is not a leaf', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['job', '--job', 'Multi'])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result).leaf).toBe(false)
    expect(parseStdout(result)._class).toBe('com.tikal.jenkins.plugins.multijob.MultiJobProject')
  })

  it('queue-item polls until executable number 42', { timeout: 45000 }, () => {
    const queueUrl = `${fake.baseUrl}/queue/item/99/`
    const result = runJenkins(fake, ['queue-item', '--url', queueUrl])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result)).toEqual({
      ok: true,
      url: queueUrl,
      gone: false,
      executable: { number: 42, url: `${fake.baseUrl}/job/X/42/` },
    })
  })

  it('queue-item 404 is gone with exit 0', { timeout: 45000 }, () => {
    const queueUrl = `${fake.baseUrl}/queue/item/404/`
    const result = runJenkins(fake, ['queue-item', '--url', queueUrl])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result)).toEqual({
      ok: false,
      url: queueUrl,
      gone: true,
      executable: null,
    })
  })

  it('job without --job is usage exit 1', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['job'])
    expect(result.status, describeSpawn(result)).toBe(1)
  })

  it('queue-item without --url is usage exit 1', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['queue-item'])
    expect(result.status, describeSpawn(result)).toBe(1)
  })

  it('view-snapshot GETs the view tree and prints { view, jobs }', { timeout: 45000 }, async () => {
    const result = runJenkins(fake, ['view-snapshot', '--view', 'Report Editor'])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result)).toEqual({
      view: 'Report Editor',
      jobs: [
        {
          name: 'Running_Job',
          url: `${fake.baseUrl}/job/Running_Job/`,
          color: 'red_anime',
          buildable: true,
          inQueue: false,
          lastBuild: {
            number: 12, url: `${fake.baseUrl}/job/Running_Job/12/`, result: null, timestamp: 1700, building: true,
            causes: [{ upstreamProject: 'Multi', upstreamBuild: 3 }],
          },
          lastCompletedBuild: { number: 11, url: `${fake.baseUrl}/job/Running_Job/11/`, result: 'FAILURE', timestamp: 1600 },
        },
        {
          name: 'New_Job',
          url: `${fake.baseUrl}/job/New_Job/`,
          color: 'notbuilt',
          buildable: true,
          inQueue: true,
          lastBuild: null,
          lastCompletedBuild: null,
        },
      ],
    })
    const gets = await fetch(`${fake.baseUrl}/__test/view-gets`).then((res) => res.json())
    expect(gets).toEqual([{
      method: 'GET',
      view: 'Report Editor',
      tree: 'jobs[name,url,color,buildable,inQueue,lastBuild[number,url,result,timestamp,building,actions[causes[upstreamProject,upstreamBuild]]],lastCompletedBuild[number,url,result,timestamp]]',
    }])
    const posts = await fetch(`${fake.baseUrl}/__test/posts`).then((res) => res.json())
    expect(posts).toEqual([])
  })

  it('status --build with --tree GETs that build with the tree query', { timeout: 45000 }, async () => {
    const tree = 'number,building,timestamp,result,actions[parameters[name,value]]'
    const result = runJenkins(fake, ['status', '--job', 'Multi', '--build', '5', '--tree', tree])
    expect(result.status, describeSpawn(result)).toBe(0)
    expect(parseStdout(result)).toMatchObject({ number: 5, building: false })
    const gets = await fetch(`${fake.baseUrl}/__test/build-gets`).then((res) => res.json())
    expect(gets).toEqual([{ job: 'Multi', build: '5', tree }])
  })

  it('status --build without --tree GETs the full build (no tree query)', { timeout: 45000 }, async () => {
    const result = runJenkins(fake, ['status', '--job', 'Multi', '--build', '5'])
    expect(result.status, describeSpawn(result)).toBe(0)
    const gets = await fetch(`${fake.baseUrl}/__test/build-gets`).then((res) => res.json())
    expect(gets).toEqual([{ job: 'Multi', build: '5', tree: null }])
  })

  it('view-snapshot without --view is usage exit 1', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['view-snapshot'])
    expect(result.status, describeSpawn(result)).toBe(1)
    expect(result.stderr).toMatch(/view-snapshot --view <name>/)
  })

  it('view-snapshot on an unknown view exits 10', { timeout: 45000 }, () => {
    const result = runJenkins(fake, ['view-snapshot', '--view', 'Nope'])
    expect(result.status, describeSpawn(result)).toBe(10)
    expect(JSON.parse(result.stderr)).toMatchObject({ ok: false, status: 404 })
  })

  it('parameterized build POST failure exits 10', { timeout: 45000 }, () => {
    const result = runJenkins(fake, [
      'build',
      '--job', 'FailPost',
      '--params', '{"Branch":"x"}',
    ])
    expect(result.status, describeSpawn(result)).toBe(10)
    expect(result.stdout).not.toMatch(/"triggered": true/)
    expect(JSON.parse(result.stderr)).toMatchObject({ ok: false, status: 500 })
  })
})
