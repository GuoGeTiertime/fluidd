import { record } from './controls'
import { sensorFor, type BufferRow } from './feeds'
import { lightKeys, lightMaximum, lightPrefix } from './optical'

type Thresholds = [number, number, number]
type Point = { name: string; values: Thresholds }
export type LightTrial = { buffer: string; tool: number; feeder: string; points: Point[] }
const trialValues: Thresholds = [Math.floor(lightMaximum / 2), lightMaximum, lightMaximum]
export const safeTrialName = (name: unknown): name is string =>
  typeof name === 'string' && /^[\w-]+$/.test(name)
const valid = (v: unknown): v is Thresholds =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every(n => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= lightMaximum) &&
  v[0] < v[1]
const equal = (a: unknown[], b: Thresholds) => a.length === 3 && a.every((n, i) => n === b[i])
function values(sensor: unknown) {
  return lightKeys.map(key => record(sensor)[key])
}
export function forcedLight(sensor: unknown) {
  return equal(values(sensor), trialValues)
}
export function trialSensors(row: BufferRow, feeder: string, objects: Record<string, unknown>) {
  if (
    row.nativeModes ||
    row.manual ||
    !safeTrialName(row.name) ||
    !safeTrialName(feeder) ||
    !row.channels.some(c => c.name === feeder)
  ) {
    return
  }
  const lights = Object.keys(objects)
    .filter(k => k.startsWith(lightPrefix))
    .map(k => ({ name: k.slice(lightPrefix.length), reading: objects[k] }))
  const names = (['inlet', 'buffer', 'runout'] as const).map(
    role => sensorFor(lights, row.name, role, feeder)?.name
  )
  if (names.every(safeTrialName) && new Set(names).size === 3) return names
}
export function snapshotTrial(
  row: BufferRow,
  feeder: string,
  objects: Record<string, unknown>
): LightTrial | undefined {
  const names = trialSensors(row, feeder, objects)
  if (!names) return
  const points: Point[] = []
  for (const name of names) {
    const v = values(objects[lightPrefix + name])
    if (!valid(v) || equal(v, trialValues)) return
    points.push({ name, values: v })
  }
  return { buffer: row.name, tool: row.tool, feeder, points }
}
export function parseTrial(raw: unknown, buffer: string): LightTrial | null {
  if (raw == null) return null
  const t = record(raw)
  if (
    !safeTrialName(buffer) ||
    t.buffer !== buffer ||
    !safeTrialName(t.feeder) ||
    typeof t.tool !== 'number' ||
    !Number.isSafeInteger(t.tool) ||
    !Array.isArray(t.points) ||
    t.points.length !== 3
  ) {
    throw Error()
  }
  const points = t.points.map((p: unknown) => {
    const item = record(p)
    if (!safeTrialName(item.name) || !valid(item.values) || equal(item.values, trialValues)) {
      throw Error()
    }
    return { name: item.name, values: item.values }
  })
  if (new Set(points.map(p => p.name)).size !== 3) throw Error()
  return { buffer, tool: t.tool, feeder: t.feeder, points }
}
export function trialReady(
  trial: LightTrial,
  row: BufferRow,
  objects: Record<string, unknown>,
  restore = false
) {
  const names = trialSensors(row, trial.feeder, objects)
  return (
    row.tool === trial.tool &&
    row.name === trial.buffer &&
    !!names &&
    (restore ||
      (row.outlet === true &&
        row.channels.some(c => c.name === trial.feeder && c.state === 'buffered'))) &&
    trial.points.every((p, i) => {
      const sensor = objects[lightPrefix + p.name]
      return (
        p.name === names[i] &&
        (restore
          ? equal(values(sensor), p.values)
          : forcedLight(sensor) && record(sensor).filament_detected === true)
      )
    })
  )
}

export function trialScript(
  trial: LightTrial,
  row: BufferRow,
  objects: Record<string, unknown>,
  restore = false
) {
  if (
    !row.powered ||
    row.mode !== 'disabled' ||
    row.active ||
    row.busy ||
    row.name !== trial.buffer ||
    row.tool !== trial.tool ||
    !row.channels.every(c => c.stopped) ||
    (!restore &&
      (row.indicators.jam !== false ||
        row.channels.some(c => c.name !== trial.feeder && c.state !== 'empty')))
  ) {
    return
  }
  const names = trialSensors(row, trial.feeder, objects)
  if (!names || trial.points.length !== 3) return
  const commands: string[] = []
  for (const [i, p] of trial.points.entries()) {
    const sensor = objects[lightPrefix + p.name]
    // Never clobber a third party's newer thresholds, even during recovery.
    if (
      !safeTrialName(p.name) ||
      names[i] !== p.name ||
      !valid(p.values) ||
      (!forcedLight(sensor) && !equal(values(sensor), p.values))
    ) {
      return
    }
    const [present, runout, jump] = restore ? p.values : trialValues
    commands.push(
      'SET_FILAMENT_LIGHT_SENSOR SENSOR=' +
        p.name +
        ' LUX_PRESENT=' +
        present +
        ' LUX_RUNOUT=' +
        runout +
        ' JUMP_THRESHOLD=' +
        jump +
        ' RECHECK=1'
    )
  }
  return commands.join('\n')
}

export function sameTrial(a: LightTrial | null, b: LightTrial | null) {
  return JSON.stringify(a) === JSON.stringify(b)
}
