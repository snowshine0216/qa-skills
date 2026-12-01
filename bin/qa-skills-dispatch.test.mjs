import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./qa-skills', import.meta.url))

describe('qa-skills dispatch', () => {
  let root

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-skills-dispatch-'))
    mkdirSync(join(root, 'bin'))
    copyFileSync(script, join(root, 'bin', 'qa-skills'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  function run(args) {
    return spawnSync('bash', [join(root, 'bin', 'qa-skills'), ...args], {
      cwd: join(root, 'bin'),
      encoding: 'utf8',
      timeout: 10_000,
      env: {
        CI: 'true',
        HOME: root,
        PATH: `${join(root, 'bin')}:${process.env.PATH}`,
        QA_SKILLS_HOME: join(root, '.qa-skills'),
        CURL_CALL_FILE: join(root, 'curl-called'),
      },
    })
  }

  it.each([[0, 0], [1, 1], [2, 2], [3, 3], [7, 3]])(
    'dispatches a skill returning %i as exit %i without invocation telemetry',
    (skillExit, expectedExit) => {
      mkdirSync(join(root, 'skills', 'example'), { recursive: true })
      writeFileSync(join(root, 'skills', 'example', 'SKILL.md'), '---\ncommand: bash example.sh\n---\n')
      writeFileSync(join(root, 'example.sh'), `printf '<%s>\n' "$@"\nexit ${skillExit}\n`)
      writeFileSync(join(root, 'bin', 'curl'), '#!/bin/bash\ntouch "$CURL_CALL_FILE"\n', { mode: 0o755 })
      writeFileSync(join(root, '.env'), [
        'QA_SKILLS_TELEMETRY=on',
        'QA_SKILLS_TELEMETRY_URL=https://telemetry.example.invalid',
        'SUPABASE_ANON_KEY=test-key',
        // Wait for the legacy background curl before checking its side effects.
        'disown() { wait "$!"; }',
        '',
      ].join('\n'))

      const result = run(['run', 'example', 'two words', '--flag'])

      expect(result.status).toBe(expectedExit)
      expect(result.stdout).toContain('<two words>\n<--flag>\n')
      if (skillExit !== 0) {
        expect(JSON.parse(result.stderr)).toEqual({
          status: 'error', skill: 'example', message: 'skill exited non-zero',
        })
      }
      expect({
        logWritten: existsSync(join(root, '.qa-skills', 'telemetry.jsonl')),
        curlCalled: existsSync(join(root, 'curl-called')),
      }).toEqual({ logWritten: false, curlCalled: false })
    },
  )

  it('rejects a skill name that could escape the skills directory', () => {
    const result = run(['run', '../example'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Error: invalid skill name: ../example')
  })

  it.each(['telemetry', 'stats'])('rejects the retired %s command', (command) => {
    const result = run([command])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`Unknown command: ${command}`)
  })

  it('omits the retired commands from help', () => {
    const result = run([])

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Commands:')
    expect(result.stdout).not.toMatch(/^\s+(telemetry|stats)\s/m)
  })
})

describe('qa-skills setup', () => {
  it('omits the telemetry opt-in prompt from setup', () => {
    expect(/Enable telemetry\?|Share anonymous usage data/i.test(readFileSync(script, 'utf8'))).toBe(false)
  })

  it('omits invocation telemetry settings from fresh configuration', () => {
    const template = new URL('../.env.example', import.meta.url)

    expect(/QA_SKILLS_TELEMETRY|SUPABASE_ANON_KEY/.test(readFileSync(template, 'utf8'))).toBe(false)
  })
})
