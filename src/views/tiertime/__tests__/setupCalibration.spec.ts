import { describe, expect, it } from 'vitest'
import { calibrationLines, calibrationState, setupCalibrationSteps } from '../setupCalibration'

describe('guided calibration', () => {
  it('uses only the active tools and keeps the native sequence', () => {
    const steps = (dual: boolean, single: boolean) =>
      setupCalibrationSteps(dual, single).map(item => item.command)
    const rest = ['UI_BED_PID', 'UI_SHAPER_CALIBRATE', 'UI_BEDMESH']
    expect(steps(false, false)).toEqual(['HOME_IF_NO_HOMED', 'UI_EXT_PID', ...rest])
    expect(steps(true, false)).toEqual([
      'HOME_IF_NO_HOMED',
      'UI_EXT_PID N=0',
      'UI_EXT_PID N=1',
      ...rest
    ])
    expect(steps(true, true)).toEqual(['HOME_IF_NO_HOMED', 'UI_EXT_PID N=0', ...rest])
  })
  it('requires explicit idle confirmation and refuses print and pause races', () => {
    const status = (idle: string, job: string) => ({
      idle_timeout: { state: idle },
      print_stats: { state: job }
    })
    expect(calibrationState(status('Ready', 'standby'))).toBe('idle')
    expect(calibrationState(status('Idle', 'complete'))).toBe('idle')
    expect(calibrationState(status('Printing', 'standby'))).toBe('busy')
    for (const state of ['paused', 'printing']) {
      expect(calibrationState(status('Idle', state))).toBe('printing')
    }
    expect(
      calibrationState({ ...status('Ready', 'standby'), virtual_sdcard: { is_active: true } })
    ).toBe('printing')
    for (const value of [
      undefined,
      {},
      status('Ready', 'error'),
      status('unknown', 'standby'),
      { idle_timeout: { state: 'Ready' } }
    ]) {
      expect(calibrationState(value)).toBe('unknown')
    }
  })
  it('keeps a small tail of complete messages', () => {
    expect(calibrationLines(['1', '2'], '3\r\n4\n5\n6\n7\n')).toEqual([
      '2',
      '3',
      '4',
      '5',
      '6',
      '7'
    ])
    expect(calibrationLines([], 'X'.repeat(9000))[0]?.length).toBe(512)
  })
})
