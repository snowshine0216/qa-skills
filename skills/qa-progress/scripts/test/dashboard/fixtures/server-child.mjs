import { startServer } from '../../../lib/dashboard/server.mjs'

const [root, dbPath] = process.argv.slice(2)
const { url } = await startServer({ root, dbPath, port: 0 })
process.send({ url })
