import type { FeedTarget } from './bufferActions'
import { integer, numberValue, record, toolKey, hardwareLimit } from './controls'
import { bufferRows, sensorValue, type BufferRow, type SpoolNote } from './feeds'
import { materialPreset } from './materialProfiles'

export function routeSlot(
  groups: BufferRow[],
  row: BufferRow,
  feeder: string,
  bindings: Record<string, unknown>
) {
  if (row.manual) return
  const index = row.channels.findIndex(c => c.name === feeder)
  if (index < 0) return
  const group = groups.findIndex(
    other => other.key === row.key && other.name === row.name && other.tool === row.tool
  )
  if (group < 0) return
  const offset = groups.slice(0, group).reduce((n, r) => n + r.channels.length, 0)
  const slot = offset + index
  // Never apply the default order to a slot assigned to another live path.
  if (
    !Object.entries(bindings).some(
      ([key, id]) => numberValue(id) === slot && (key !== String(row.tool) || row.active !== feeder)
    )
  ) {
    return slot
  }
}
export function slotBusy(slot: number, bindings: Record<string, unknown>, groups: BufferRow[]) {
  return (
    Object.values(bindings).some(id => numberValue(id) === slot) ||
    groups.some(row => !!row.active && routeSlot(groups, row, row.active, bindings) === slot)
  )
}
export function spoolLimits(
  config: Record<string, unknown>,
  tools: number[],
  bindings: Record<string, unknown>,
  slot: number,
  tool: number
) {
  const sources = tools.filter(n => n === tool || numberValue(bindings[n]) === slot)
  return {
    min: Math.max(
      1,
      ...sources.map(n =>
        Math.ceil(numberValue(record(config[toolKey(n)]).min_extrude_temp) ?? 170)
      )
    ),
    max: sources.length
      ? Math.min(...sources.map(n => hardwareLimit(toolKey(n), config[toolKey(n)])))
      : 0
  }
}
export function presetNote(name: string, note: SpoolNote = {}): SpoolNote {
  const p = materialPreset(name)
  return {
    ...note,
    kind: p.name,
    name: p.name,
    color: note.color || '#0971ce',
    capacity: note.capacity ?? 1000,
    weight: note.weight ?? 1000,
    extrude: p.extrude,
    bed: p.bed,
    chamber: p.chamber,
    pressureAdvance: p.pressureAdvance
  }
}
export function spoolName(input: string, fallback: string) {
  return (
    input
      .replace(/[^\u4e00-\u9fa5\w\-+\s]/g, '')
      .trim()
      .slice(0, 42) || fallback
  )
}
export function automaticBinding(
  groups: BufferRow[],
  target: FeedTarget,
  slot: number,
  bindings: Record<string, unknown>,
  profile: unknown,
  limits: { min: number; max: number }
) {
  const row = groups.find(
    r => r.key === target.buffer && r.name === target.name && r.tool === target.tool
  )
  const channel = row?.channels.find(c => c.name === target.feeder)
  if (
    !row ||
    !row.powered ||
    !channel ||
    !channel.active ||
    channel.error ||
    row.error ||
    row.busy ||
    !integer(row.tool) ||
    !integer(slot) ||
    row.feedMode !== 'auto' ||
    row.mode !== 'work' ||
    row.indicators.jam !== false ||
    row.outlet !== true ||
    sensorValue(channel.buffer) !== true ||
    routeSlot(groups, row, target.feeder, bindings) !== slot ||
    !integer(numberValue(record(profile).extrude), limits.min, limits.max) ||
    Object.entries(bindings).some(([k, id]) => k !== String(row.tool) && numberValue(id) === slot)
  ) {
    return
  }
  return 'BIND_TOOL_MATERIAL TOOL=' + row.tool + ' FILAMENT=' + slot
}
export function spoolTarget(printer: Record<string, unknown>, target?: FeedTarget) {
  const row =
    target &&
    bufferRows(printer).find(
      r => r.key === target.buffer && r.name === target.name && r.tool === target.tool
    )
  if (target && !row) return ''
  return row
    ? JSON.stringify([
        row.name,
        row.active,
        row.filamentMode,
        row.lockedFeeder,
        row.channels.map(c => c.name)
      ])
    : 'external'
}
