import locales from './fileLocales.json'
import { languageId } from './settingsLabels'

export const pageSize = 6
export type PrintFile = Moonraker.Files.RootFile
export type FileMeta = Partial<Moonraker.Files.Metadata> & { filament_name?: string }
type Labels = typeof locales.en

export function fileLabels(locale: string) {
  return locales[languageId(locale)]
}

function safePath(path: string) {
  return (
    typeof path === 'string' &&
    !/[\\\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..')
  )
}

// The panel's History tab is a folder on the printer. Job history can contain
// deleted files and must never be used as a source for a print request.
export function fileSource(path: string) {
  if (!safePath(path)) return -1
  const parts = path.split('/')
  if (parts[parts.length - 1].startsWith('.')) return -1
  if (parts.length === 1) return 0
  if (parts.length !== 2) return -1
  if (parts[0].includes('USBsd')) return 1
  return parts[0] === 'History' ? 2 : -1
}

export function bySource(list: readonly PrintFile[]) {
  const folders: PrintFile[][] = [[], [], []]
  for (const file of list) {
    const source = fileSource(file.path)
    if (source >= 0 && file.permissions !== '') folders[source].push(file)
  }
  // Avoid observing every property of a large directory in Vue 2.
  return folders.map(files => Object.freeze(files))
}

// Moonraker thumbnail paths are relative to the G-code's directory, including
// History and USB mounts. Keep these as paths until the image is visible.
function fileThumbnails(file: PrintFile, meta: FileMeta) {
  const images = { thumbnail: '', preview: '' }
  if (!Array.isArray(meta.thumbnails) || fileSource(file.path) < 0) return images
  const folder = 'gcodes/' + file.path.slice(0, file.path.lastIndexOf('/') + 1)
  let nearest = Infinity
  let largest = 0
  for (const image of meta.thumbnails) {
    if (
      !image ||
      !safePath(image.relative_path) ||
      !/\.(?:png|jpe?g|webp)$/i.test(image.relative_path) ||
      !Number.isFinite(image.width) ||
      image.width <= 0
    ) {
      continue
    }

    const distance = Math.abs(image.width - 64)
    if (distance < nearest) {
      nearest = distance
      images.thumbnail = folder + image.relative_path
    }
    if (image.width > largest) {
      largest = image.width
      images.preview = folder + image.relative_path
    }
  }
  return images
}

const dash = '—'
function unit(value: number | undefined, suffix: string) {
  return typeof value === 'number' && Number.isFinite(value) ? value + suffix : dash
}
function modified(seconds: number) {
  const d = new Date(seconds * 1000)
  if (!Number.isFinite(d.getTime())) return dash
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  )
}

export function describeFile(file: PrintFile, meta: FileMeta, labels: Labels) {
  const layer = unit(meta.layer_height, ' mm')
  const layers = unit(meta.layer_count, labels.layers)
  const seconds = meta.estimated_time
  const duration =
    typeof seconds === 'number' && Number.isFinite(seconds)
      ? Math.floor(Math.max(0, seconds) / 3600) +
        labels.hours +
        Math.floor((Math.max(0, seconds) % 3600) / 60) +
        labels.minutes
      : dash
  const material = meta.filament_name || dash
  const weight = unit(meta.filament_weight_total, ' g')
  const bytes = meta.size ?? file.size
  return {
    ...fileThumbnails(file, meta),
    name: file.path.slice(file.path.lastIndexOf('/') + 1),
    path: file.path,
    summary: [layer, layers, duration, material, weight].join(' · '),
    layer,
    layers,
    duration,
    material,
    weight,
    size: Number.isFinite(bytes) ? (bytes / 1048576).toFixed(1) + ' MB' : dash,
    modified: modified(meta.modified ?? file.modified)
  }
}
