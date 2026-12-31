import { describe, it, expect } from 'vitest'
import { readNote } from '../feeds'
import { temperatureInputs, parameterInputs, validInput } from '../spoolFields'
import { usageStep, recordedUse } from '../spoolUsage'

const nozzle = { min: 170, max: 310 }
describe('spool temperature fields', () => {
  it('separates material values from heater setpoints and omits absent chambers', () => {
    const fields = temperatureInputs(
      { bed: 75, chamber: 45, extrude: 205 },
      { extrude: 243, standby: 0 },
      true,
      nozzle,
      90,
      undefined
    )
    expect(fields.map(i => i.key)).toEqual([
      'extrude',
      'standby',
      'melt',
      'drying_temperature',
      'bed'
    ])
    expect(fields.map(i => i.text)).toEqual(['243 °C', '0 °C', '—', '—', '75 °C'])
    expect(fields.map(i => i.max)).toEqual([310, 310, 310, 500, 90])
    expect(fields.map(i => i.min)).toEqual([170, 0, 1, 1, 0])
    expect(validInput(fields[0], 169)).toBe(false)
    expect(validInput(fields[1], 0)).toBe(true)
    expect(validInput(fields[2], 0)).toBe(false)
  })
  it('bounds older local records and cannot send a value with no limit', () => {
    const fields = temperatureInputs(
      { extrude: 218, bed: 70, chamber: 55 },
      { extrude: 290 },
      false,
      nozzle,
      160,
      40
    )
    expect(fields.map(i => i.key)).toEqual(['extrude', 'bed', 'chamber'])
    expect(fields.map(i => i.max)).toEqual([238, 90, 40])
    expect(fields[2].initial).toBe(40)
    expect(validInput(fields[0], 238)).toBe(true)
    for (const value of [-1, 39.2, 41, NaN, Infinity]) {
      expect(validInput(fields[2], value)).toBe(false)
    }
    expect(validInput({ ...fields[2], max: 0 }, 0)).toBe(false)
  })
})

describe('spool parameters and estimated use', () => {
  it('shows grams and three decimals of pressure advance without changing totals', () => {
    const [weight, pa, total] = parameterInputs({ capacity: 1000, pressureAdvance: 0.02 }, -12.4)
    expect(weight).toMatchObject({ text: '-12 g', initial: 0 })
    expect(pa.text).toBe('0.020')
    expect(total.text).toBe('1000 g')
    expect(validInput(weight, -1)).toBe(false)
    expect(validInput(weight, 10000)).toBe(true)
    expect(validInput(pa, 0.333)).toBe(true)
    expect(validInput(pa, 0.3333)).toBe(false)
    expect(validInput(pa, 1.1)).toBe(false)
    expect(validInput(total, 99)).toBe(false)
    expect(validInput(total, 5000)).toBe(true)
    expect(validInput(total, 5001)).toBe(false)
  })
  it('batches half-meter increments, ignores jumps and flushes a completed job', () => {
    expect(usageStep(4, 504, false)).toEqual({ checkpoint: 4, length: 0 })
    expect(usageStep(4, 505, false)).toEqual({ checkpoint: 505, length: 501 })
    expect(usageStep(505, 525, true).length).toBe(0)
    expect(usageStep(505, 526, true).length).toBe(21)
    expect(usageStep(500, 0, false)).toEqual({ checkpoint: 0, length: 0 })
    expect(usageStep(10, 1011, true)).toEqual({ checkpoint: 1011, length: 0 })
  })
  it('persists fractional and exhausted estimates without touching other metadata', () => {
    const raw = JSON.stringify({ kind: 'PLA', weight: 1, capacity: 1000, owner: 'example' })
    const next = recordedUse(raw, 600, 1.75)!
    expect(readNote(next).weight).toBeCloseTo(1 - (600 * 1.24 * Math.PI * 1.75 ** 2) / 4000, 6)
    expect(JSON.parse(next)).toMatchObject({ capacity: 1000, owner: 'example' })
    expect(recordedUse('invalid', 600, 1.75)).toBeUndefined()
    expect(recordedUse(raw, 600, 0)).toBeUndefined()
    expect(recordedUse('{"kind":"unknown","weight":10}', 505, 1.75)).toBeUndefined()
  })
})
