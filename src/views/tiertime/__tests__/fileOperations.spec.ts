import { describe, expect, it } from 'vitest'
import type { PrintFile } from '../fileBrowser'
import { copiedFile, copyName, printable, sameFile } from '../fileOperations'

const file: PrintFile = { path: 'part.gcode', size: 24, modified: 9, permissions: 'rw' }
const usb: PrintFile = { ...file, path: 'USBsd0/part.gcode', permissions: 'r' }
const result: Moonraker.Files.ChangeResponse = {
  action: 'create_file',
  item: { ...file, root: 'gcodes' }
}
describe('Panel file confirmation', () => {
  it('requires a fresh and readable file and checks write permission separately', () => {
    expect(sameFile(usb, [usb])).toBe(true)
    expect(sameFile(usb, [usb], true)).toBe(false)
    expect(sameFile(file, [file], true)).toBe(true)
    for (const listing of [[], [usb], [{ ...file, modified: 12 }], [{ ...file, size: 25 }]]) {
      expect(sameFile(file, listing)).toBe(false)
    }
  })
  it('does not overwrite an existing local print or copy from another root', () => {
    expect(copyName(usb, [usb])).toBe(file.path)
    expect(copyName(file, [file])).toBe('')
    expect(copyName(usb, [usb, { ...file, path: 'PART.gcode' }])).toBe('')
    expect(copyName(usb, [])).toBe('')
  })
  it('checks the reported path, root and actual byte count before asking to print a copy', () => {
    expect(copiedFile(file.path, 24, result, [file])).toEqual(file)
    expect(copiedFile(file.path, 24, result, [])).toBeUndefined()
    expect(copiedFile(file.path, 1, result, [file])).toBeUndefined()
    expect(
      copiedFile(file.path, 24, { ...result, item: { ...result.item, root: 'config' } }, [file])
    ).toBeUndefined()
    expect(
      copiedFile(file.path, 24, { ...result, item: { ...result.item, path: 'other.gcode' } }, [
        file
      ])
    ).toBeUndefined()
  })
  it('never offers to print config files or commands disguised as paths', () => {
    expect(printable('History/part.GCODE')).toBe(true)
    expect(printable('printer.cfg')).toBe(false)
    expect(printable('../part.gcode')).toBe(false)
  })
})
