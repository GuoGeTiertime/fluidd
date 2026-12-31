import {
  identifier,
  integer,
  numberValue,
  record,
  temperatureFields,
  type MaterialField,
  type profileState
} from './controls'
import { type BufferRow, type SpoolNote } from './feeds'

// ScreenQML MaintFila.filamentModel, in its original picker order.
export const materialPresets = [
  {
    name: 'PLA',
    extrude: 220,
    standby: 100,
    melt: 120,
    drying_temperature: 55,
    bed: 60,
    chamber: 0,
    pressureAdvance: 0.02,
    density: 1.24
  },
  {
    name: 'PVA',
    extrude: 220,
    standby: 120,
    melt: 100,
    drying_temperature: 50,
    bed: 60,
    chamber: 0,
    pressureAdvance: 0.02,
    density: 1.23
  },
  {
    name: 'HIPS',
    extrude: 235,
    standby: 125,
    melt: 120,
    drying_temperature: 60,
    bed: 80,
    chamber: 0,
    pressureAdvance: 0.04,
    density: 1.04
  },
  {
    name: 'PETG',
    extrude: 240,
    standby: 140,
    melt: 120,
    drying_temperature: 55,
    bed: 70,
    chamber: 45,
    pressureAdvance: 0.02,
    density: 1.27
  },
  {
    name: 'TPU',
    extrude: 250,
    standby: 125,
    melt: 120,
    drying_temperature: 60,
    bed: 35,
    chamber: 40,
    pressureAdvance: 0.05,
    density: 1.2
  },
  {
    name: 'ASA',
    extrude: 250,
    standby: 145,
    melt: 130,
    drying_temperature: 70,
    bed: 95,
    chamber: 50,
    pressureAdvance: 0.04,
    density: 1.13
  },
  {
    name: 'PA',
    extrude: 260,
    standby: 150,
    melt: 130,
    drying_temperature: 80,
    bed: 90,
    chamber: 70,
    pressureAdvance: 0.02,
    density: 1.15
  },
  {
    name: 'ABS',
    extrude: 270,
    standby: 145,
    melt: 130,
    drying_temperature: 70,
    bed: 90,
    chamber: 70,
    pressureAdvance: 0.04,
    density: 1.04
  },
  {
    name: 'PC',
    extrude: 290,
    standby: 180,
    melt: 150,
    drying_temperature: 80,
    bed: 100,
    chamber: 90,
    pressureAdvance: 0.03,
    density: 1.2
  },
  {
    name: 'PPS',
    extrude: 330,
    standby: 230,
    melt: 180,
    drying_temperature: 100,
    bed: 130,
    chamber: 80,
    pressureAdvance: 0.02,
    density: 1.28
  },
  {
    name: 'PEEK',
    extrude: 400,
    standby: 260,
    melt: 290,
    drying_temperature: 100,
    bed: 140,
    chamber: 120,
    pressureAdvance: 0.02,
    density: 1.3
  }
]
export const materialColors = [
  '#FF0000',
  '#FF4500',
  '#FFA500',
  '#FFD700',
  '#FFFF00',
  '#32CD32',
  '#00FF00',
  '#008000',
  '#00FFFF',
  '#00BFFF',
  '#0000FF',
  '#000080',
  '#8A2BE2',
  '#9400D3',
  '#FF00FF',
  '#800000',
  '#A52A2A',
  '#D2691E',
  '#808080',
  '#696969',
  '#000000',
  '#FFFFFF',
  '#F5F5DC',
  '#FFC0CB',
  '#FFF8DC'
]
export const presetOptions = materialPresets.map(({ name }) => ({ value: name, label: name }))
export function materialPreset(name?: string) {
  return materialPresets.find(p => p.name === name) ?? materialPresets[0]
}

export type SpoolDraft = Record<MaterialField, number> & {
  type: string
  name: string
  color: string
}
type State = ReturnType<typeof profileState>
export function spoolDraft(note: SpoolNote = {}, values?: unknown): SpoolDraft {
  const preset = materialPreset(note.kind)
  const profile = record(values)
  return {
    type: preset.name,
    name: note.name || preset.name,
    color: note.color || '#0971ce',
    extrude: numberValue(profile.extrude) ?? note.extrude ?? preset.extrude,
    standby: numberValue(profile.standby) ?? preset.standby,
    melt: numberValue(profile.melt) ?? preset.melt,
    drying_temperature: numberValue(profile.drying_temperature) ?? preset.drying_temperature
  }
}
export function sameTemperatures(values: unknown, draft: SpoolDraft) {
  return temperatureFields.every(field => numberValue(record(values)[field]) === draft[field])
}

export function materialLimits(field: MaterialField, minimum: number, maximum: number) {
  return {
    min: field === 'standby' ? 0 : field === 'extrude' ? minimum : 1,
    max: field === 'drying_temperature' ? 500 : maximum
  }
}
export function saveProfile(slot: number, draft: SpoolDraft, minimum: number, maximum: number) {
  if (!integer(slot) || !integer(minimum, 1, 500) || !integer(maximum, minimum, 500)) return
  let command = 'SET_MATERIAL_TEMPERATURE FILAMENT=' + slot + ' RESET=1'
  for (const field of temperatureFields) {
    const { min, max } = materialLimits(field, minimum, maximum)
    if (!integer(draft[field], min, max)) return
    command += ' ' + field.toUpperCase() + '=' + draft[field]
  }
  return command
}

// Never repurpose a bound slot. Reuse just this client's unchanged, unbound draft.
export function manualSlot(
  state: State,
  reserved: number[],
  own?: { slot: number; original: SpoolDraft }
) {
  if (!state.ready) return
  const bound = Object.values(state.bindings).map(numberValue)
  if (
    own &&
    integer(own.slot, 1000) &&
    !bound.includes(own.slot) &&
    sameTemperatures(state.profiles[own.slot], own.original)
  ) {
    return own.slot
  }
  const occupied = new Set([...bound, ...reserved, ...Object.keys(state.profiles).map(numberValue)])
  let slot = 1000
  while (occupied.has(slot)) slot++
  return slot
}
export function manualPath(row: BufferRow) {
  return (
    row.manual &&
    row.powered &&
    identifier(row.name) &&
    !row.active &&
    !row.busy &&
    !row.error &&
    (row.mode === 'disabled' || row.mode === 'work') &&
    !row.locked &&
    row.channels.every(c => c.stationary && !c.error) &&
    (row.filamentMode === 'transparent_manual' ||
      (row.filamentMode === 'manual' && row.indicators.jam === false))
  )
}
export function manualStart(row: BufferRow) {
  if (!manualPath(row)) return
  return row.mode === 'work' || row.filamentMode === 'transparent_manual'
    ? ''
    : 'FILA_BUFFER_START BUFFER=' + row.name
}
export function purgeScript(
  row: BufferRow,
  homed: unknown,
  temperature: number,
  min: number,
  max: number
) {
  if (
    !manualPath(row) ||
    row.jam ||
    !integer(row.tool, 0, 1) ||
    !integer(temperature, min, max) ||
    !integer(min, 1, 500) ||
    !integer(max, min, 500) ||
    typeof homed !== 'string' ||
    !['x', 'y', 'z'].every(axis => homed.includes(axis))
  ) {
    return
  }
  return 'UI_EXTRUDE N=' + row.tool + ' TEMP=' + temperature
}
