// The I/O boundary for references/platform-execution-routes.json — the platform -> execution
// route registry that executionRouteInference.mjs consumes as pure data.
//
// Read once at module load and frozen. The file is committed registry data that no run mutates,
// so a per-call read would buy nothing; and both consumers (the contract builder and the
// contract schema validator) are otherwise pure, which is easier to keep true when the read
// happens exactly here.
//
// Loading it, rather than declaring it in this tree, is deliberate on two counts: a new delivery
// client should get a route by editing references/ (the same accretion path a new surface token
// takes), and scripts/lib/ is under the noFeatureCoupling guard, which forbids exactly the
// product vocabulary the platform names are made of.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const REGISTRY_PATH = join(
  dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'references', 'platform-execution-routes.json',
)

function load() {
  const parsed = JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'))
  if (!parsed?.routes || typeof parsed.routes !== 'object' || Array.isArray(parsed.routes)) {
    throw new Error(`${REGISTRY_PATH}: "routes" must be an object of platform -> execution route`)
  }
  return Object.freeze({ ...parsed.routes })
}

/** The frozen platform -> route map. Throws at import if the registry is missing or malformed. */
export const PLATFORM_ROUTES = load()
