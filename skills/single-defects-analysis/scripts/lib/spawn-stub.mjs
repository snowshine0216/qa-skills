import { writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const RUNNERS = {
  claude: (task, outputFile) => {
    const res = spawnSync('claude', ['--print', task], { encoding: 'utf8' })
    if (res.error) throw res.error
    writeFileSync(outputFile, res.stdout, 'utf8')
  },
  codex: (task, outputFile) => {
    const res = spawnSync('codex', [task], { encoding: 'utf8' })
    if (res.error) throw res.error
    writeFileSync(outputFile, res.stdout, 'utf8')
  },
}

export function processManifest(manifest) {
  const requests = manifest.requests ?? []
  const bridge = process.env.SPAWN_BRIDGE ?? 'stub'
  const customBin = !['stub', 'claude', 'codex'].includes(bridge) ? bridge : null

  if (customBin) {
    const result = spawnSync(customBin, process.argv.slice(2), { stdio: 'inherit' })
    return { delegated: true, exitCode: result.status }
  }

  let processed = 0
  for (const req of requests) {
    const args = req?.openclaw?.args ?? {}
    const { label = 'pr', task, output_file: outputFile } = args
    if (!outputFile) continue

    if (bridge === 'stub' || !task) {
      const content = `# PR Impact\n\nPR analysis stubbed for \`${label}\`.\nSet \`SPAWN_BRIDGE=claude\` or \`SPAWN_BRIDGE=codex\` to enable real analysis.\n`
      writeFileSync(outputFile, content, 'utf8')
      console.log(`[spawn-bridge] Stubbed: ${label}`)
    } else {
      const runner = RUNNERS[bridge]
      console.log(`[spawn-bridge] Running ${bridge} for ${label}...`)
      runner(task, outputFile)
      console.log(`[spawn-bridge] Done: ${label} → ${outputFile}`)
    }
    processed++
  }
  return { processed }
}

// CLI entry point
if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const manifestPath = process.argv[2]
  if (!manifestPath) { console.error('Usage: spawn-stub.mjs <manifest.json>'); process.exit(1) }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const result = processManifest(manifest)
  console.log(`SPAWN_BRIDGE_DONE: ${result.processed ?? 0}`)
}
