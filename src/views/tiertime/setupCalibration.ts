import { record } from './controls'

export interface CalibrationStep {
  name: 'axis' | 'tool' | 'bed' | 'resonance' | 'mesh'
  command: string
  tool?: number
}

export function setupCalibrationSteps(dualBuffer: boolean, singleTool: boolean) {
  const list: CalibrationStep[] = [{ name: 'axis', command: 'HOME_IF_NO_HOMED' }]
  if (dualBuffer) {
    list.push({ name: 'tool', tool: 0, command: 'UI_EXT_PID N=0' })
    if (!singleTool) list.push({ name: 'tool', tool: 1, command: 'UI_EXT_PID N=1' })
  } else list.push({ name: 'tool', command: 'UI_EXT_PID' })
  list.push(
    { name: 'bed', command: 'UI_BED_PID' },
    { name: 'resonance', command: 'UI_SHAPER_CALIBRATE' },
    { name: 'mesh', command: 'UI_BEDMESH' }
  )
  return list
}

// A command acknowledgement alone is not proof that the printer is idle.
export function calibrationState(status: unknown) {
  const snapshot = record(status)
  const idle = record(snapshot.idle_timeout).state
  const job = record(snapshot.print_stats).state
  if (
    job === 'printing' ||
    job === 'paused' ||
    record(snapshot.virtual_sdcard).is_active === true
  ) {
    return 'printing'
  }
  if (job !== 'standby' && job !== 'cancelled' && job !== 'complete') return 'unknown'
  if (idle === 'Printing') return 'busy'
  return idle === 'Idle' || idle === 'Ready' ? 'idle' : 'unknown'
}

export function calibrationLines(prior: string[], message: string) {
  // Limit both the number of visible lines and the size of any one reply.
  return prior
    .concat(message.slice(-3072).split(/\r?\n/).filter(Boolean))
    .slice(-6)
    .map(line => line.slice(-512))
}
