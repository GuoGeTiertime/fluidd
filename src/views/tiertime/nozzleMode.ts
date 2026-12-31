import { numberValue, record } from './controls'

export type NozzleMode = 'single' | 'dual'
export type NozzleFamily = 'up300' | 'up600'

const commands = {
  up300: { single: 'up300selectsingleex', dual: 'up300selectdualex' },
  up600: { single: 'up600selectsingleex', dual: 'up600selectdualex' }
} as const

// Only the two TierConfig template pairs support this particular switch.
// UPHT-300 is a different machine. Never derive shell commands from a model label.
export function nozzleFamily(model: unknown, settings: Record<string, unknown>, tools: number[]) {
  const info = record(model)
  const id = numberValue(info.model)
  const name = String(info.name || '').toLowerCase()
  if (tools.length < 1 || tools.length > 2 || !tools.every((tool, i) => tool === i)) return
  const family: NozzleFamily | undefined = /^up300(?:hs|d|df)?$/.test(name)
    ? 'up300'
    : /^up600d?$/.test(name)
      ? 'up600'
      : undefined
  if (!family) return
  if (
    id != null &&
    !(family === 'up300'
      ? (id >= 32000 && id < 33000) || id === 300 || id === 3002
      : (id >= 33000 && id < 34000) || id === 600)
  ) {
    return
  }
  const entries = Object.values(commands[family]).every(
    cmd => 'gcode_shell_command ' + cmd in settings
  )
  if (entries) return family
}

export function nozzleScript(family: NozzleFamily, mode: NozzleMode) {
  return 'RUN_SHELL_COMMAND CMD=' + commands[family][mode]
}

// Check the real main include, ignoring comments and rejecting ambiguous templates.
export function matchesNozzles(text: string, family: NozzleFamily, mode: NozzleMode) {
  if (!text || text.length > 1048576) return false
  const includes = Array.from(
    text.matchAll(/^\s*\[include\s+(up(?:300|600)(?:d|df)?\.cfg)\]\s*(?:[#;].*)?$/gim),
    m => m[1].toLowerCase()
  )
  return includes.length === 1 && includes[0] === family + (mode === 'dual' ? 'd' : '') + '.cfg'
}

export function switchIdle(data: Record<string, unknown>, heaters: string[]) {
  const state = record(data.print_stats).state
  const idle = record(data.idle_timeout).state
  return (
    (state === 'standby' || state === 'complete' || state === 'cancelled') &&
    (idle === 'Idle' || idle === 'Ready') &&
    record(data.virtual_sdcard).is_active === false &&
    record(data.webhooks).state === 'ready' &&
    record(data.configfile).save_config_pending === false &&
    heaters.length > 0 &&
    heaters.every(key => record(data[key]).target === 0)
  )
}
