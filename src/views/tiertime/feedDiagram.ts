import { record } from './controls'
import { sensorFor, sensorValue, type BufferRow } from './feeds'

const prefix = 'filament_light_sensor '

export function diagramLights(data: Record<string, unknown>, rows: BufferRow[]) {
  const lights = Object.keys(data)
    .filter(key => key.startsWith(prefix))
    .map(key => ({
      name: key.slice(prefix.length),
      reading: record(data[key])
    }))
  return rows.map(row => {
    const locked = row.lockedFeeder
    return {
      outlet: sensorFor(lights, row.name, 'runout'),
      buffer: locked ? sensorFor(lights, row.name, 'buffer', locked) : undefined,
      inlet: locked ? sensorFor(lights, row.name, 'inlet', locked) : undefined
    }
  })
}
export type DiagramLight = ReturnType<typeof diagramLights>[number]['outlet']

export function binaryLamp(point: DiagramLight, scope?: readonly string[]) {
  if (!point || (scope && !scope.includes(point.name)) || point.reading.enabled === false) return
  return sensorValue(point.reading.filament_detected)
}
export function diagramPage(row: BufferRow, page?: number) {
  if (row.manual) return 0
  const n =
    page ??
    Math.floor(
      Math.max(
        0,
        row.channels.findIndex(c => c.active)
      ) / 2
    )
  return Math.min(n, Math.max(0, Math.ceil(row.channels.length / 2) - 1))
}
export function turnRoutes(rows: BufferRow[], pages: Record<string, number>) {
  const next = { ...pages }
  for (const row of rows) {
    if (!row.manual && row.channels.length > 2) {
      next[row.key] = (diagramPage(row, pages[row.key]) + 1) % Math.ceil(row.channels.length / 2)
    }
  }
  return next
}
