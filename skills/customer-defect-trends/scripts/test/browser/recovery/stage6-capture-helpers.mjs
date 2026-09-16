import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, extname, relative, resolve, sep } from 'node:path'

const sha256 = (value) => createHash('sha256').update(value).digest('hex')

async function attachJson(testInfo, name, value) {
  await testInfo.attach(name, {
    body: Buffer.from(`${JSON.stringify(value, null, 2)}\n`),
    contentType: 'application/json',
  })
}

export async function attachStage6Capture({
  page,
  testInfo,
  journeyId,
  synthetic,
  mode,
  api,
  targetUrl,
} = {}) {
  const html = await page.content()
  const htmlPath = testInfo.outputPath(`${journeyId}.html`)
  const screenshotPath = testInfo.outputPath(`${journeyId}.png`)
  await writeFile(htmlPath, html)
  await page.screenshot({ path: screenshotPath, fullPage: true })
  const manager = await page.evaluate(async () => fetch('/api/manager?release=25.12').then((response) => response.json()))
  const indexBytes = await page.evaluate(async () => fetch('/').then((response) => response.text()))
  const servedIdentity = {
    candidateRevision: manager.candidateRevision ?? manager.bundleVersion,
    staticSha: sha256(indexBytes),
    snapshotId: manager.snapshotId,
    bundleVersion: manager.bundleVersion,
    reviewRevision: manager.reviewRevision,
    originContext: manager.originContext ?? {
      snapshotId: manager.snapshotId,
      reviewRevision: manager.reviewRevision,
    },
  }
  const journeyEvidence = {
    journeyId,
    synthetic,
    mode,
    targetUrl,
    realInstanceAcceptance: mode === 'live',
    apiClaimIds: [
      ...(api.sourceObservations ?? []),
      ...(api.findings ?? []),
      ...(api.caseMechanisms ?? []),
    ].map((row) => row.findingId),
  }
  await testInfo.attach('reviewed-html', { path: htmlPath, contentType: 'text/html' })
  await attachJson(testInfo, 'journey-evidence', journeyEvidence)
  await attachJson(testInfo, 'served-identity', servedIdentity)
  await attachJson(testInfo, 'findings-api', api)
  await attachJson(testInfo, 'served-assets', {
    index: { path: '/', sha256: servedIdentity.staticSha },
  })
}

async function referenceResponse(root, request, response) {
  const pathname = new URL(request.url ?? '/', 'http://local').pathname
  const path = resolve(root, pathname === '/' ? 'index.html' : pathname.slice(1))
  const rel = relative(root, path)
  if (rel.startsWith('..') || rel.startsWith(`..${sep}`)) {
    response.writeHead(404).end()
    return
  }
  const types = {
    '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.woff2': 'font/woff2',
  }
  try {
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' })
    response.end(await readFile(path))
  } catch {
    response.writeHead(404).end()
  }
}

export async function startReferenceServer({ manifest, repositoryRoot, listen }) {
  const index = manifest.derivatives.find((row) => row.path.includes('recovery-reference/index.html'))
  const root = dirname(resolve(repositoryRoot, index.path))
  const server = createServer((request, response) => {
    referenceResponse(root, request, response).catch(() => response.writeHead(500).end())
  })
  await listen(server)
  return { server, url: `http://127.0.0.1:${server.address().port}` }
}
