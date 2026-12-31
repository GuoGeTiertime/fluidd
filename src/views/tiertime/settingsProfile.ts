import { isEqual } from 'lodash-es'
import { record } from './controls'
import { languages } from './settingsLabels'

export const screenFile = 'config/screen.conf'
export const logFiles = ['klippy.log', 'moonraker.log', 'ScreenQML.log'] as const
export type LogName = (typeof logFiles)[number]
export type Preference = 'bugReport' | 'online' | 'wizard'
export type ScreenProfile = Readonly<{
  sn: string
  bugReport: boolean
  online: boolean
  language: string
  setupStep: number | undefined
  interval: number
  duration: number
}>

export const namePattern = /^[\w=+,-]{1,64}$/
export function settingInt(value: unknown, limit: number, fallback: number) {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 && n <= limit ? n : fallback
}

function jsonObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function parseConfig(text: string) {
  if (!text || text.length > 262144) throw Error('Unexpected settings file')
  const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''), (_key, value: unknown) => {
    // Avoid changing unrelated large integers while serializing the file.
    if (
      typeof value === 'number' &&
      (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
    ) {
      throw Error('Unsupported setting')
    }
    return value
  })
  if (
    !jsonObject(data) ||
    !jsonObject(data.printer) ||
    !('sn' in data.printer || 'gcodePath' in data.printer || 'name' in data.printer) ||
    (data.update !== undefined && !jsonObject(data.update)) ||
    (data.wizard !== undefined && !jsonObject(data.wizard)) ||
    (data.bugReport !== undefined && typeof data.bugReport !== 'boolean') ||
    (record(data.update).onlineEnabled !== undefined &&
      typeof record(data.update).onlineEnabled !== 'boolean')
  ) {
    throw Error('Unsupported settings file')
  }
  return data
}

// Only these fields may enter reactive state. Never keep the rest of screen.conf
// in Vue, browser storage, messages, exceptions shown to the user or log entries.
export function readProfile(text: string): ScreenProfile {
  const data = parseConfig(text)
  const sn = record(data.printer).sn
  const step = record(data.wizard).setupStep
  const capture = record(data.cameraCapture)
  return Object.freeze({
    sn:
      (typeof sn === 'number' && sn > 0) ||
      (typeof sn === 'string' && /^[\w-]{1,48}$/.test(sn) && sn !== '0')
        ? String(sn)
        : '',
    bugReport: data.bugReport === true,
    online: record(data.update).onlineEnabled === true,
    language: typeof data.language === 'string' ? data.language : '',
    setupStep: typeof step === 'number' ? step : undefined,
    interval: settingInt(capture.intervalSeconds, 3600, 30),
    duration: settingInt(capture.durationMinutes, 10080, 720)
  })
}

// Verify all fields after upload, allowing the server to format or reorder the JSON.
export function sameSettings(actual: string, expected: string) {
  return isEqual(parseConfig(actual), parseConfig(expected))
}

// Only an explicitly confirmed nozzle change updates the native slot layout.
// Individual filament records are kept, even when switching to one nozzle.
export function patchNozzles(text: string, current: 'single' | 'dual', next: 'single' | 'dual') {
  if (current === next) return
  const data = parseConfig(text)
  const group = data.filament_global
  if (group !== undefined && !jsonObject(group)) return
  const settings = record(group)
  if (settings.extruder_type !== undefined && settings.extruder_type !== current) return
  data.filament_global = {
    ...settings,
    extruder_type: next,
    total_slots: next === 'dual' ? 4 : 1,
    current_slot: 0
  }
  return JSON.stringify(data, null, 4) + '\n'
}

export function patchProfile(text: string, prior: ScreenProfile, change: Preference) {
  const fresh = readProfile(text)
  if (
    fresh.sn !== prior.sn ||
    fresh.bugReport !== prior.bugReport ||
    fresh.online !== prior.online ||
    fresh.language !== prior.language ||
    fresh.setupStep !== prior.setupStep
  ) {
    return
  }
  const data = parseConfig(text)
  switch (change) {
    case 'bugReport':
      data.bugReport = !prior.bugReport
      break
    case 'online':
      data.update = { ...record(data.update), onlineEnabled: !prior.online }
      break
    case 'wizard':
      data.wizard = { ...record(data.wizard), setupStep: 0 }
      data.language = 'en_US'
      break
    default:
      return
  }
  return JSON.stringify(data, null, 4) + '\n'
}

