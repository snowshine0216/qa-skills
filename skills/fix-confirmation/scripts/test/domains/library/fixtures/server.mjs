import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { digestValue } from '../../../../../../../lib/q4-workflow/evidence/codec.mjs'

const assets = ['index.html', 'styles.css', 'app.mjs'].map(name => ({ name,
  bytes: readFileSync(fileURLToPath(new URL('./isolated-app/' + name, import.meta.url)), 'utf8') }))
const escapeAttribute = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')

export async function startFixture({ mode = 'pass', targetOverride } = {}) {
  const target = targetOverride ?? { artifact: 'fixture-' + digestValue(assets), environment: 'controlled-library',
    configuration: 'fixture-' + digestValue({ mode, dataSet: 'synthetic-regions/v1' }) }
  const binding = { fixture: true, surface: 'Library', target, mode, dataSet: 'synthetic-regions/v1' }
  const server = createServer((request, response) => {
    const name = request.url === '/' ? 'index.html' : request.url.slice(1)
    const asset = assets.find(item => item.name === name)
    if (!asset) { response.writeHead(404); response.end('Not found'); return }
    response.setHeader('Content-Type', name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : 'text/javascript')
    response.end(asset.bytes.replace('__BINDING__', escapeAttribute(JSON.stringify(binding))))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { target, binding, url: 'http://127.0.0.1:' + server.address().port + '/',
    close: () => new Promise(resolve => server.close(resolve)) }
}
