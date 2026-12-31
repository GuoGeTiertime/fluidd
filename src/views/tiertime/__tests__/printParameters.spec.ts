import { describe, it, expect } from 'vitest'
import { panelObjects } from '../panelFeed'
import { parameterCommand, reading } from '../printParameters'

describe('Dashboard print parameters', () => {
  it('only adds the fields used for tuning while open', () => {
    const keys = ['gcode_move', 'extruder', 'extruder1', 'heater_bed']
    const main = panelObjects(keys, 'main')
    const tune = panelObjects(keys, 'adjust')
    expect(main.gcode_move).toEqual(['gcode_position'])
    expect(tune.gcode_move).toEqual(['gcode_position', 'speed_factor', 'extrude_factor'])
    expect(main.extruder1).not.toContain('pressure_advance')
    expect(tune.extruder1).toContain('pressure_advance')
    expect(tune.heater_bed).not.toContain('pressure_advance')
  })
  it('uses the live scale and keeps missing readings unavailable', () => {
    expect(reading(1.15)).toBe(115)
    expect(reading(0.046, true)).toBe(0.05)
    expect(reading(0, true)).toBe(0)
    for (const value of [-1, Infinity, NaN, undefined, null, '1']) expect(reading(value)).toBeNull()
  })
  it('only submits integer percentages in the native range', () => {
    expect(parameterCommand('speed', 10, '')).toBe('M220 S10')
    expect(parameterCommand('flow', 200, '')).toBe('M221 S200')
    for (const v of [9, 201, 100.1, NaN]) {
      expect(parameterCommand('speed', v, 'extruder')).toBeUndefined()
    }
  })
  it('targets the selected extruder and clamps nothing silently', () => {
    expect(parameterCommand('pressure', 0.2, 'extruder2')).toBe(
      'SET_PRESSURE_ADVANCE EXTRUDER=extruder2 ADVANCE=0.20'
    )
    expect(parameterCommand('pressure', 0, 'extruder')).toBe(
      'SET_PRESSURE_ADVANCE EXTRUDER=extruder ADVANCE=0.00'
    )
    for (const v of [-0.01, 0.001, 0.21, Infinity]) {
      expect(parameterCommand('pressure', v, 'extruder')).toBeUndefined()
    }
    for (const key of ['', 'heater_bed', 'extruder ADVANCE=1']) {
      expect(parameterCommand('pressure', 0.1, key)).toBeUndefined()
    }
  })
})
