// Confluence read-client dependency wiring for Phase 1 sibling retrieval
// (spec §3/§6, plan Task 15). Binds a resolved read-config to the 5
// lib/confluence/read-client.mjs operations via closure so the rest of the
// sibling pipeline (retrieve.mjs / candidateDiscovery.mjs / hydrate.mjs)
// receives config-free fns, matching their documented `deps` contract.
// `convertXMindToMarkdown` never touches the network/config and is passed
// straight through.
import { homedir } from 'node:os'
import { join } from 'node:path'
import * as defaultReadClient from '../../../../../lib/confluence/read-client.mjs'
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { convertXMindToMarkdown as defaultConvertXMindToMarkdown } from '../../../../../lib/xmind/convert.mjs'

function defaultCliConfigPath() {
  return join(homedir(), '.confluence-cli', 'config.json')
}

// Pure given its inputs: binds `config` into the 4 read-client ops that need
// it. `exportPageMarkdown` takes no config (it shells the `confluence`
// export CLI directly) but is still exposed here so callers get one
// complete, symmetric deps object.
export function buildConfluenceDeps(config, { readClient = defaultReadClient, convertXMindToMarkdown = defaultConvertXMindToMarkdown } = {}) {
  return {
    searchPages: (args) => readClient.searchPages({ config, ...args }),
    listChildren: (args) => readClient.listChildren({ config, ...args }),
    listAttachments: (args) => readClient.listAttachments({ config, ...args }),
    downloadAttachment: (args) => readClient.downloadAttachment({ config, ...args }),
    exportPageMarkdown: (args) => readClient.exportPageMarkdown(args),
    convertXMindToMarkdown,
  }
}

// I/O edge: resolves Confluence read-client credentials (env/.env tuple,
// then ~/.confluence-cli/config.json) and returns bound deps, or `null` —
// NEVER throws. A credential-less run must still let Phase 1 complete;
// runSiblingRetrieval degrades a missing `deps` to an unreachable/empty
// manifest (spec §7 outcome semantics) rather than crashing Phase 1.
//
// The 2nd param is an internal test/DI seam beyond the documented
// `(env)` signature — production call sites pass only `env`.
export function resolveDefaultConfluenceDeps(env = process.env, {
  cliConfigPath = defaultCliConfigPath(),
  readFileSyncImpl,
  loadDotenvImpl = loadDotenv,
  readClient,
  convertXMindToMarkdown,
} = {}) {
  try {
    const envConfig = mergeConfig(env, loadDotenvImpl())
    const config = resolveConfluenceReadConfig({ envConfig, cliConfigPath, readFileSyncImpl })
    return buildConfluenceDeps(config, { readClient, convertXMindToMarkdown })
  } catch (err) {
    console.warn(
      `[sibling-retrieval] no complete Confluence read-client credentials (${err?.message || err}); ` +
      'sibling retrieval will degrade to an unreachable/empty manifest',
    )
    return null
  }
}
