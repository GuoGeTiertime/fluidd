import { describe, it, expect } from 'vitest'
import { binaryLamp, diagramLights, diagramPage, turnRoutes } from '../feedDiagram'
import { bufferRows } from '../feeds'
import { panelObjects } from '../panelFeed'
const row = bufferRows({
  filabuffer: {
    buffers: {
      A: {
        name: 'bufferA',
        extruder: 'extruder',
        locked_feeder: 'feeder0',
        feeders: { feeder0: {}, feeder1: {}, feeder2: {} }
      }
    }
  }
})[0]
const fields = ['filabuffer', 'filabuffer_role', 'filabuffer_feeder']
const point = {
  filabuffer: 'bufferA',
  filabuffer_feeder: 'feeder0',
  filabuffer_role: 'inlet',
  filament_detected: true
}
const a = 'filament_light_sensor one'
const b = 'filament_light_sensor two'
describe('feed diagram', () => {
  it('requests the selected presence bits without raw optical or calibration data', () => {
    const objects = panelObjects([a, b, 'feeder f', 'filabuffer'], {
      lights: ['one'],
      presenceOnly: true
    })
    expect(objects[a]).toEqual([...fields, 'enabled', 'filament_detected'])
    expect(objects[b]).toEqual(fields)
    expect(objects).not.toHaveProperty('feeder f')
    expect(objects.filabuffer).toBeNull()
  })
  it('ignores missing, disabled, out-of-scope and ambiguous signals', () => {
    const p = diagramLights({ [a]: point }, [row])[0]
    expect(binaryLamp(p.inlet, ['one'])).toBe(true)
    expect(binaryLamp(p.inlet, [])).toBeUndefined()
    expect(binaryLamp(p.outlet)).toBeUndefined()
    expect(
      binaryLamp(diagramLights({ [a]: { ...point, enabled: false } }, [row])[0].inlet)
    ).toBeUndefined()
    expect(diagramLights({ [a]: point, [b]: point }, [row])[0].inlet).toBeUndefined()
    expect(diagramLights({ [a]: point }, [{ ...row, lockedFeeder: '' }])[0].inlet).toBeUndefined()
  })
  it('turns only the visible routes and wraps each group at its own length', () => {
    const b = { ...row, key: 'B', channels: [...row.channels, ...row.channels] }
    const pages = turnRoutes([row, b], { A: 1, B: 1, C: 1 })
    expect(pages).toEqual({ A: 0, B: 2, C: 1 })
    expect(diagramPage({ ...row, manual: true }, 2)).toBe(0)
    expect(diagramPage(row, 8)).toBe(1)
  })
})
