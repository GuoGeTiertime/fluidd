import { dryerKey, roomKey } from './controls'
import type { BufferRow } from './feeds'
import type { screenLabels } from './labels'
import { nozzleNumber, unusedT1, type ThermalState } from './printer'

type Labels = ReturnType<typeof screenLabels>

// Keep the same physical tool numbers across heater and feed cards, even when a tool is missing.
export function dashboardKeys(keys: string[]) {
  const tools = keys
    .flatMap(key => {
      const number = nozzleNumber(key)
      return number === undefined ? [] : [number - 1]
    })
    .sort((a, b) => a - b)
  const environment = ['heater_bed', roomKey, dryerKey].filter(key => keys.includes(key))
  // ScreenQML shows the main bed and chambers. Their zone controls stay on the thermal page.
  // Keep the original zone names on machines without the corresponding primary heater.
  for (const key of keys) {
    if (nozzleNumber(key) || environment.includes(key)) continue
    const primary = key.replace(/^heater_generic (heater_bed)/i, '$1').replace(/[-_]?\d+$/, '')
    if (!environment.includes(primary)) environment.push(key)
  }
  return { tools, environment }
}

export function feedDescription(
  tool: number,
  buffers: BufferRow[],
  buffered: boolean,
  labels: Labels,
  machine?: ThermalState & { extruder1?: Pick<Klipper.ExtruderState, 'target' | 'power'> }
) {
  const routes = buffers.filter(row => row.tool === tool)
  const nozzle = labels.nozzle + ' ' + (tool + 1)
  if (!routes.length) {
    if (!buffered) return labels.external + ' → ' + nozzle
    // Some single-tool controllers expose a spare T1 heater without a feed
    // path. Keep real routes and warnings for every connected buffer.
    if (tool === 1 && unusedT1('extruder1', machine, machine?.extruder1)) return ''
    return labels.waitingFeed
  }
  const row = routes.find(item => item.active || item.manual) ?? routes[0]
  const index = buffers.indexOf(row) + 1
  const channel = row.channels.findIndex(item => item.active)
  const code =
    channel >= 0
      ? index + '-' + (channel < 26 ? String.fromCharCode(65 + channel) : channel + 1)
      : row.active || '—'
  const inlet = row.manual ? labels.manual : labels.channel + ' ' + code
  const source = labels.buffer + ' ' + index + ' / ' + inlet + ' → ' + nozzle
  return routes.length > 1 ? labels.buffer + ' × ' + routes.length + ' · ' + source : source
}
