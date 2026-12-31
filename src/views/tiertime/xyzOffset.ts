import { numberValue } from './controls'
import { saveScript, type Job, type Values } from './xyzCalibration'
import { xyzHomed } from './xyzJog'

export type WriteMode = 'writeXY' | 'writeZ'
export type OffsetDraft = {
  mode: WriteMode
  prior: Array<number | undefined>
  x: number
  y: number
  z: number
}

function previous(v: Record<string, unknown>) {
  return ['x', 'y', 'z'].map(k => numberValue(v['t1_offset_' + k]))
}

export function offsetDraft(
  mode: WriteMode,
  v: Record<string, unknown>,
  solution?: unknown
): OffsetDraft {
  const prior = previous(v)
  const solved = numberValue(solution)
  const z = solved !== undefined && solved >= -20 && solved <= 40 ? solved : (prior[2] ?? 3.8)
  return { mode, prior, x: prior[0] ?? 0, y: prior[1] ?? 0, z }
}

// Keep the selected axes together. An edit on another screen invalidates
// the input, even when it happened before the confirmation opened.
export function offsetJob(
  draft: OffsetDraft,
  v: Record<string, unknown>,
  head: unknown,
  supports: (name: string) => boolean
): Job | undefined {
  if (
    !supports('SET_DUAL_TOOL_OFFSET') ||
    !supports('SAVE_VARIABLE') ||
    previous(v).some((n, i) => n !== draft.prior[i])
  ) {
    return
  }
  const round = (n: number) => Math.round(n * 100) / 100
  let writes: Values
  if (draft.mode === 'writeZ') {
    if (!(draft.z >= -20 && draft.z <= 40)) return
    writes = { t1_offset_z: round(draft.z) }
  } else {
    if (!(Math.abs(draft.x) <= 50 && Math.abs(draft.y) <= 50)) return
    writes = { t1_offset_x: round(draft.x), t1_offset_y: round(draft.y) }
  }
  const args = Object.entries(writes)
    .map(([name, n]) => name.slice(-1).toUpperCase() + '=' + n.toFixed(2))
    .join(' ')
  const commands = ['SET_DUAL_TOOL_OFFSET TOOL=1 ' + args, saveScript(writes)]
  const initialize = xyzHomed(head) && supports('DUAL_TOOL_INIT')
  if (initialize) commands.push('DUAL_TOOL_INIT')
  if (supports('TOOL_STATUS')) commands.push('TOOL_STATUS')
  return {
    script: commands.join('\n'),
    writes,
    detail: 'T1 ' + args + ' mm' + (initialize ? '\nDUAL_TOOL_INIT → T0' : '')
  }
}
