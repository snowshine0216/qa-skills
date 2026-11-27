import { describe, expect, it } from 'vitest'

import { RESERVED_COMMANDS, V1_USAGE, parseCommand } from '../command-router.mjs'

const AVAILABLE = ['magpie']

describe('parseCommand', () => {
  it('reserves the V2 subcommand words', () => {
    expect(RESERVED_COMMANDS).toEqual(['routes', 'groups', 'gateway', 'desktop', 'magpie'])
  })

  it.each([[[]], [['--resume', 'session-id']], [['write a plan']], [['-p', 'routes']]])(
    'treats %j as Claude arguments',
    (args) => {
      expect(parseCommand(args, AVAILABLE)).toEqual({ kind: 'claude', claudeArgs: args })
    },
  )

  it('dispatches an available subcommand with the remaining arguments', () => {
    expect(parseCommand(['magpie', 'usage', '7d'], AVAILABLE)).toEqual({
      kind: 'command',
      name: 'magpie',
      args: ['usage', '7d'],
    })
  })

  it('leaves argument validation of an available subcommand to the command', () => {
    expect(parseCommand(['magpie'], AVAILABLE)).toEqual({
      kind: 'command',
      name: 'magpie',
      args: [],
    })
  })

  it.each(['routes', 'groups', 'gateway', 'desktop'])(
    'reports reserved word %s as unavailable until registered',
    (name) => {
      expect(parseCommand([name, 'sync'], AVAILABLE)).toEqual({ kind: 'unavailable', name })
    },
  )

  it('dispatches a reserved word once it is registered', () => {
    expect(parseCommand(['routes', '--json'], ['magpie', 'routes'])).toEqual({
      kind: 'command',
      name: 'routes',
      args: ['--json'],
    })
  })

  it('treats every reserved word as unavailable when nothing is registered', () => {
    expect(parseCommand(['magpie', 'status'])).toEqual({ kind: 'unavailable', name: 'magpie' })
  })

  it.each([[['--', 'routes']], [['--', 'magpie', 'status']], [['--', '--magpie-status']]])(
    'sends everything after a leading -- to Claude unchanged: %j',
    (args) => {
      expect(parseCommand(args, AVAILABLE)).toEqual({
        kind: 'claude',
        claudeArgs: args.slice(1),
      })
    },
  )

  it.each([
    [['--magpie-status'], ['status']],
    [['--magpie-settings'], ['settings', 'list']],
    [['--magpie', 'groups'], ['groups']],
    [['--magpie', 'usage', '7d'], ['usage', '7d']],
  ])('maps V1 flag %j onto the magpie command', (args, magpieArgs) => {
    expect(parseCommand(args, AVAILABLE)).toEqual({
      kind: 'command',
      name: 'magpie',
      args: magpieArgs,
    })
  })

  it.each([[['--magpie-status', 'extra']], [['--magpie-settings', 'extra']], [['--magpie']]])(
    'keeps the V1 arity error for %j',
    (args) => {
      expect(() => parseCommand(args, AVAILABLE)).toThrow(V1_USAGE)
    },
  )

  it('keeps the V1 usage text', () => {
    expect(V1_USAGE).toBe(
      'Usage: cc-magpie [--magpie-status|--magpie-settings|--magpie <args...>|<claude args...>]',
    )
  })

  it('does not mutate its input', () => {
    const args = Object.freeze(['--', 'routes'])
    expect(() => parseCommand(args, AVAILABLE)).not.toThrow()
  })
})
