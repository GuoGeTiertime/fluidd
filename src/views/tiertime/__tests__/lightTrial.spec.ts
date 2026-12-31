import { describe, it, expect } from 'vitest'
import { bufferRows } from '../feeds'
import { parseTrial, snapshotTrial, trialReady, trialScript, trialSensors } from '../lightTrial'

const row = bufferRows({
  filabuffer: {
    buffers: {
      b: {
        mode: 'disabled',
        feed_mode: 'auto',
        extruder: 'extruder',
        runout: false,
        buffer_state: { jam: false },
        feeders: {
          a: { state: 'buffered', cur_feed_len: 0, is_feeding: false },
          b: { state: 'empty', cur_feed_len: 0, is_feeding: false }
        }
      }
    }
  }
})[0]
const data = Object.fromEntries(
  ['inlet', 'buffer', 'runout'].map((role, i) => [
    'filament_light_sensor ' + role,
    {
      filabuffer: 'b',
      filabuffer_feeder: 'a',
      filabuffer_role: role,
      lux_present: i + 1,
      lux_runout: 30 + i,
      jump_threshold: 1.25
    }
  ])
)
const trial = snapshotTrial(row, 'a', data)!
describe('Legacy transparent buffer trial', () => {
  it('requires separate unambiguous linked sensors for the same channel', () => {
    expect(trialSensors(row, 'b', data)).toBeUndefined()
    expect(
      trialSensors(row, 'a', {
        ...data,
        'filament_light_sensor extra': data['filament_light_sensor inlet']
      })
    ).toBeUndefined()
    expect(trialSensors({ ...row, nativeModes: true }, 'a', data)).toBeUndefined()
    expect(trial.points.map(p => p.name)).toEqual(['inlet', 'buffer', 'runout'])
  })
  it('backs up only valid values and rejects corrupt or foreign records', () => {
    expect(parseTrial(trial, 'b')).toEqual(trial)
    expect(() => parseTrial(trial, 'x')).toThrow()
    expect(() =>
      parseTrial({ ...trial, points: [...trial.points.slice(0, 2), trial.points[0]] }, 'b')
    ).toThrow()
    expect(() => parseTrial({ ...trial, feeder: 'a X=2' }, 'b')).toThrow()
    expect(() =>
      parseTrial({ ...trial, points: trial.points.map(p => ({ ...p, values: [12, 1, 10] })) }, 'b')
    ).toThrow()
  })
  it('uses only volatile writes, refuses active channels and does not restore over external changes', () => {
    const cmd = trialScript(trial, row, data)!
    expect(cmd.split('\n')).toHaveLength(3)
    expect(cmd).not.toContain('SAVE')
    expect(
      trialScript(
        trial,
        { ...row, channels: row.channels.map(c => ({ ...c, state: 'ready' })) },
        data
      )
    ).toBeUndefined()
    expect(trialScript(trial, { ...row, active: 'a' }, data)).toBeUndefined()
    expect(
      trialScript(
        trial,
        row,
        {
          ...data,
          'filament_light_sensor inlet': { ...data['filament_light_sensor inlet'], lux_present: 12 }
        },
        true
      )
    ).toBeUndefined()
    expect(trialReady(trial, row, data)).toBe(false)
    expect(trialReady(trial, row, data, true)).toBe(true)
  })
})
