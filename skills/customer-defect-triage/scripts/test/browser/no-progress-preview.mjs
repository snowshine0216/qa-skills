import { createTriageServer } from '../../lib/http/server.mjs'
import { largeProjection } from '../snapshot/fixtures.mjs'
const server = createTriageServer({ readProjection: async () => largeProjection() })
server.listen(0, '127.0.0.1', () => process.stdout.write(`http://127.0.0.1:${server.address().port}/?view=no-progress\n`))
