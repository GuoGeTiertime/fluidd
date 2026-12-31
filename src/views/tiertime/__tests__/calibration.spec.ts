import {
  baselineScript,
  calibrationModel,
  emptyMeasures,
  meshColor,
  meshView,
  pidRange,
  skewCommand
} from '../calibration'
import type { HeatItem } from '../controls'

const bed: HeatItem = {
  key: 'heater_bed',
  min: 1,
  max: 115,
  editable: true,
  initial: 60,
  target: 0,
  temperature: 25,
  linked: false
}

describe('Tiertime ScreenQML calibration', () => {
  it('transposes X/Y and restricts reference values to the selected temperature', () => {
    const data = {
      probed_matrix: [
        [1, 2, 3],
        [4, 5, 6]
      ],
      base_mesh_temp: 60,
      base_mesh: {
        bed_temp: 60,
        probed_matrix: [
          [1, 2, 3],
          [2, 3, 4]
        ]
      }
    }
    expect(meshView(data, 'meshCurrent', 30)).toEqual([
      [1, 4],
      [2, 5],
      [3, 6]
    ])
    expect(meshView(data, 'meshBase', 60)).toEqual([
      [1, 2],
      [2, 3],
      [3, 4]
    ])
    expect(meshView(data, 'meshDiff', 60)).toEqual([
      [0, 2],
      [0, 2],
      [0, 2]
    ])
    expect(meshView(data, 'meshDiff', 90)).toEqual([])
    expect(meshView({ ...data, base_mesh_temp: 30 }, 'meshBase', 60)).toEqual([])
    expect(meshView({ ...data, mesh_min: [5, 5] }, 'meshDiff', 60)).toEqual([])
    expect(meshView({ ...data, probed_matrix: [[2]] }, 'meshDiff', 60)).toEqual([])
    expect(data.probed_matrix).toEqual([
      [1, 2, 3],
      [4, 5, 6]
    ])
  })
  it('does not present invalid data as a calibrated surface', () => {
    for (const probed_matrix of [null, [], [[]], [[NaN]], [[2, 1], [0]], [[0, '1']]]) {
      expect(meshView({ probed_matrix }, 'meshCurrent', 60)).toEqual([])
    }
    expect(meshColor(-0.8)).toBe('rgba(51,51,255,0.85)')
    expect(meshColor(0.8)).toBe('rgba(255,51,51,0.85)')
  })
  it('checks supported baseline temperatures, cooling and hardware limits', () => {
    expect(baselineScript(bed, 60)).toBe('UI_BASELINE_CALIBRATE TEMP=60\nM140 S0')
    expect(baselineScript({ ...bed, temperature: 65 }, 60)).toBeDefined()
    expect(baselineScript({ ...bed, temperature: 65.1 }, 60)).toBeUndefined()
    expect(baselineScript({ ...bed, temperature: NaN }, 60)).toBeUndefined()
    expect(baselineScript({ ...bed, max: 80 }, 90)).toBeUndefined()
    expect(baselineScript({ ...bed, editable: false }, 30)).toBeUndefined()
    expect(baselineScript(bed, 70)).toBeUndefined()
    expect(baselineScript(undefined, 60)).toBeUndefined()
  })
  it('bounds ScreenQML PID defaults by the active tool and linked heater limits', () => {
    expect(pidRange(bed, 60)).toEqual({ min: 30, max: 80, initial: 60 })
    expect(pidRange({ ...bed, max: 65 }, 60).max).toBe(65)
    expect(pidRange({ ...bed, key: 'extruder1', initial: 235, max: 255 }, 60)).toEqual({
      min: 50,
      max: 255,
      initial: 235
    })
    expect(pidRange({ ...bed, key: 'heater_generic PRINTING_ROOM' }, 60).max).toBe(40)
  })
  it('preserves empty measurements and validates edge and diagonal pairs separately', () => {
    const values = emptyMeasures()
    expect(skewCommand(values)).toBeUndefined()
    values[0][0] = '80.25'
    expect(skewCommand(values)).toContain('XX=80.25,80')
    values[3][0] = '100'
    expect(skewCommand(values)).toBeUndefined()
    values[3][1] = '100.25'
    expect(skewCommand(values)).toContain('XY=100,100.25')
    values[3][1] = '107'
    expect(skewCommand(values)).toBeUndefined()
    expect(emptyMeasures()[0]).toEqual(['', '80.0'])
  })
  it('keeps both measured lengths within the screen input limits', () => {
    for (const value of ['9.99', '1000.01', '80.125', '1e2', '-15']) {
      const values = emptyMeasures()
      values[0] = [value, value]
      expect(skewCommand(values)).toBeUndefined()
    }
    for (const value of ['10.00', '1000.00']) {
      const values = emptyMeasures()
      values[3] = [value, value]
      expect(skewCommand(values)).toContain('XY=')
    }
  })
  it('selects only an exact model name, independent of shared product IDs', () => {
    expect(calibrationModel('UP1000-HT', true)).toBe('NHTest-UPHT-1000.gcode')
    expect(calibrationModel('UPHT300', false)).toBe('skew_calibration_UPHT-300.gcode')
    expect(calibrationModel('UP400', true)).toBe('NHTest-UP400.gcode')
    for (const name of ['UP400 Pro', 'UP700', '30010', 'UP400/../UP300', null]) {
      expect(calibrationModel(name, false)).toBeUndefined()
    }
  })
})
