import { integer, numberValue, record, temperatureFields, type MaterialField } from './controls'
import type { SpoolNote } from './feeds'

type Parameter = 'weight' | 'pressureAdvance' | 'capacity'
export type NumericKey = MaterialField | 'bed' | 'chamber' | Parameter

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

export function isParameter(key: NumericKey): key is Parameter {
  return key === 'weight' || key === 'pressureAdvance' || key === 'capacity'
}

export function parameterInputs(note: SpoolNote, remaining?: number): SpoolInput[] {
  const item = (
    key: Parameter,
    value: number | undefined,
    min: number,
    max: number,
    decimals = 0
  ): SpoolInput => ({
    key,
    min,
    max,
    decimals,
    initial: Math.min(max, Math.max(min, Number((value ?? min).toFixed(decimals)))),
    text: value == null ? '—' : value.toFixed(decimals) + (decimals ? '' : ' g')
  })
  return [
    item('weight', remaining, 0, 10000),
    item('pressureAdvance', note.pressureAdvance, 0, 1, 3),
    item('capacity', note.capacity, 100, 5000)
  ]
}

export function validInput(field: SpoolInput, value: number) {
  if (!field.decimals) return field.max > 0 && integer(value, field.min, field.max)
  return value >= field.min && value <= field.max && Number(value.toFixed(field.decimals)) === value
}
