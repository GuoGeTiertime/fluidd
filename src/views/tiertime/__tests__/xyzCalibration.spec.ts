import { describe, expect, it } from 'vitest'
import {
  alignmentJob,
  automaticSites,
  calibrationContext,
  checkedWrite,
  motionReady,
  scanDefaults,
  validScan,
  site
} from '../xyzCalibration'

const sample = {
  toolhead: { homed_axes: 'xyz', axis_minimum: [0, 0, 0], axis_maximum: [300, 300, 500] },
  gcode_move: { gcode_position: [148.25, 150, 76.124, 0] },
  idle_timeout: { state: 'Ready' },
  print_stats: { state: 'standby' },
  virtual_sdcard: { is_active: false },
  save_variables: {
    variables: {
      xyzcal_main_x: 152,
      xyzcal_main_y: 138,
      xyzcal_main_z: 76,
      xyzcal_secondary_x: 148,
      xyzcal_secondary_y: 138,
      xyzcal_secondary_z: 76
    }
  }
}
const active = calibrationContext(sample, 60, '/webcam/?action=snapshot', 'r16')
const yes = () => true

describe('XYZ calibration', () => {
  it('requires a complete snapshot before issuing a motion request', () => {
    expect(motionReady(sample)).toBe(true)
    for (const changed of [
      { print_stats: { state: 'printing' } },
      { idle_timeout: { state: 'Printing' } },
      { toolhead: { homed_axes: 'xz' } },
      { virtual_sdcard: { is_active: true } },
      { virtual_sdcard: null }
    ]) {
      expect(motionReady({ ...sample, ...changed })).toBe(false)
    }
    expect(site({ xyzcal_main_x: 0, xyzcal_main_y: 0 }, false)).toBeUndefined()
    expect(alignmentJob('goMain', active, yes)?.script).toBe(
      'XYZCAL_GOTO SITE=MAIN X=152.000 Y=138.000 Z=76.000'
    )
    for (const zone of [
      { main: undefined },
      { main: [NaN, 138, 76] as const },
      { main: [301, 138, 76] as const }
    ]) {
      expect(
        alignmentJob('goMain', { ...active, main: zone.main ? [...zone.main] : undefined }, yes)
      ).toBeUndefined()
    }
  })
  it('bounds the secondary offset and verifies every stored coordinate', () => {
    const patch = alignmentJob('saveSecond', active, yes)
    expect(patch?.script).toContain('SET_DUAL_TOOL_OFFSET TOOL=1 X=-3.75 Y=12.00')
    const saved = {
      xyzcal_secondary_x: 148.25,
      xyzcal_secondary_y: 150,
      xyzcal_secondary_z: 76.12,
      t1_offset_x: -3.75,
      t1_offset_y: 12
    }
    expect(patch?.writes).toEqual(saved)
    expect(checkedWrite(saved, { ...saved, t1_offset_x: -3 })).toBe(false)
    expect(checkedWrite(saved, saved)).toBe(true)
    expect(alignmentJob('saveSecond', { ...active, current: [12, 150, 70] }, yes)).toBeUndefined()
    expect(alignmentJob('saveSecond', { ...active, main: undefined }, yes)).toBeUndefined()
  })
  it('keeps a manual ΔcxZ scan separate from the one-shot write', () => {
    const scan = scanDefaults({})
    expect(scan).toEqual({ ref: 3.8, high: 5.3, low: 2.3, interval: 0.5 })
    expect(scanDefaults({ t1_offset_z: 0.015 }).low).toBe(0.1)
    const job = alignmentJob('scan', active, yes, scan)
    expect(job?.script).toContain(
      'MAIN_Z=76.000 SEC_X=148.000 SEC_Y=138.000 T1_REF=3.80 OFF_HI=5.300 OFF_LO=2.300 STEP=0.500 AUTO=0 WRITE=0'
    )
    expect(job?.script).not.toContain('Z_MIN=')
    expect(job?.writes).toBeUndefined()
    expect(job?.long).toBe(true)
    for (const patch of [
      { high: NaN },
      { high: 30.01 },
      { low: 0.01 },
      { low: 5.3 },
      { low: 5.1 },
      { interval: 0.045 },
      { interval: 2.1 },
      { interval: 0.1234 }
    ]) {
      expect(validScan({ ...scan, ...patch })).toBe(false)
      expect(alignmentJob('scan', active, yes, { ...scan, ...patch })).toBeUndefined()
    }
    expect(alignmentJob('scan', active, k => k !== 'XYZCAL_DCXZ', scan)).toBeUndefined()
    expect(alignmentJob('scan', { ...active, v: { t1_offset_z: 3.79 } }, yes, scan)).toBeUndefined()
    expect(alignmentJob('scan', { ...active, main: [120, 120, 495] }, yes, scan)).toBeUndefined()
    expect(alignmentJob('scan', { ...active, minZ: 90 }, yes, scan)).toBeUndefined()
  })
  it('requires readback of host offsets before saving refined sites', () => {
    const info = {
      auto_main_x: 152.1,
      auto_main_y: 138,
      auto_main_z: 76,
      auto_sec_x: 148,
      auto_sec_y: 138,
      auto_sec_z: 76,
      ox: -4.1,
      oy: 0,
      dcx_solved_offset: 0.02
    }
    const state = { ...active, v: { t1_offset_x: -4.1, t1_offset_y: 0, t1_offset_z: 0.02 } }
    expect(automaticSites(info, state)?.xyzcal_main_x).toBe(152.1)
    expect(automaticSites(info, active)).toBeUndefined()
    expect(automaticSites({ ...info, ox: -4 }, state)).toBeUndefined()
    expect(automaticSites({ ...info, auto_sec_z: 55 }, state)).toBeUndefined()
  })
  it('rejects unsupported or low sites and keeps the configured Z limit', () => {
    expect(alignmentJob('auto', active, yes)?.script).toContain('XYZCAL_AUTO URL=')
    expect(alignmentJob('auto', { ...active, algorithm: 'nozzle_find' }, yes)?.script).toContain(
      'XYZCAL_FIND_AUTO URL='
    )
    expect(alignmentJob('auto', { ...active, minZ: 90 }, yes)).toBeUndefined()
    expect(alignmentJob('auto', { ...active, second: undefined }, yes)).toBeUndefined()
    for (const missing of ['XYZCAL_WRITE_OFFSET', 'XYZCAL_CANCEL', 'XYZCAL_AUTO']) {
      expect(alignmentJob('auto', active, k => k !== missing)).toBeUndefined()
    }
    expect(alignmentJob('center', active, yes)?.script).not.toContain('Z_MIN')
  })
})
