import { record } from './controls'
import { readNote } from './feeds'
import { materialPresets } from './materialProfiles'

export function usageStep(checkpoint: number, used: number, finished: boolean) {
  const length = used - checkpoint
  if (!Number.isFinite(length) || checkpoint < 0 || length < 0 || length > 1000) {
    return { checkpoint: used, length: 0 }
  }
  if (length > 500 || (finished && length > 20)) return { checkpoint: used, length }
  return { checkpoint, length: 0 }
}

// Use the same length in mm and material density in g/cm³ as ScreenQML.
// Never estimate unknown materials or write back to an external spool manager.
export function recordedUse(raw: string, length: number, diameter: number) {
  if (!(length > 0 && length <= 1000 && diameter >= 1 && diameter <= 4)) return
  const note = readNote(raw)
  const preset = materialPresets.find(p => p.name === note.kind)
  if (!preset || note.weight == null) return
  const weight = note.weight - (length * preset.density * Math.PI * diameter ** 2) / 4000
  if (weight < -99999) return
  return JSON.stringify({ ...record(JSON.parse(raw)), weight })
}
