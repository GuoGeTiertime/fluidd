import { numberValue, record } from './controls'
import { cameraArgument, type Algorithm } from './xyzCamera'
import { xyzHomed } from './xyzJog'

export type Alignment =
  | 'goMain'
  | 'goSecond'
  | 'saveMain'
  | 'saveSecond'
  | 'center'
  | 'auto'
  | 'scan'
export type Values = Record<string, number>
export type Point = [number, number, number]
export type Job = {
  script: string
  writes?: Values
  destination?: Point
  long?: boolean
  detail?: string
}

const axes = ['x', 'y', 'z']
const round = (n: number) => Math.round(n * 100) / 100
export function point(values: unknown): Point | undefined {
  if (!Array.isArray(values)) return
  const [x, y, z] = [0, 1, 2].map(i => numberValue(values[i]))
  if (x !== undefined && y !== undefined && z !== undefined) return [x, y, z]
}
export function site(variables: unknown, second: boolean) {
  const vars = record(variables)
  return point(axes.map(key => vars[(second ? 'xyzcal_secondary_' : 'xyzcal_main_') + key]))
}
export function coordinates(p?: Point) {
  return p ? p.map(n => n.toFixed(2)).join(', ') : '—'
}
export function within(p: Point | undefined, head: unknown): p is Point {
  const h = record(head)
  const min = point(h.axis_minimum)
  const max = point(h.axis_maximum)
  return !!(p && min && max && p.every((n, i) => min[i] < max[i] && min[i] <= n && n <= max[i]))
}
export function saveScript(values: Values) {
  return Object.entries(values)
    .map(([name, value]) => 'SAVE_VARIABLE VARIABLE=' + name + ' VALUE=' + value.toFixed(2))
    .join('\n')
}
export function savedSites(p: Point, second: boolean): Values {
  return Object.fromEntries(
    axes.map((axis, i) => [(second ? 'xyzcal_secondary_' : 'xyzcal_main_') + axis, round(p[i])])
  )
}
export function offsets(variables: unknown) {
  const v = record(variables)
  return axes.map(key => {
    const n = numberValue(v['t1_offset_' + key])
    return n === undefined ? '—' : n.toFixed(2) + ' mm'
  })
}
export function checkedWrite(values: Values, variables: unknown) {
  const v = record(variables)
  return Object.entries(values).every(([key, n]) => numberValue(v[key]) === n)
}

export function motionReady(sample: unknown, requireHome = true) {
  const v = record(sample)
  const job = record(v.print_stats).state
  return (
    (!requireHome || xyzHomed(v.toolhead)) &&
    ['Ready', 'Idle'].includes(String(record(v.idle_timeout).state)) &&
    ['standby', 'complete', 'cancelled'].includes(String(job)) &&
    record(v.virtual_sdcard).is_active === false
  )
}

export function calibrationContext(
  sample: unknown,
  minZ: number,
  path: string,
  algorithm: Algorithm
) {
  const data = record(sample)
  const v = record(record(data.save_variables).variables)
  const main = site(v, false)
  const second = site(v, true)
  return {
    head: data.toolhead,
    v,
    main,
    second,
    minZ,
    path,
    algorithm,
    current: point(record(data.gcode_move).gcode_position)
  }
}

export function pointArgs(main: Point, second: Point, includeZ = true) {
  return [...main, ...second.slice(0, includeZ ? 3 : 2)]
    .map(
      (n, i) =>
        ' ' + ['MAIN_X', 'MAIN_Y', 'MAIN_Z', 'SEC_X', 'SEC_Y', 'SEC_Z'][i] + '=' + n.toFixed(3)
    )
    .join('')
}

export type Scan = { high: number; low: number; interval: number; ref: number }

export function scanDefaults(v: unknown): Scan {
  const ref = numberValue(record(v).t1_offset_z) ?? 3.8
  const high = Math.min(30, Math.max(0.15, Number((ref + 1.5).toFixed(3))))
  const low = Math.min(29.95, Math.max(0.1, Number((ref - 1.5).toFixed(3))))
  return { high, low, interval: 0.5, ref }
}

export function validScan(scan: Scan) {
  const { high, low, interval, ref } = scan
  return (
    [high, low, interval].every(n => Number.isFinite(n) && Number(n.toFixed(3)) === n) &&
    Number.isFinite(ref) &&
    ref >= -20 &&
    ref <= 40 &&
    high <= 30 &&
    high > low &&
    low >= 0.1 &&
    interval >= 0.05 &&
    interval <= 2 &&
    Math.round((high - low) * 1000) >= Math.round(interval * 1000)
  )
}

