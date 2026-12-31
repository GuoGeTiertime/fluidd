import { describe, it, expect } from 'vitest'
import { record } from '../controls'
import { matchesNozzles, nozzleFamily, nozzleScript, switchIdle } from '../nozzleMode'
import { patchNozzles, sameSettings } from '../settingsProfile'

const actions = {
  'gcode_shell_command up300selectsingleex': {},
  'gcode_shell_command up300selectdualex': {}
}
const config = {
  printer: { name: 'UP300' },
  filament_global: { extruder_type: 'single', total_slots: 1, user: 'keep' },
  filament_slot_0: { name: 'A' }
}

describe('UP300 and UP600 nozzle selectors', () => {
  it('requires both exact commands, consistent identity and supported tools', () => {
    const m = { name: 'UP300HS', model: 32010 }
    expect(nozzleFamily(m, actions, [0])).toBe('up300')
    expect(nozzleFamily(m, actions, [0, 1])).toBe('up300')
    expect(nozzleFamily(m, actions, [0, 1, 2])).toBeUndefined()
    expect(nozzleFamily(m, {}, [0])).toBeUndefined()
    expect(nozzleFamily({ name: 'UPHT-300', model: 5002 }, actions, [0])).toBeUndefined()
    expect(nozzleFamily({ ...m, model: 5002 }, actions, [0])).toBeUndefined()
    expect(nozzleFamily({ ...m, name: 'UP300\nRESTART' }, actions, [0])).toBeUndefined()
    expect(nozzleScript('up600', 'single')).toBe('RUN_SHELL_COMMAND CMD=up600selectsingleex')
  })
  it('checks real main includes instead of descriptions or commented-out lines', () => {
    expect(matchesNozzles('# up600d\n[include up600.cfg] # printer\n', 'up600', 'single')).toBe(
      true
    )
    for (const text of [
      '# [include up300d.cfg]',
      '[include up300df.cfg]',
      '[include up300d.cfg]\n[include up600.cfg]'
    ]) {
      expect(matchesNozzles(text, 'up300', 'dual')).toBe(false)
    }
  })
  it('resets only the requested slot layout and preserves existing profiles', () => {
    const next = patchNozzles(JSON.stringify(config), 'single', 'dual')
    expect(JSON.parse(next!)).toEqual({
      ...config,
      filament_global: { extruder_type: 'dual', total_slots: 4, current_slot: 0, user: 'keep' }
    })
    const readback = record(JSON.parse(next!))
    expect(sameSettings(JSON.stringify(readback), next!)).toBe(true)
    expect(sameSettings(JSON.stringify({ ...readback, language: 'other' }), next!)).toBe(false)
    expect(patchNozzles(next!, 'single', 'dual')).toBeUndefined()
    expect(
      patchNozzles(JSON.stringify({ ...config, filament_global: [] }), 'single', 'dual')
    ).toBeUndefined()
    expect(patchNozzles(next!, 'dual', 'single')).toContain('"total_slots": 1')
  })
  it('rejects missing fields, active heaters, busy motion, pending changes and prints', () => {
    const data = {
      webhooks: { state: 'ready' },
      print_stats: { state: 'standby' },
      idle_timeout: { state: 'Ready' },
      configfile: { save_config_pending: false },
      virtual_sdcard: { is_active: false },
      extruder: { target: 0 }
    }
    expect(switchIdle(data, ['extruder'])).toBe(true)
    expect(switchIdle(data, ['extra'])).toBe(false)
    for (const patch of [
      { extruder: { target: 220 } },
      { print_stats: { state: 'paused' } },
      { idle_timeout: { state: 'Printing' } },
      { configfile: { save_config_pending: true } },
      { webhooks: {} },
      { virtual_sdcard: { is_active: true } }
    ]) {
      expect(switchIdle({ ...data, ...patch }, ['extruder'])).toBe(false)
    }
  })
})
