import { describe, expect, it } from 'vitest'
import { controllerNotice, heaterTitle, sensorNotices } from '../homeStatus'
import { printLabels } from '../printParameters'
const words = printLabels('en')

describe('Tiertime dashboard alerts', () => {
  it('keeps firmware numbering and sensor names', () => {
    expect(heaterTitle('extruder3', words)).toBe('Nozzle 4')
    expect(heaterTitle('heater_generic PRINTING_ROOM', words)).toBe('Chamber')
    expect(heaterTitle('heater_generic ZONE_2', words)).toBe('ZONE_2')
    expect(heaterTitle('heater_generic FILAMENT_ROOM', words)).toBe('Filament chamber')
  })
  it('identifies heater shutdowns and preserves diagnostic text', () => {
    const raw = 'Heater extruder1 not heating at expected rate\nReset required'
    expect(controllerNotice('Fault', raw, words)).toBe(
      'Nozzle 2 · Heating fault\n' + raw + '\n' + words.checkConnection
    )
    expect(controllerNotice('Offline', '', words)).toBe('Offline\n' + words.checkConnection)
  })
  it('shows all faulty or missing readings without inventing values', () => {
    const row = {
      key: 'extruder',
      prettyName: 'Hot end',
      temperature: 25,
      power: 0,
      target: 0,
      minTemp: 0,
      maxTemp: 300,
      disconnected: false
    }
    expect(sensorNotices([row], ['extruder'], words)).toEqual([])
    const single = {
      toolhead: { extruder: 'extruder' },
      save_variables: { variables: { single_tool: 1 } }
    }
    const expected = ['extruder', 'extruder1', 'heater_bed']
    const inactive = { ...row, key: 'extruder1', disconnected: true }
    expect(sensorNotices([row, inactive], expected, words, single)).toEqual(
      sensorNotices([row], ['heater_bed'], words)
    )
    expect(sensorNotices([row], expected, words, single)).toEqual(
      sensorNotices([row], ['heater_bed'], words)
    )
    const lines = sensorNotices(
      [
        { ...row, temperature: 351 },
        { ...row, key: 'extruder1', disconnected: true }
      ],
      ['extruder', 'extruder1', 'heater_bed'],
      words
    )
    expect(lines).toHaveLength(3)
    expect(lines[0]).toContain('Reported reading 351 °C')
    expect(lines[1]).not.toContain('25')
    expect(lines[2]).toContain('Bed · temperature unavailable')
  })
})
