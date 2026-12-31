import { describe, expect, it } from 'vitest'
import { feedFaultText } from '../feedFault'
import { printLabels } from '../printParameters'

const words = printLabels('en')
const buffers = {
  left: { extruder: 'extruder', error: 'runout' },
  right: { extruder: 'extruder3', error: 'jam' }
}
describe('Feed fault details', () => {
  it('keeps the firmware tool indices and localized reasons', () => {
    expect(feedFaultText({ filabuffer: { buffers } }, words)).toBe(
      'T0 / left · No feeder available\nT3 / right · Buffer jam'
    )
  })
  it('handles per-buffer firmware and unknown errors without inventing faults', () => {
    expect(
      feedFaultText({ 'filabuffer demo': { extruder: 'extruder1', error: 'A16' } }, words)
    ).toBe('T1 / demo · A16')
    expect(
      feedFaultText({ 'filabuffer demo': { extruder: 'extruder1', runout: true } }, words)
    ).toBe('')
    expect(feedFaultText({ filabuffer: { enabled: false, buffers } }, words)).toBe('')
    expect(feedFaultText({}, words)).toBe('')
  })
})
