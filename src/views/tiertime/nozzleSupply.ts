import { routeReady, type BufferRow } from './feeds'
import { manualPath } from './materialProfiles'

// Match the physical nozzle, not the order of the cards in the UI.
export function supplyIssue(
  rows: BufferRow[],
  tool: number,
  slot: number | undefined,
  confirmed: boolean
) {
  const matching = rows.filter(row => row.tool === tool)
  if (matching.length > 1) return 'ambiguous'
  const row = matching[0]
  if (!row) return 'sync'
  if (!row.powered || row.mode !== 'work' || row.busy || row.error || row.jam) return 'buffer'
  if (row.manual) {
    if (row.outlet === false) return 'manualEmpty'
    if (row.outlet !== true || !manualPath(row)) return 'sync'
    if (!confirmed || slot == null) return 'manualProfile'
  } else {
    if (row.runout || !row.active || !row.channels.some(c => c.active)) return 'noSupply'
    if (!routeReady(rows, tool)) return 'buffer'
    if (slot == null) return 'materialProfile'
  }
  return ''
}
