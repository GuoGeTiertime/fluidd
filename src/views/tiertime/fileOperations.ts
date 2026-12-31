import { fileSource, type PrintFile } from './fileBrowser'

export function printable(path: string) {
  return fileSource(path) >= 0 && /\.(?:gcode|gco|gc|g|nc|ngc|ufp)$/i.test(path)
}

export function sameFile(selected: PrintFile, current: readonly PrintFile[], write = false) {
  const item = current.find(f => f.path === selected.path)
  return (
    !!item &&
    fileSource(selected.path) >= 0 &&
    item.modified === selected.modified &&
    item.size === selected.size &&
    (item.permissions === 'rw' || (!write && item.permissions === 'r'))
  )
}

export function copyName(selected: PrintFile, current: readonly PrintFile[]) {
  if (
    fileSource(selected.path) !== 1 ||
    !printable(selected.path) ||
    !sameFile(selected, current)
  ) {
    return ''
  }
  const target = selected.path.split('/')[1]
  return current.some(f => f.path.toLowerCase() === target.toLowerCase()) ? '' : target
}

export function copiedFile(
  target: string,
  bytes: number,
  result: Moonraker.Files.ChangeResponse,
  list: readonly PrintFile[]
) {
  if (
    !target ||
    !printable(target) ||
    fileSource(target) !== 0 ||
    result?.action !== 'create_file' ||
    result.item?.root !== 'gcodes' ||
    result.item.path !== target
  ) {
    return
  }
  return list.find(item => item.path === target && item.size === bytes && item.permissions !== '')
}
