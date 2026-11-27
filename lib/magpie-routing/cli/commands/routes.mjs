import { AGENT_ROUTES, MAIN_DEFAULT, TIER_DEFAULTS } from '../../agent-routes.mjs'
import { GROUPS } from '../../groups.mjs'
import { PILOT_ADDR } from '../../pilot-env.mjs'
import { MATRIX_ROWS } from '../../route-policy.mjs'
import { buildRoutesTable, renderRoutesTable } from '../../routes-table.mjs'

export const ROUTES_USAGE = 'Usage: cc-magpie routes [--json]'

async function readCatalog(fetchImpl) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 1000)
  try {
    const response = await fetchImpl(`http://${PILOT_ADDR}/v1/models`, {
      method: 'GET',
      headers: { 'x-api-key': 'magpie' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const catalog = await response.json()
    return (catalog.data ?? []).map(({ id }) => id)
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

export async function runRoutes({
  args,
  fetchImpl = fetch,
  writeImpl = (text) => process.stdout.write(text),
  writeErrImpl = (text) => process.stderr.write(text),
}) {
  const json = args.length === 1 && args[0] === '--json'
  if (args.length > 0 && !json) throw new Error(ROUTES_USAGE)

  const catalogIds = await readCatalog(fetchImpl)
  if (catalogIds === null) writeErrImpl('cc-magpie: pilot gateway not reachable; every group shows as missing\n')
  const table = buildRoutesTable({
    groups: GROUPS,
    agentRoutes: AGENT_ROUTES,
    tierDefaults: TIER_DEFAULTS,
    mainDefault: MAIN_DEFAULT,
    matrix: MATRIX_ROWS,
    catalogIds: catalogIds ?? [],
  })
  writeImpl(json ? `${JSON.stringify(table, null, 2)}\n` : renderRoutesTable(table))
  return { status: 0, signal: null }
}
