import { describe, expect, it } from 'vitest'
import labels from '../feedLocales.json'
import { bufferRows } from '../feeds'
import {
  calibrationScript,
  readSample,
  readyToSample,
  sensorTarget,
  verifyCalibration
} from '../lightCalibration'

const row = bufferRows({
  filabuffer: {
    buffers: {
      test: {
        extruder: 'extruder',
        mode: 'disabled',
        feeders: { one: { is_feeding: false, cur_feed_len: 0, state: 'empty' } }
      }
    }
  }
})[0]
const lamps = ['runout', 'buffer', 'inlet'].map(role => ({
  name: 'tl_' + role,
  reading: { filabuffer: 'test', filabuffer_feeder: 'one', filabuffer_role: role }
}))
const target = sensorTarget(row, lamps, labels.en)!
const point = target.points[0]
describe('Reviewed optical calibration', () => {
  it('sorts each linked inlet before its buffer and the outlet last; rejects ambiguous storage', () => {
    expect(target.points.map(p => p.label)).toEqual([
      'Channel 1-A · Inlet',
      'Channel 1-A · Buffer',
      'Buffer outlet'
    ])
    expect(
      sensorTarget(row, [...lamps, { ...lamps[2], name: 'TL-INLET' }], labels.en)
    ).toBeUndefined()
    expect(sensorTarget({ ...row, name: 'other' }, lamps, labels.en)).toBeUndefined()
  })
  it('requires a stopped automatic feed path during sampling, even if motor power is off', () => {
    expect(readyToSample({ ...row, powered: false })).toBe(true)
    for (const patch of [
      { mode: 'work' },
      { manual: true },
      { locked: true },
      { active: 'one' },
      { channels: [] }
    ]) {
      expect(readyToSample({ ...row, ...patch })).toBe(false)
    }
  })
  it('classifies both boundaries and never turns missing samples into zero', () => {
    expect(
      [null, 0, 4.99, 5, 9.99, 10].map(lux_max => readSample(point, { lux_min: 0, lux_max }).grade)
    ).toEqual(['empty', 'empty', 'low', 'warn', 'warn', 'normal'])
    expect(readSample(point, { lux_min: -1, lux_max: 20 }).grade).toBe('empty')
  })
  it('serializes only the reviewed selection, rejects duplicate and foreign sensor names', () => {
    const sample = readSample(point, { lux_min: 2.11, lux_max: 28 })
    expect(calibrationScript(target, [sample], 7)).toBe(
      'APPLY_AFS_LIGHT_CALIBRATION BUFFER=test SAMPLES=tl_inlet:2.11:28 SENSITIVITY=7'
    )
    for (const values of [
      [],
      [sample, sample],
      [{ ...sample, name: 'other' }],
      [{ ...sample, min: 42 }]
    ]) {
      expect(calibrationScript(target, values, 1)).toBeUndefined()
    }
    for (const level of [0, 1.1, 11, NaN]) {
      expect(calibrationScript(target, [sample], level)).toBeUndefined()
    }
  })
  it('checks min/max, rounded live thresholds and the saved level', () => {
    const samples = [readSample(point, { lux_min: 2, lux_max: 12 })]
    const variables = {
      fls_tl_inlet_cal_min: 2,
      fls_tl_inlet_cal_max: 12,
      fls_tl_inlet_present: 3.19,
      fls_tl_inlet_runout: 8.82,
      fls_tl_inlet_jump: 1.504,
      fls_buf_test_sensitivity: 4
    }
    const status = {
      save_variables: { variables },
      'filament_light_sensor tl_inlet': { lux_present: 3.2, lux_runout: 8.8, jump_threshold: 1.5 }
    }
    expect(verifyCalibration(status, 'test', samples, 4)).toEqual({ level: true, missing: [] })
    variables.fls_tl_inlet_jump = 1.51
    expect(verifyCalibration(status, 'test', samples, 3)).toEqual({
      level: false,
      missing: ['tl_inlet']
    })
  })
})
