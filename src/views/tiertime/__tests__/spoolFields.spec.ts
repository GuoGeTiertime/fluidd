import { describe, it, expect } from 'vitest'
import { temperatureInputs, validInput } from '../spoolFields'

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
