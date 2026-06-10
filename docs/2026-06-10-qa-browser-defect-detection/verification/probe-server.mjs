// Deterministic signal-emitting page for the Plan-A ErrorSignal shape probe.
// Serves a page that triggers every signal class the deferred nits care about:
//   1. uncaught JS exception        -> console (pageerror)
//   2. console.error                -> console (error level)
//   3. console.warn                 -> console (warning level)
//   4. fetch -> 404                 -> network (status 404) + console echo (same url)
//   5. fetch -> 500                 -> network (status 500) + console echo (same url)
//   6. fetch -> connection refused  -> network (status 0?) + console echo (same url)
// The 404/500/refused each also console.error the SAME url so we can test whether a
// console report and a network report of the same failed request collapse to one signalKey.
import { createServer } from 'node:http'

const PORT = Number(process.env.PROBE_PORT || 8791)

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>probe</title></head>
<body><h1 id="ok">probe page</h1>
<script>
  // 2. console.error (plain)
  console.error('synthetic console error: plain message no url');
  // 3. console.warn
  console.warn('synthetic console warning: deprecation-style');
  // 4. network 404 + console echo of same url
  fetch('/api/missing').then(r => { if (!r.ok) console.error('request failed: /api/missing returned ' + r.status); });
  // 5. network 500 + console echo of same url
  fetch('/api/boom').then(r => { if (!r.ok) console.error('request failed: /api/boom returned ' + r.status); });
  // 6. connection refused (dead port) + console echo of same url
  fetch('http://127.0.0.1:1/dead').catch(e => console.error('request failed: http://127.0.0.1:1/dead ' + e.message));
  // 1. uncaught exception (last, after a tick, so it lands in the capture window)
  setTimeout(() => { throw new Error('synthetic uncaught boom from page script'); }, 50);
</script>
</body></html>`

const server = createServer((req, res) => {
  if (req.url === '/' || req.url === '') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(PAGE)
    return
  }
  if (req.url === '/api/missing') {
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'not found' }))
    return
  }
  if (req.url === '/api/boom') {
    res.writeHead(500, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'internal' }))
    return
  }
  res.writeHead(204)
  res.end()
})

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`probe-server listening on http://127.0.0.1:${PORT}/\n`)
})
