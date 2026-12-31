import { record } from './controls'
import type locales from './feedLocales.json'
import { channelLabel, sensorFor, sensorValue, type BufferRow } from './feeds'
type Words = typeof locales.en

export type Lamp = { name: string; reading: Record<string, unknown> }
export type Signal = {
  id: string
  label: string
  context: string
  state: string
  compact: boolean
  light?: Lamp
}
type Block = { label: string; shared: boolean; points: Signal[] }
export type SensorGroup = { key: string; label: string; row?: BufferRow; blocks: Block[] }

export function sensorGroups(
  rows: BufferRow[],
  lights: Lamp[],
  switches: Record<string, unknown>,
  w: Words
) {
  const used = new Set<string>()
  const state = (value: boolean | undefined, on = w.present, off = w.absent) =>
    value === undefined ? w.unknown : value ? on : off
  const groups: SensorGroup[] = []
  for (const [index, row] of rows.entries()) {
    const context = w.nozzle.replace('%1', String(row.tool + 1))
    const label = w.bufferName.replace('%1', String(index + 1))
    const outlet = sensorFor(lights, row.name, 'runout')
    const shared: Signal[] = []
    if (outlet) {
      used.add(outlet.name)
      shared.push({
        id: outlet.name,
        label: w.outlet,
        context,
        state: state(sensorValue(outlet.reading.filament_detected)),
        compact: false,
        light: outlet
      })
    }
    for (const key of ['jam', 'low', 'full'] as const) {
      const yes = key === 'jam' ? w.jammed : key === 'low' ? w.low : w.full
      const off = key === 'full' ? w.notFull : w.normal
      shared.push({
        id: row.name + '/' + key,
        context,
        label: key === 'jam' ? w.jamSensor : key === 'low' ? w.lowSensor : w.fullSensor,
        state: state(row.indicators[key], yes, off),
        compact: true
      })
    }
    const blocks: Block[] = [{ label: '', shared: true, points: shared }]
    for (const [i, c] of row.channels.entries()) {
      const channel = w.channel + channelLabel(row.tool, i)
      const points: Signal[] = []
      for (const key of ['buffer', 'inlet'] as const) {
        const light = sensorFor(lights, row.name, key, c.name)
        if (light) used.add(light.name)
        const bypass = c.name === row.lockedFeeder
        if (!light && bypass) continue
        const value = sensorValue(bypass ? light?.reading.filament_detected : c[key])
        const title = light
          ? key === 'buffer'
            ? w.bufferLabel
            : w.inletLabel
          : key === 'buffer'
            ? w.channelBuffer
            : w.inletState
        points.push({
          id: light?.name ?? row.name + '/' + c.name + '/' + key,
          label: title,
          context: context + ' · ' + channel,
          state: state(value),
          light,
          compact: !light
        })
      }
      if (points.length) blocks.push({ label: channel, shared: false, points })
    }
    groups.push({ key: row.key, label, row, blocks })
  }
  const other: Signal[] = []
  for (const light of lights) {
    if (used.has(light.name)) continue
    other.push({
      id: light.name,
      label: light.name,
      context: w.other,
      state: state(sensorValue(light.reading.filament_detected)),
      compact: false,
      light
    })
  }
  for (const [key, sensor] of Object.entries(switches)) {
    if (!/^filament_(?:switch|motion)_sensor /.test(key)) continue
    other.push({
      id: key,
      label: key.slice(key.indexOf(' ') + 1),
      context: w.other,
      state: state(sensorValue(record(sensor).filament_detected)),
      compact: true
    })
  }
  if (other.length) {
    const blocks: Block[] = []
    for (let i = 0; i < other.length; i += 2) {
      blocks.push({ label: '', shared: true, points: other.slice(i, i + 2) })
    }
    groups.push({ key: 'other', label: w.other, blocks })
  }
  return groups
}
