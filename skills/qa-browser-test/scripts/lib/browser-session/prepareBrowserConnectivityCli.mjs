import { prepareBrowserConnectivity } from './browserConnectivity.mjs'

const [runDir, appUrl, proxy = ''] = process.argv.slice(2)
if (!runDir || !appUrl) {
  console.error('Usage: prepareBrowserConnectivityCli.mjs <runDir> <appUrl> [proxy]')
  process.exit(1)
}
try {
  const evidence = await prepareBrowserConnectivity({ runDir, appUrl, configuredProxy: proxy || null })
  console.log(JSON.stringify({ mode: evidence.mode, reached_origin: evidence.reached_origin, config_path: evidence.config_path }))
} catch (error) {
  console.error(`Browser connectivity preflight failed: ${error.message}`)
  process.exit(2)
}
