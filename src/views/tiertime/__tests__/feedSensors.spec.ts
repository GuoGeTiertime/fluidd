import { describe, it, expect } from 'vitest'
import labels from '../feedLocales.json'
import { bufferRows } from '../feeds'
import { sensorGroups } from '../feedSensors'
import { panelObjects } from '../panelFeed'

const row = {
  name: 'b',
  extruder: 'extruder1',
  feeders: { one: { inlet: true, buffer: false } },
  buffer_state: { jam: false, full: true }
}
const rows = bufferRows({ filabuffer: { buffers: { b: row } } })
const input = {
  name: 'in',
  reading: {
    filabuffer: 'b',
    filabuffer_feeder: 'one',
    filabuffer_role: 'inlet',
    filament_detected: false
  }
}
describe('Filament sensor grouping', () => {
  it('keeps flags current but only receives visible lux without sample extrema', () => {
    const first = 'filament_light_sensor inlet1'
    const second = 'filament_light_sensor inlet2'
    const result = panelObjects([first, second, 'feeder feeder0'], {
      lights: ['inlet2'],
      overview: true
    })
    expect(result[first]).toContain('filament_detected')
    expect(result[first]).not.toContain('lux')
    expect(result[second]).toContain('lux')
    expect(result[second]).not.toContain('lux_min')
    expect(result[second]).not.toContain('lux_max')
    expect(result['feeder feeder0']).toBeUndefined()
  })
  it('pairs each optical point with its channel state instead of duplicating it', () => {
    const [group] = sensorGroups(rows, [input], {}, labels.en)
    expect(group.blocks[1].label).toBe('Channel 2-A')
    expect(group.blocks[1].points).toHaveLength(2)
    expect(group.blocks[1].points[1]).toMatchObject({ state: 'Present', light: input })
    expect(group.blocks[0].points.map(p => p.state)).toEqual(['Normal', 'Unknown', 'Full'])
  })
  it('keeps unknown readings separate from routed channels and handles binary-only inputs', () => {
    const [group, extra] = sensorGroups(
      rows,
      [input, { ...input, name: 'in2' }],
      { 'filament_switch_sensor test': { filament_detected: true } },
      labels.en
    )
    expect(group.blocks[1].points[1].light).toBeUndefined()
    expect(extra.blocks.flatMap(b => b.points.map(p => p.id))).toEqual([
      'in',
      'in2',
      'filament_switch_sensor test'
    ])
    expect(sensorGroups([], [], {}, labels.en)).toEqual([])
  })
})
