import { record } from './controls'
import type locales from './feedLocales.json'
import { channelLabel, type BufferRow } from './feeds'
import type { Lamp } from './feedSensors'
import { lightKeys, lightPrefix, lightRange, lightRevision, lightVariable } from './optical'
type Words = typeof locales.en

export type CalibrationPoint = { name: string; label: string; revision: string }
export type LightSample = CalibrationPoint & {
  min?: number
  max?: number
  grade: 'normal' | 'warn' | 'low' | 'empty'
}
export type LightTarget = { key: string; name: string; tool: number; points: CalibrationPoint[] }

export function calibrationPoints(row: BufferRow, lights: Lamp[], w: Words): CalibrationPoint[] {
  const sortKey = (name: string) => name.replace('_inlet', '_0').replace('_buffer', '_1')
  return lights
    .filter(item => item.reading.filabuffer === row.name)
    .map(({ name, reading }) => {
      const role = reading.filabuffer_role
      const outlet = role === 'runout'
      const index = row.channels.findIndex(c => c.name === reading.filabuffer_feeder)
      const caption = role === 'inlet' ? w.inletLabel : w.bufferLabel
      const label = outlet
        ? w.outlet
        : index < 0
          ? name
          : w.channel + channelLabel(row.tool, index) + ' · ' + caption
      return {
        name,
        label,
        revision: lightRevision(reading),
        sortKey: (outlet ? '1' : '0') + sortKey(name)
      }
    })
    .sort((a, b) => (a.sortKey === b.sortKey ? 0 : a.sortKey < b.sortKey ? -1 : 1))
}

export function sensorTarget(row: BufferRow, lights: Lamp[], w: Words): LightTarget | undefined {
  const points = calibrationPoints(row, lights, w)
  if (!/^[\w-]+$/.test(row.name) || !points.length || points.some(p => !/^[\w-]+$/.test(p.name))) {
    return
  }
  // Avoid two sensors writing to the same normalized variable name.
  const keys = lights.map(l => lightVariable(l.name))
  if (
    points.some(
      p => keys.indexOf(lightVariable(p.name)) !== keys.lastIndexOf(lightVariable(p.name))
    )
  ) {
    return
  }
  return { key: row.key, name: row.name, tool: row.tool, points }
}

export function automaticLight(row: BufferRow) {
  return (
    !row.manual && !row.locked && !!row.channels.length && ['disabled', 'work'].includes(row.mode)
  )
}
export function readyToSample(row: BufferRow) {
  return (
    automaticLight(row) &&
    row.mode === 'disabled' &&
    !row.active &&
    row.channels.every(c => c.stopped)
  )
}

export function readSample(point: CalibrationPoint, sensor: Record<string, unknown>): LightSample {
  const range = lightRange(sensor.lux_min, sensor.lux_max)
  if (!range || range.min < 0) return { ...point, grade: 'empty' }
  const span = range.max - range.min
  return { ...point, ...range, grade: span < 5 ? 'low' : span < 10 ? 'warn' : 'normal' }
}

export function calibrationScript(target: LightTarget, samples: LightSample[], level: number) {
  if (
    !/^[\w-]+$/.test(target.name) ||
    !samples.length ||
    !Number.isInteger(level) ||
    level < 1 ||
    level > 10
  ) {
    return
  }
  const values: string[] = []
  const seen = new Set<string>()
  for (const { name, min, max, revision } of samples) {
    if (
      !/^[\w-]+$/.test(name) ||
      !target.points.some(p => p.name === name && p.revision === revision) ||
      seen.has(lightVariable(name)) ||
      !lightRange(min, max) ||
      min === undefined ||
      min < 0 ||
      max === undefined ||
      max > 999999.9
    ) {
      return
    }
    seen.add(lightVariable(name))
    values.push(name + ':' + min + ':' + max)
  }
  return (
    'APPLY_AFS_LIGHT_CALIBRATION BUFFER=' +
    target.name +
    ' SAMPLES=' +
    values.join(',') +
    ' SENSITIVITY=' +
    level
  )
}

export function verifyCalibration(
  status: Record<string, unknown>,
  buffer: string,
  samples: LightSample[],
  level: number
) {
  const vars = record(record(status.save_variables).variables)
  const missing = samples
    .filter(({ name, min, max }) => {
      const prefix = lightVariable(name)
      const sensor = record(status[lightPrefix + name])
      return (
        !lightRange(min, max) ||
        vars[prefix + '_cal_min'] !== min ||
        vars[prefix + '_cal_max'] !== max ||
        lightKeys.some(key => {
          const suffix =
            key === 'lux_present' ? '_present' : key === 'lux_runout' ? '_runout' : '_jump'
          const stored = vars[prefix + suffix]
          const live = sensor[key]
          if (
            typeof stored !== 'number' ||
            typeof live !== 'number' ||
            !Number.isFinite(stored) ||
            !Number.isFinite(live)
          ) {
            return true
          }
          return Math.abs(stored - live) > (key === 'jump_threshold' ? 0.005001 : 0.050001)
        })
      )
    })
    .map(s => s.name)
  return { missing, level: vars[lightVariable('buf_' + buffer) + '_sensitivity'] === level }
}
