import { describe, expect, it } from 'vitest'
import { bufferRows, routeCommand, needsCut, sensorFor } from '../feeds'
import { panelObjects } from '../panelFeed'
const feeder = { state: 'ready', inlet: true, buffer: false }
const buffer = {
  extruder: 'extruder',
  name: 'one',
  mode: 'work',
  feed_mode: 'auto',
  runout: false,
  feeders: { left: feeder }
}
const [row] = bufferRows({ filabuffer: { enabled: true, buffers: { one: buffer } } })
describe('Feeder operation sheet', () => {
  it('uses device limits for retraction and blocks on unknown, locked or jammed routes', () => {
    expect(routeCommand(row, 'left', 'retract')).toBe(
      'FILA_BUFFER_RETRACT_FILAMENT BUFFER=one FEEDER=left'
    )
    const linked = { ...row.channels[0], buffer: true }
    expect(needsCut(row, linked)).toBe(true)
    expect(routeCommand({ ...row, channels: [linked] }, 'left', 'retract')).toBeUndefined()
    for (const patch of [
      { manual: true },
      { jam: true },
      { locked: true },
      { powered: false },
      { busy: true },
      { outlet: undefined },
      { name: 'other\ncommand' }
    ]) {
      expect(routeCommand({ ...row, ...patch }, 'left', 'retract')).toBeUndefined()
    }
    for (const patch of [
      { inlet: false },
      { buffer: undefined },
      { state: 'init' },
      { state: 'empty' }
    ]) {
      expect(
        routeCommand({ ...row, channels: [{ ...row.channels[0], ...patch }] }, 'left', 'retract')
      ).toBeUndefined()
    }
  })
  it('limits light readings to unique, named points in one buffer', () => {
    const keys = ['filament_light_sensor l', 'filament_light_sensor r', 'feeder left']
    const sub = panelObjects(keys, { lights: ['l'], readingsOnly: true })
    expect(sub[keys[0]]).toContain('lux')
    expect(sub[keys[0]]).not.toContain('lux_min')
    expect(sub[keys[1]]).not.toContain('lux')
    expect(sub[keys[2]]).toBeUndefined()
    const lamp = {
      reading: { filabuffer: 'one', filabuffer_role: 'inlet', filabuffer_feeder: 'left' }
    }
    expect(sensorFor([lamp], 'one', 'inlet', 'left')).toBe(lamp)
    expect(sensorFor([lamp, lamp], 'one', 'inlet', 'left')).toBeUndefined()
    expect(sensorFor([lamp], 'other', 'inlet', 'left')).toBeUndefined()
  })
})
