import { identifier } from './controls'
import { type BufferRow, sensorValue } from './feeds'

export type FeedingMode = 'auto' | 'manual' | 'transparent_buffer' | 'transparent_manual'
export type ModeOption = { mode: FeedingMode; feeder?: string }
export type ModeProgress = ModeOption & { source: string }

export function feedIdentity(row: BufferRow) {
  return JSON.stringify([
    row.key,
    row.name,
    row.tool,
    row.nativeModes,
    row.feedMode,
    row.filamentMode,
    row.lockedFeeder,
    row.channels.map(c => c.name)
  ])
}
export function modeOptions(row: BufferRow): ModeOption[] {
  const options: ModeOption[] = [{ mode: 'auto' }, { mode: 'manual' }]
  if (row.nativeModes) {
    options.push({ mode: 'transparent_manual' })
    for (const channel of row.channels) {
      if (identifier(channel.name)) {
        options.push({ mode: 'transparent_buffer', feeder: channel.name })
      }
    }
  }
  return options.filter(
    o => o.mode !== row.filamentMode || (!!o.feeder && o.feeder !== row.lockedFeeder)
  )
}
export function modePathClear(row: BufferRow, empty: boolean) {
  return (
    row.powered &&
    row.mode === 'disabled' &&
    !row.active &&
    row.indicators.jam === false &&
    row.channels.length > 0 &&
    row.channels.every(
      c => c.stationary && !c.moving && (!empty || sensorValue(c.buffer) === false)
    )
  )
}
export function emptyAutomatic(row: BufferRow, mode: FeedingMode) {
  return row.filamentMode === 'auto' && (mode === 'manual' || mode === 'transparent_manual')
}
export function switchScript(row: BufferRow, choice: ModeProgress) {
  if (
    !identifier(row.name) ||
    choice.source !== feedIdentity(row) ||
    !modePathClear(row, emptyAutomatic(row, choice.mode)) ||
    !modeOptions(row).some(o => o.mode === choice.mode && o.feeder === choice.feeder)
  ) {
    return
  }
  if (row.nativeModes) {
    return (
      'FILA_BUFFER_SET_MODE BUFFER=' +
      row.name +
      ' MODE=' +
      choice.mode +
      ' PERSIST=1' +
      (choice.feeder ? ' FEEDER=' + choice.feeder : '')
    )
  }
  return 'SET_FILABUFFER_MODE BUFFER=' + row.name + ' MODE=' + choice.mode.toUpperCase()
}
export function confirmedMode(actual: BufferRow, choice: ModeProgress) {
  const route = choice.mode === 'auto' || choice.mode === 'transparent_buffer' ? 'auto' : 'manual'
  return (
    actual.mode === 'disabled' &&
    !actual.active &&
    actual.feedMode === route &&
    actual.filamentMode === choice.mode &&
    actual.lockedFeeder === (choice.feeder ?? '')
  )
}
