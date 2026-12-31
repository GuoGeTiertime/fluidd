import { record } from './controls'

export type Camera = { name: string; path: string; url: string }
export type Detection = {
  ok: boolean
  x: number
  y: number
  radius: number
  confidence: number
  width: number
  height: number
}
export type Algorithm = 'r16' | 'nozzle_find'

// Use the printer's own snapshot routes (including through Nginx on port
// 80). Never forward a webcam URL supplied by an arbitrary client to Klipper.
export function cameraList(api: string, entries: readonly unknown[]) {
  const cameras: Camera[] = []
  let origin: URL
  try {
    origin = new URL(api)
  } catch {
    return cameras
  }
  if (!['http:', 'https:'].includes(origin.protocol)) return cameras
  if (origin.port === '7125' || origin.port === '7130') origin.port = ''
  function add(path: string, name: string) {
    if (cameras.some(cam => cam.path === path)) return
    cameras.push({ name, path, url: origin.origin + path })
  }
  for (const raw of entries) {
    const item = record(raw)
    const src = String(item.snapshot_url || item.stream_url || '')
    if (!src || item.enabled === false) continue
    let url: URL
    try {
      url = new URL(src, origin.origin)
    } catch {
      continue
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      ![origin.hostname, '127.0.0.1', 'localhost'].includes(url.hostname)
    ) {
      continue
    }
    const webcam = /^\/(webcam(?:[1-9]\d?)?)\/?$/.exec(url.pathname)?.[1]
    if (!webcam) continue
    add('/' + webcam + '/?action=snapshot', String(item.name || webcam))
  }
  for (const name of ['webcam', 'webcam2', 'webcam3']) add('/' + name + '/?action=snapshot', name)
  return cameras
}

export function cameraArgument(path: string) {
  if (!/^\/webcam(?:[1-9]\d?)?\/\?action=snapshot$/.test(path)) return
  return 'URL="http://127.0.0.1' + path + '"'
}

export function detectCommand(path: string, algorithm: Algorithm) {
  const camera = cameraArgument(path)
  if (!camera || !['r16', 'nozzle_find'].includes(algorithm)) return
  return (
    'XYZCAL_DETECT ' +
    camera +
    ' MIN_CONF=0.350 MODE=track SEARCH_W=80 SEARCH_H=72' +
    ' RESET_FOLLOW=1 FRESH=1 DETECTOR=' +
    algorithm
  )
}

export function readDetection(status: unknown, before: number): Detection | undefined {
  const v = record(status)
  if (
    v.busy !== false ||
    v.detect_seq !== before + 1 ||
    !Number.isSafeInteger(before) ||
    before < 0
  ) {
    return
  }
  const x = Number(v.cx_px ?? v.last_cx ?? -1)
  const y = Number(v.cy_px ?? v.last_cy ?? -1)
  const width = Number(v.frame_w ?? v.last_frame_w)
  const height = Number(v.frame_h ?? v.last_frame_h)
  const radius = Number(v.radius_px ?? v.last_radius)
  const confidence = Number(v.confidence ?? v.last_confidence)
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return
  const ok = (v.ok ?? v.last_ok) === true
  if (
    ok &&
    (![x, y, width, height, radius].every(Number.isFinite) ||
      !(
        x >= 0 &&
        y >= 0 &&
        x < width &&
        y < height &&
        radius > 0 &&
        radius < Math.max(width, height)
      ))
  ) {
    return
  }
  return { ok, x, y, width, height, radius, confidence }
}
