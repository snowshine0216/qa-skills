import { writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export class DebugSession {
  constructor({ runDir, phaseId, featureId, rounds, evaluators = [] }) {
    this.runDir = runDir
    this.phaseId = phaseId
    this.featureId = featureId
    this.rounds = rounds
    this.evaluators = evaluators
    this.actions = []
    this.sessionFile = join(runDir, '.debug_session.json')
  }

  async saveSession() {
    const sessionData = {
      phaseId: this.phaseId,
      featureId: this.featureId,
      rounds: this.rounds,
      actions: this.actions,
      timestamp: new Date().toISOString(),
    }
    await writeFile(this.sessionFile, JSON.stringify(sessionData, null, 2), 'utf8')
  }

  addAction(action) {
    this.actions.push({ ...action, timestamp: new Date().toISOString() })
  }
}

function buildFailurePatterns(rounds) {
  const failedValidators = new Map()
  for (const round of rounds) {
    if (!round.ok && round.validators) {
      for (const validator of round.validators) {
        if (!validator.ok) {
          if (!failedValidators.has(validator.name)) {
            failedValidators.set(validator.name, [])
          }
          failedValidators.get(validator.name).push(round.round)
        }
      }
    }
  }
  return failedValidators
}

export function createDebugCommands(session) {
  return {
    inspect: async (args) => {
      const output = []

      output.push(`=== Debug Session ===`)
      output.push(`Phase: ${session.phaseId}`)
      output.push(`Feature: ${session.featureId}`)
      output.push(`Run Directory: ${session.runDir}`)
      output.push('')

      output.push(`=== Round History ===`)
      for (const round of session.rounds) {
        const status = round.ok ? 'PASSED' : 'FAILED'
        const roundFile = join(session.runDir, `qa_plan_${session.phaseId}_r${round.round}.md`)
        const fileExists = existsSync(roundFile)

        output.push(`Round ${round.round}: ${status}`)
        output.push(`  File: ${roundFile} ${fileExists ? '✓' : '✗'}`)

        if (!round.ok && round.validators) {
          output.push(`  Validation Errors:`)
          for (const validator of round.validators) {
            if (!validator.ok) {
              output.push(`    - ${validator.name}: ${validator.message || 'Failed'}`)
            }
          }
        }
        output.push('')
      }

      const failedValidators = buildFailurePatterns(session.rounds)

      if (failedValidators.size > 0) {
        output.push(`=== Failure Patterns ===`)
        for (const [validatorName, rounds] of failedValidators) {
          output.push(`${validatorName}: Failed in rounds ${rounds.join(', ')}`)
        }
      }

      const result = { command: 'inspect', args, output: output.join('\n') }
      session.addAction(result)
      return result.output
    },

    edit: async (args) => {
      const result = { command: 'edit', args, output: `Edit command not yet implemented` }
      session.addAction(result)
      return result.output
    },

    validate: async (args) => {
      const result = { command: 'validate', args, output: `Validate command not yet implemented` }
      session.addAction(result)
      return result.output
    },

    help: async () => {
      return `Available commands:
  inspect     - View failed outputs and validation errors
  edit <file> - Open output files for manual editing
  validate    - Re-run validators on current files
  help        - Show this help message`
    },
  }
}
