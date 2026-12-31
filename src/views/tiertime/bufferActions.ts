import { identifier, record } from './controls'
import { bufferRows, type BufferRow } from './feeds'
export type BufferAction = 'start' | 'stop' | 'cut'
export type FeedTarget = { buffer: string; feeder: string; name: string; tool: number }
export function targetRow(printer: Record<string, unknown>, target: FeedTarget) {
  return bufferRows(printer).find(
    row => row.key === target.buffer && row.name === target.name && row.tool === target.tool
  )
}
export function startChoice(row: BufferRow) {
  return row.mode === 'disabled' && !row.error && !row.channels.some(c => c.error)
}
export function bufferScript(
  row: BufferRow,
  action: BufferAction,
  supports: (cmd: string) => boolean,
  front: boolean
) {
  if (!row.powered || !identifier(row.name) || !['work', 'error', 'disabled'].includes(row.mode)) {
    return
  }
  const suffix = ' BUFFER=' + row.name
  if (action === 'start') {
    if (
      !startChoice(row) ||
      row.busy ||
      row.jam ||
      row.filamentMode === 'transparent_manual' ||
      !supports('FILA_BUFFER_START')
    ) {
      return
    }
    return 'FILA_BUFFER_START' + suffix
  }
  if (!supports('FILA_BUFFER_STOP')) return
  const stop = 'FILA_BUFFER_STOP' + suffix + '\nG4 P200\n'
  if (action === 'cut') {
    if (
      row.busy ||
      !front ||
      !supports('FILAMENT_CUT') ||
      !row.outlet ||
      row.manual ||
      row.locked
    ) {
      return
    }
    return stop + 'FILAMENT_CUT' + suffix
  }
  if (startChoice(row) || !supports('FILA_BUFFER_SYNC_SENSORS')) return
  return stop + 'FILA_BUFFER_SYNC_SENSORS' + suffix + ' CLEAR_ERROR=1'
}
export function stoppedBuffer(row: BufferRow) {
  return (
    row.mode === 'disabled' && !row.busy && !row.error && !row.active && row.channels.length > 0
  )
}
export function remainingFaults(before: BufferRow, actual: BufferRow) {
  if (
    !stoppedBuffer(actual) ||
    actual.name !== before.name ||
    actual.tool !== before.tool ||
    actual.key !== before.key ||
    !actual.powered
  ) {
    return
  }
  const faults = actual.channels.filter(c => c.error)
  if (
    !faults.every(
      c => identifier(c.name) && before.channels.some(old => old.name === c.name && old.error)
    )
  ) {
    return
  }
  return faults
    .map(c => 'FILA_BUFFER_RESET_FEEDER BUFFER=' + actual.name + ' FEEDER=' + c.name)
    .join('\n')
}

export function feedIdle(status: unknown) {
  const sample = record(status)
  const paused = record(sample.print_stats).state === 'paused'
  return (
    ['standby', 'complete', 'cancelled', 'paused'].includes(
      String(record(sample.print_stats).state)
    ) &&
    (paused || record(sample.virtual_sdcard).is_active === false) &&
    ['Idle', 'Ready'].includes(String(record(sample.idle_timeout).state))
  )
}
