import { describe, it, expect } from 'vitest'
import { offsetDraft, offsetJob } from '../xyzOffset'

const v = { t1_offset_x: -3.02, t1_offset_y: 2, t1_offset_z: 3.8 }
const home = { homed_axes: 'xyz' }
const all = () => true
describe('T1 offset editor', () => {
  it('keeps XY and Z separate and validates both signed input and the prior reading', () => {
    const xy = offsetDraft('writeXY', v)
    const job = offsetJob({ ...xy, x: -2.156, y: 0 }, v, home, all)
    expect(job?.script).toContain('SET_DUAL_TOOL_OFFSET TOOL=1 X=-2.16 Y=0.00')
    expect(job?.script).toContain('DUAL_TOOL_INIT')
    expect(job?.detail).toContain('T0')
    expect(job?.writes).toEqual({ t1_offset_x: -2.16, t1_offset_y: 0 })
    expect(offsetJob(xy, { ...v, t1_offset_z: 3.65 }, home, all)).toBeUndefined()
    expect(offsetJob({ ...xy, x: 51 }, v, home, all)).toBeUndefined()
    expect(offsetJob({ ...xy, y: NaN }, v, home, all)).toBeUndefined()
    expect(offsetJob(xy, v, home, () => false)).toBeUndefined()
  })
  it('prefills the scan solution and skips initialization unless homed and supported', () => {
    const z = offsetDraft('writeZ', v, -1.35)
    expect(z.z).toBe(-1.35)
    expect(offsetDraft('writeZ', v, Infinity).z).toBe(3.8)
    const job = offsetJob(z, v, { homed_axes: 'xy' }, all)
    expect(job?.script).toContain('TOOL=1 Z=-1.35')
    expect(job?.script).not.toContain('DUAL_TOOL_INIT')
    expect(job?.writes).toEqual({ t1_offset_z: -1.35 })
    expect(offsetJob(z, v, home, k => k !== 'DUAL_TOOL_INIT')?.script).not.toContain(
      'DUAL_TOOL_INIT'
    )
    for (const n of [-20.1, 40.1, NaN]) {
      expect(offsetJob({ ...z, z: n }, v, home, all)).toBeUndefined()
    }
  })
})
