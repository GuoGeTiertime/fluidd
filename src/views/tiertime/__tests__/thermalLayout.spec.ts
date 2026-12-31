import { describe, expect, it } from 'vitest'
import { roomKey } from '../controls'
import {
  bufferRows,
  channelLabel,
  readNote,
  sensorFor,
  sensorValue,
  storedSlots,
  modelNamespace
} from '../feeds'
import { thermalGroups, visiblePage } from '../thermalLayout'

describe('Tiertime maintenance screens', () => {
  it('keeps individual bed and chamber readings accessible without crowding the main screen', () => {
    const keys = [
      'extruder',
      'extruder1',
      'heater_bed',
      'heater_generic heater_bed2',
      roomKey,
      roomKey + '-2',
      'heater_generic AUX'
    ]
    const rows = keys.map(key => ({ key }))
    const { main, zones } = thermalGroups(rows)
    expect(main.map(item => item.key)).toEqual([keys[0], keys[1], keys[2], roomKey, keys[6]])
    expect(zones).toEqual([rows[3], rows[5]])
    expect(thermalGroups(zones)).toEqual({ main: zones, zones: [] })
  })

  it('keeps a valid page when resizing, switching equipment or disconnecting', () => {
    expect(visiblePage(6, 2, 2)).toBe(2)
    expect(visiblePage(6, 4, 2)).toBe(1)
    expect(visiblePage(4, 4, 1)).toBe(0)
    expect(visiblePage(0, 4, 2)).toBe(0)
    expect(visiblePage(6, 4, -1)).toBe(0)
  })

  it('does not present suppressed or missing sensor data as a valid reading', () => {
    const value = { extruder: 'extruder', runout: false, buffer_state: { low: 0, full: 1 } }
    const buffer = (locked_feeder?: string) =>
      bufferRows({ 'filabuffer buffer0': { ...value, locked_feeder } })[0]
    expect(buffer().outlet).toBe(true)
    expect(buffer('feeder0').outlet).toBeUndefined()
    expect(buffer().indicators).toEqual({ jam: undefined, low: false, full: true })
    expect(sensorValue(undefined)).toBeUndefined()
    expect(sensorValue('false')).toBeUndefined()
    expect(sensorValue(false)).toBe(false)
  })
  it('uses buffer, feeder and sensor role together and ignores ambiguous optical readings', () => {
    const lights = ['one', 'two'].map(filabuffer => ({
      reading: { filabuffer, filabuffer_role: 'inlet', filabuffer_feeder: 'feeder0' }
    }))
    expect(sensorFor(lights, 'two', 'inlet', 'feeder0')).toBe(lights[1])
    expect(sensorFor(lights, 'two', 'buffer', 'feeder0')).toBeUndefined()
    expect(sensorFor([...lights, ...lights], 'two', 'inlet', 'feeder0')).toBeUndefined()
  })
  it('numbers channels independently in each buffer', () => {
    expect(channelLabel(0, 0)).toBe('1-A')
    expect(channelLabel(1, 1)).toBe('2-B')
    expect(channelLabel(1, 26)).toBe('2-27')
  })
  it('finds custom slots after reload without importing other printer records', () => {
    const namespace = 'tt.spool.printer.30010.'
    const keys = [
      namespace + '0',
      namespace + '8',
      namespace + '01',
      namespace + '-5',
      namespace + 'NaN',
      namespace + '1.1',
      'tt.spool.another.30010.6',
      'tt.spool.printer.300100.9'
    ]
    expect(storedSlots(namespace, keys)).toEqual([0, 8])
  })
  it('separates different model names served at one address under the same numeric model', () => {
    const base = 'tt.spool.printer.30010.'
    const a = modelNamespace(base, 'UP1000-HT')
    const b = modelNamespace(base, 'UP400 Pro')
    const keys = [a + '1', b + '2', base + '0']
    expect(storedSlots(a, keys)).toEqual([1])
    expect(storedSlots(b, keys)).toEqual([2])
    expect(storedSlots(modelNamespace(base, undefined), keys)).toEqual([0])
  })

  it('handles old spool notes and validates material type and capacity', () => {
    expect(readNote('{"weight":0,"name":"Black"}')).toMatchObject({ weight: 0, name: 'Black' })
    expect(readNote('{"capacity":1000,"kind":"PLA"}')).toMatchObject({
      capacity: 1000,
      kind: 'PLA'
    })
    expect(readNote('{"capacity":-2,"kind":5}')).toMatchObject({
      capacity: undefined,
      kind: undefined
    })
    expect(readNote('invalid')).toEqual({})
  })
})
