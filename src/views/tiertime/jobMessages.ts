import { record } from './controls'

const channels = [
  'printstep_msg',
  'prompt_msg',
  'pause_flag',
  'cancel_flag',
  'operate_flag',
  'message'
]

// ScreenQML records transitions per field, in this order. Standard Klipper
// printers can still supply a display message without the Tiertime fields.
export function jobSample(stats: unknown, display?: string | null) {
  const status = record(stats)
  const fields = channels.map(key => (typeof status[key] === 'string' ? status[key] : ''))
  if (!fields.some(Boolean) && display) fields[fields.length - 1] = display
  return { file: status.filename, fields }
}

type Sample = ReturnType<typeof jobSample>

export function changedPrompt(next: Sample | null, previous?: Sample | null) {
  return channels.some(
    (key, i) =>
      key !== 'message' && key !== 'printstep_msg' && next?.fields[i] !== previous?.fields[i]
  )
}

export function appendMessages(history: string[], next: Sample | null, previous?: Sample | null) {
  if (!next) return history.length ? [] : history
  const same = previous?.file === next.file
  const additions = next.fields.filter(
    (value, i) => value && (!same || previous?.fields[i] !== value)
  )
  if (!same) return additions
  return additions.length ? [...history, ...additions].slice(-10) : history
}
