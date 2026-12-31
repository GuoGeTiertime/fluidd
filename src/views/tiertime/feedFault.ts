import { getFeeds } from './printer'
import type { printLabels } from './printParameters'

const codes = {
  jam: 'jam',
  feed_timeout: 'feed_timeout',
  runout: 'runoutCode',
  break: 'breakCode',
  extruder_jam: 'extruder_jam',
  feed_slip: 'feed_slip',
  multi_buffer_filament: 'multi_buffer_filament',
  init_feed_fail: 'init_feed_fail',
  init_retract_fail: 'init_retract_fail',
  init_runout: 'init_runout',
  init_sensor_invalid: 'init_sensor_invalid',
  retract_fail: 'retract_fail',
  full_exclusive_violation: 'full_exclusive_violation'
} as const
const byCode = new Map(Object.entries(codes))

export function feedErrorLabel(code: string, words: ReturnType<typeof printLabels>) {
  const key = byCode.get(code)
  return key ? words[key] : code
}

export function feedFaultText(
  printer: Record<string, unknown>,
  words: ReturnType<typeof printLabels>
) {
  // Older machines expose individual buffer objects. Avoid reading unrelated high-rate sensors.
  const source =
    printer.filabuffer != null
      ? printer
      : Object.fromEntries(
          Object.keys(printer)
            .filter(k => k.startsWith('filabuffer '))
            .map(k => [k, printer[k]])
        )
  return getFeeds(source)
    .flatMap(row => {
      if (!row.error || !row.nozzle) return []
      return ['T' + (row.nozzle - 1) + ' / ' + row.name + ' · ' + feedErrorLabel(row.error, words)]
    })
    .join('\n')
}