// Advance only the step shown to this user, retaining unrelated native options.
export function patchSetup(text: string, prior: ScreenProfile, next: number, language?: string) {
  const current = readProfile(text)
  const step = current.setupStep
  if (
    current.sn !== prior.sn ||
    current.language !== prior.language ||
    step !== prior.setupStep ||
    step == null ||
    !Number.isInteger(step) ||
    step < 0 ||
    step > 4 ||
    !(step === 4 ? next === 10000 : next === step + 1 || (step > 0 && next === step - 1))
  ) {
    return
  }
  const data = parseConfig(text)
  if (language !== undefined) {
    if (step !== 1 || next !== 2 || !languages.some(([, , tag]) => tag === language)) return
    data.language = language
  }
  data.wizard = { ...record(data.wizard), setupStep: next }
  return JSON.stringify(data, null, 4) + '\n'
}

export function matchesChange(next: ScreenProfile, prior: ScreenProfile, change: Preference) {
  if (next.sn !== prior.sn) return false
  if (change === 'wizard') return next.setupStep === 0 && next.language === 'en_US'
  return next[change] === !prior[change]
}

export function valueText(x: unknown) {
  const value = typeof x === 'string' || typeof x === 'number' ? String(x).trim() : ''
  return /^(?:undefined(?: name)?|undefine|null|unknown|未知)?$/i.test(value) ? '—' : value
}
export function printerDimensions(model: Record<string, unknown>, axis?: number[]) {
  const sizes = ['xsize', 'ysize', 'zsize'].map(key => Number(model[key]))
  const valid = (numbers: number[]) =>
    numbers.length === 3 && numbers.every(n => Number.isFinite(n) && n > 0)
  const parts = valid(sizes) ? sizes : axis?.slice(0, 3)
  return parts && valid(parts) ? parts.join(' × ') + ' mm' : '—'
}

const sensitive =
  /pass(?:word|wd|phrase)|api[-_ ]?key|access[-_ ]?key|secret|token|authorization|cookie|private[-_ ]?key|x-api-key/i
const redact = (v: string) =>
  v.replace(/\b(https?:\/\/)[^/\s@]+@/gi, '$1***@').replace(/\b[a-f0-9]{32,}\b/gi, '***')
export function formatReport(obj: unknown) {
  return (
    JSON.stringify(
      obj,
      (key, value: unknown) => {
        if (sensitive.test(key)) return '***'
        if (typeof value === 'string') return sensitive.test(value) ? '***' : redact(value)
        return value
      },
      2
    ) ?? '—'
  )
}

export function logTail(value: string, reportOnly = false, partial = false) {
  // A byte range may begin in the middle of a line, including a secret.
  const lines = value.split(/\r?\n/)
  if (partial) lines.shift()
  if (!lines[lines.length - 1]) lines.pop()
  return lines
    .filter(line => !reportOnly || /\breporter\b|diagnostic reporting|上报服务/i.test(line))
    .slice(-200)
    .map(line => (sensitive.test(line) ? '***' : redact(line)))
    .join('\n')
}

export type Disk = Pick<Moonraker.Files.DiskUsage, 'free' | 'total'>
export function diskText(disk: Disk | null | undefined, free: string, total: string) {
  if (
    !disk ||
    !Number.isFinite(disk.free) ||
    !Number.isFinite(disk.total) ||
    disk.total <= 0 ||
    disk.free < 0
  ) {
    return '—'
  }
  return (
    free +
    ' ' +
    (disk.free / 1073741824).toFixed(2) +
    ' GB / ' +
    total +
    ' ' +
    (disk.total / 1073741824).toFixed(2) +
    ' GB'
  )
}

// Never expand a cleanup to new files, subdirectories, active logs or config files.
export type Folder = 'gcodes' | 'gcodes/History' | 'logs'
export function simpleFile(name: string) {
  return (
    !!name &&
    name.length <= 255 &&
    name[0] !== '.' &&
    !/[\\/]/.test(name) &&
    !Array.from(name).some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127) &&
    !/%[0-9a-f]{2}/i.test(name)
  )
}

export function cleanupPlan(folder: Folder, dir: Moonraker.Files.GetDirectoryResponse) {
  if (dir.root_info.permissions !== 'rw' || dir.root_info.name !== folder.split('/')[0]) return []
  return dir.files
    .filter(
      f =>
        f.permissions === 'rw' &&
        simpleFile(f.filename) &&
        Number.isFinite(f.modified) &&
        Number.isFinite(f.size) &&
        (folder === 'logs'
          ? /^(?:klippy|moonraker|ScreenQML)\.log\.\d[\d_-]*(?:\.gz)?$/i.test(f.filename)
          : /\.(?:gcode|gco|g|ufp|nc)$/i.test(f.filename))
    )
    .map(f => ({ path: folder + '/' + f.filename, size: f.size, modified: f.modified }))
    .sort((a, b) => a.path.localeCompare(b.path))
}

export const usbName = (root: string) =>
  /^(?:usb|usbdrive|usbdisk|usb_disk|usb-drive)\d*$/i.test(root)
export const ttPackage = (name: string) => simpleFile(name) && /\.tt$/i.test(name)
