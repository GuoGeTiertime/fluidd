import { expect, describe, it } from 'vitest'
import {
  canAdjustLight,
  confirmedLight,
  lightChange,
  lightRange,
  lightRevision,
  lightValues,
  linkedBuffer,
  validPair
} from '../optical'
import { panelObjects } from '../panelFeed'
const sensor = {
  filabuffer: 'test',
  lux_present: 12.3,
  lux_runout: 32.4,
  jump_threshold: 1.79,
  lux: 10
}
const draft = lightValues(sensor)
const sample = (mode: string, state: string, moving: unknown, length = 0) => {
  const row = {
    extruder: 'extruder',
    mode,
    active_feeder: '',
    feeders: { one: { state, is_feeding: moving, cur_feed_len: length } }
  }
  return linkedBuffer({ filabuffer: { buffers: { test: row } } }, sensor)!
}
describe('Optical threshold editor', () => {
  it('only edits fully stopped linked feeders; pause requires a disabled buffer', () => {
    expect(canAdjustLight(sample('work', 'insert', false), false)).toBe(true)
    expect(canAdjustLight(sample('work', 'buffered', false), false)).toBe(false)
    expect(canAdjustLight(sample('work', 'insert', false), true)).toBe(false)
    expect(canAdjustLight(sample('disabled', 'ready', false), true)).toBe(true)
    for (const moving of [true, undefined]) {
      expect(canAdjustLight(sample('disabled', 'ready', moving), false)).toBe(false)
    }
    expect(canAdjustLight(sample('disabled', 'ready', false, 1), false)).toBe(false)
  })
  it('does not rewrite the pair for a jump-only change or allow extra arguments', () => {
    expect(lightChange('input-1', 'macro', sensor, draft, false, true)?.command).toBe(
      'SET_AFS_LIGHT_THRESHOLD SENSOR=input-1 JUMP_THRESHOLD=1.79'
    )
    expect(lightChange('input-1', 'macro', sensor, draft, true, false)?.command).toBe(
      'SET_AFS_LIGHT_THRESHOLD SENSOR=input-1 LUX_PRESENT=12.3 LUX_RUNOUT=32.4'
    )
    expect(lightChange('input-1 S=0', 'macro', sensor, draft, true, true)).toBeUndefined()
    expect(
      lightChange('input', 'legacy', { calib_var_prefix: 'fls_a b' }, draft, true, true)
    ).toBeUndefined()
  })
  it('rejects rounded collisions, excessive precision and nonfinite ranges', () => {
    for (const n of [0, 12.34, 32.4, 1000000, NaN]) {
      expect(validPair({ ...draft, lux_present: n })).toBe(false)
    }
    for (const n of [0, 0.001, 1.234, NaN, 1000000]) {
      expect(
        lightChange('s', 'macro', sensor, { ...draft, jump_threshold: n }, false, true)
      ).toBeUndefined()
    }
    expect(lightRange(4, 3)).toBeUndefined()
    expect(lightRange(null, 5)).toBeUndefined()
    expect(lightRange(0, 100)).toEqual({ min: 0, max: 100 })
  })
  it('requires both live and persistent readback including the legacy manual flag', () => {
    const values = { fls_input_present: 12.3, fls_input_runout: 32.4, fls_input_jump: 1.79 }
    const change = lightChange('input', 'macro', sensor, draft, true, true)!
    expect(confirmedLight(change, sensor, values)).toBe(true)
    expect(confirmedLight(change, sensor, {})).toBe(false)
    expect(confirmedLight(change, { ...sensor, jump_threshold: 1 }, values)).toBe(false)
    const old = lightChange('input', 'legacy', sensor, draft, true, true)!
    expect(confirmedLight(old, sensor, values)).toBe(false)
    expect(confirmedLight(old, sensor, { ...values, fls_input_manual_threshold: true })).toBe(true)
  })
  it('invalidates a draft on threshold and routing changes only', () => {
    expect(lightRevision({ ...sensor, lux: 50 })).toBe(lightRevision(sensor))
    expect(lightRevision({ ...sensor, filabuffer: 'other' })).not.toBe(lightRevision(sensor))
    expect(lightRevision({ ...sensor, jump_threshold: 2 })).not.toBe(lightRevision(sensor))
  })
  it('subscribes only to the selected sample range', () => {
    const key = 'filament_light_sensor x'
    const data = panelObjects([key, key + 'a', 'feeder f'], { lights: ['x'], inspect: true })
    expect(data[key]).toEqual(expect.arrayContaining(['lux_min', 'lux_max', 'lux', 'cal_lux_min']))
    expect(data[key + 'a']).not.toContain('lux')
    expect(data['feeder f']).toBeUndefined()
  })
})
