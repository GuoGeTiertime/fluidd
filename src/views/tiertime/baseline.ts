import { numericMatrix } from './calibration'
import type calibrationLocales from './calibrationLocales.json'
import { record } from './controls'

type Labels = typeof calibrationLocales.en

const list = (items: string[]) => items.map(item => '• ' + item).join('\n')

export function baselineWarning(t: Labels, temperature: number, bed: string) {
  const checks = [t.cleanBed, t.cleanArea, t.cleanTip]
  if (temperature >= 45) checks.push(t.cover)
  return [
    t.confirmBase,
    t.baseTemp.replace('%1', String(temperature)),
    t.steps + '\n' + list([t.heatBed, t.perform, t.save, bed + ' → 0 °C (M140 S0)', t.duration]),
    t.ensure + '\n' + list(checks)
  ].join('\n\n')
}

export function baselineResult(t: Labels, temperature: number, result: BaselineResult) {
  if (result === 'stale' || result === 'unavailable') {
    return {
      title: t.notSaved,
      message: t.saveError.replace('%1', result === 'stale' ? t.stale : t.report),
      cancel: t.cancel
    }
  }
  const temp = t.temperature.replace('%1', String(temperature))
  return result === 'saved'
    ? { title: t.done, message: t.success + '\n' + temp }
    : {
        title: t.failed,
        message: [
          t.failure,
          temp,
          t.checks,
          list([t.connected, t.installed, t.heating, t.movement])
        ].join('\n')
      }
}

type BaselineResult = 'unavailable' | 'stale' | 'failed' | 'saved'

function timestamp(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d/.test(value)
    ? Date.parse(value.replace(/(\.\d{3})\d+/, '$1'))
    : NaN
}

export function checkBaseline(
  mesh: unknown,
  file: unknown,
  temperature: number,
  started: number,
  previous: unknown,
  headers: { date?: unknown; modified?: unknown } = {},
  now = Date.now()
): BaselineResult {
  const live = record(mesh)
  const loaded = record(live.base_mesh)
  const matrix = numericMatrix(loaded.probed_matrix)
  const data = record(file)
  if (!mesh || !Array.isArray(data.base_meshes)) return 'unavailable'
  if (
    live.base_mesh_temp !== temperature ||
    (loaded.bed_temp != null && loaded.bed_temp !== temperature) ||
    !matrix.length
  ) {
    return 'failed'
  }
  const matching = data.base_meshes.map(record).filter(item => item.bed_temp === temperature)
  if (!matching.length || matching.some(item => !Number.isFinite(timestamp(item.timestamp)))) {
    return 'failed'
  }
  const saved = matching.reduce((a, b) =>
    timestamp(a.timestamp) >= timestamp(b.timestamp) ? a : b
  )
  const values = numericMatrix(record(saved.mesh_data).probed_matrix)
  if (
    (loaded.timestamp != null && loaded.timestamp !== saved.timestamp) ||
    (loaded.session_id != null && saved.session_id !== loaded.session_id) ||
    matrix.length !== values.length ||
    matrix[0].length !== values[0].length ||
    matrix.some((row, y) => row.some((n, x) => n !== values[y][x]))
  ) {
    return 'failed'
  }
  const time = timestamp(saved.timestamp)
  if (time <= timestamp(previous)) return 'stale'

  // Klipper writes printer-local ISO times without an offset. Compute ages
  // in pairs on the same clock, even for a browser in a different time zone.
  const updated = timestamp(record(data.metadata).last_updated)
  const server = Date.parse(String(headers.date ?? ''))
  const modified = Date.parse(String(headers.modified ?? ''))
  let age = now - time
  if (Number.isFinite(server) && Number.isFinite(modified) && Number.isFinite(updated)) {
    if (server < modified || updated < time) return 'stale'
    age = server - modified + (updated - time)
  }
  return age < 0 || age > 180000 || age > now - started + 1000 ? 'stale' : 'saved'
}