export function alignmentJob(
  kind: Alignment,
  state: ReturnType<typeof calibrationContext>,
  supports: (name: string) => boolean,
  scan?: Scan
): Job | undefined {
  const { main, second, current, head, minZ, path, algorithm } = state
  if (!xyzHomed(head) || !within(current, head)) return
  if (kind === 'goMain' || kind === 'goSecond') {
    const next = kind === 'goMain' ? main : second
    if (!within(next, head) || !supports('XYZCAL_GOTO')) return
    const dest = next.map((n, i) => ' ' + axes[i].toUpperCase() + '=' + n.toFixed(3)).join('')
    return {
      script: 'XYZCAL_GOTO SITE=' + (kind === 'goMain' ? 'MAIN' : 'SECOND') + dest,
      destination: next,
      detail: coordinates(next) + ' mm'
    }
  }
  if (kind === 'saveMain' || kind === 'saveSecond') {
    if (!supports('SAVE_VARIABLE')) return
    const rounded = point(current.map(round))
    if (!within(rounded, head)) return
    const sites = savedSites(rounded, kind === 'saveSecond')
    const detail = coordinates(rounded) + ' mm'
    if (kind === 'saveMain') return { script: saveScript(sites), writes: sites, detail }
    if (!within(main, head) || !supports('SET_DUAL_TOOL_OFFSET')) return
    const dx = round(rounded[0] - main[0])
    const dy = round(rounded[1] - main[1])
    if (Math.abs(dx) > 50 || Math.abs(dy) > 50) return
    const shift = 'X=' + dx.toFixed(2) + ' Y=' + dy.toFixed(2)
    const delta = { t1_offset_x: dx, t1_offset_y: dy }
    return {
      script:
        saveScript(sites) + '\nSET_DUAL_TOOL_OFFSET TOOL=1 ' + shift + '\n' + saveScript(delta),
      writes: { ...sites, ...delta },
      detail: detail + '\nT1 ' + shift + ' mm'
    }
  }
  const camera = cameraArgument(path)
  if (!camera || !['r16', 'nozzle_find'].includes(algorithm) || !supports('XYZCAL_CANCEL')) return
  const args = ' ' + camera + ' DETECTOR=' + algorithm
  if (kind === 'center') {
    if (!supports('XYZCAL_CENTER')) return
    return { script: 'XYZCAL_CENTER' + args, long: true }
  }
  if (kind === 'scan') {
    if (
      !scan ||
      !validScan(scan) ||
      scan.ref !== scanDefaults(state.v).ref ||
      !supports('XYZCAL_DCXZ') ||
      !within(main, head) ||
      !within(second, head) ||
      !Number.isFinite(minZ) ||
      minZ <= 0 ||
      main[2] < minZ ||
      !within([second[0], second[1], main[2] + scan.high], head)
    ) {
      return
    }
    const high = scan.high.toFixed(3)
    const low = scan.low.toFixed(3)
    const step = scan.interval.toFixed(3)
    return {
      script:
        'XYZCAL_DCXZ' +
        args +
        pointArgs(main, second, false) +
        ' T1_REF=' +
        scan.ref.toFixed(2) +
        ' OFF_HI=' +
        high +
        ' OFF_LO=' +
        low +
        ' STEP=' +
        step +
        ' AUTO=0 WRITE=0',
      detail: 'ΔcxZ ' + high + ' → ' + low + ' mm · Δ ' + step + ' mm',
      long: true
    }
  }
  if (
    kind !== 'auto' ||
    !within(main, head) ||
    !within(second, head) ||
    !Number.isFinite(minZ) ||
    minZ <= 0 ||
    main[2] < minZ ||
    second[2] < minZ ||
    !supports('XYZCAL_WRITE_OFFSET') ||
    !supports('SAVE_VARIABLE')
  ) {
    return
  }
  const macro = algorithm === 'r16' ? 'XYZCAL_AUTO' : 'XYZCAL_FIND_AUTO'
  if (!supports(macro)) return
  // Let the device enforce its own motion, probe and Z_MIN configuration.
  return {
    script:
      macro + args + pointArgs(main, second) + ' WRITE=1' + (algorithm === 'r16' ? ' AUTO=1' : ''),
    long: true,
    detail: 'XYZ 1 · ' + coordinates(main) + '\nXYZ 2 · ' + coordinates(second) + '\nT1 X / Y / Z'
  }
}

// The host writes offsets during the automatic run. Accept its new camera
// positions only after every resulting offset is reflected in save_variables.
export function automaticSites(info: unknown, state: ReturnType<typeof calibrationContext>) {
  const data = record(info)
  const main = point([data.auto_main_x, data.auto_main_y, data.auto_main_z])
  const second = point([data.auto_sec_x, data.auto_sec_y, data.auto_sec_z])
  const dz = state.algorithm === 'r16' ? data.dcx_solved_offset : data.z_offset_dz
  const shift = point([data.ox, data.oy, dz])
  if (
    !within(main, state.head) ||
    !within(second, state.head) ||
    main[2] < state.minZ ||
    second[2] < state.minZ ||
    !shift
  ) {
    return
  }
  for (const [i, key] of axes.entries()) {
    const applied = numberValue(state.v['t1_offset_' + key])
    if (applied === undefined || Math.abs(applied - shift[i]) > 0.00501) return
  }
  return { ...savedSites(main, false), ...savedSites(second, true) }
}
