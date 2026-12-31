import { integer, numberValue, record, temperatureFields, type MaterialField } from './controls'
import type { SpoolNote } from './feeds'

export type NumericKey = MaterialField | 'bed' | 'chamber'

export interface SpoolInput {
  key: NumericKey
  min: number
  max: number
  initial: number
  text: string
  decimals: number
}

export function temperatureInputs(
  note: SpoolNote,
  profile: unknown,
  modern: boolean,
  limits: { min: number; max: number },
  bedLimit: number,
  chamberLimit: number | undefined
) {
  const result: SpoolInput[] = []
  function add(key: NumericKey, value: number | undefined, min: number, max: number) {
    const initial = value ?? (key === 'extrude' ? note.extrude : undefined) ?? min
    result.push({
      key,
      min,
      max,
      decimals: 0,
      initial: Math.min(max, Math.max(min, Math.round(initial))),
      text: value == null ? '—' : Math.round(value) + ' °C'
    })
  }
  if (modern) {
    for (const key of temperatureFields) {
      add(
        key,
        numberValue(record(profile)[key]),
        key === 'standby' ? 0 : key === 'extrude' ? limits.min : 1,
        key === 'drying_temperature' ? 500 : limits.max
      )
    }
  } else {
    add(
      'extrude',
      note.extrude,
      Math.max(100, limits.min),
      Math.min(limits.max, (note.extrude || 220) + 20)
    )
  }
  // The bed setpoint is a recorded value. Only the chamber can set a live target here.
  add('bed', note.bed, 0, Math.min(300, bedLimit, (note.bed || 60) + 20))
  if (chamberLimit !== undefined) add('chamber', note.chamber, 0, chamberLimit)
  return result
}

export function validInput(field: SpoolInput, value: number) {
  return field.max > 0 && integer(value, field.min, field.max)
}
