import { record } from './controls'

export type StartPhase =
  | 'sentStart'
  | 'acceptedStart'
  | 'checkingStart'
  | 'unknownStart'
  | 'notStarted'
  | 'failedStart'

export function observedStart(filename: string, baseline: string, value: unknown) {
  const stats = record(value)
  if (stats.filename !== filename) return
  if (stats.state === 'printing' || stats.state === 'paused') return 'active'
  if (stats.state === 'error' && startError(value) !== baseline) return 'failedStart'
}

export function startError(value: unknown) {
  const stats = record(value)
  return stats.state === 'error' ? JSON.stringify([stats.filename, stats.message]) : ''
}

// Only positive evidence of an idle printer can release an uncertain start.
// In particular, an active START_PRINT macro can precede print_stats.
export function idleAfterStart(value: unknown) {
  const status = record(value)
  const stats = record(status.print_stats)
  const idle = String(record(status.idle_timeout).state).toLowerCase()
  const macro = record(status['gcode_macro START_PRINT'])
  return (
    ['standby', 'complete', 'cancelled', 'error'].includes(String(stats.state)) &&
    (idle === 'ready' || idle === 'idle') &&
    Number(macro.in_start) !== 1 &&
    !record(status.virtual_sdcard).is_active
  )
}
