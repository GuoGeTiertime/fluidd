import { calibrationModel } from './calibration'
import { record } from './controls'
import catalog from './factoryModels.json'
import type { PrintFile } from './fileBrowser'
import { sameFile } from './fileOperations'

// Only templates from ScreenQML linux_config/gcodes. No numeric family
// fallback: the UP1000-HT and some UP400 configurations share a range.
export function factoryTemplate(model: unknown, height = true) {
  const { name, model: id } = record(model)
  const alias = name === 'NCTI-FDM300' && Number(id) === 5002 ? 'UPHT-300' : name
  const file = calibrationModel(alias, height)
  if (!file || !Object.keys(catalog).includes(file)) return
  return { file, ...catalog[file as keyof typeof catalog] }
}

type Template = NonNullable<ReturnType<typeof factoryTemplate>>

export function fitsModel(template: Template, toolhead: unknown, extruder: unknown) {
  const { axis_minimum: low, axis_maximum: high } = record(toolhead)
  const config = record(extruder)
  return (
    config.nozzle_diameter === 0.4 &&
    config.filament_diameter === 1.75 &&
    Array.isArray(low) &&
    Array.isArray(high) &&
    template.min.every(
      (v, i) =>
        Number.isFinite(low[i]) &&
        low[i] <= v &&
        Number.isFinite(high[i]) &&
        high[i] >= template.max[i]
    )
  )
}

export function modelFile(template: Template, files: readonly PrintFile[]) {
  // The operator can have archived a completed calibration in History.
  // Never pick a same-named USB file, or mask a local file that has changed.
  const item =
    files.find(f => f.path === template.file) ??
    files.find(f => f.path === 'History/' + template.file)
  if (item && item.size === template.size && sameFile(item, files)) return item
}

export async function verifyModel(url: string, template: Template, signal: AbortSignal) {
  // Browser response integrity checks happen before consuming any body.
  // Fail closed on older engines without integrity metadata.
  const request = new Request(url, {
    method: 'GET',
    cache: 'no-store',
    redirect: 'error',
    integrity: template.sri,
    signal
  })
  if (request.integrity !== template.sri) return false
  const result = await fetch(request)
  if (!result.ok || result.status !== 200 || signal.aborted) return false
  return (await result.arrayBuffer()).byteLength === template.size && !signal.aborted
}
