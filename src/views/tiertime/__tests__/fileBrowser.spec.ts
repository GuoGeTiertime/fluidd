import { describe, expect, it } from 'vitest'
import { bySource, describeFile, fileLabels, fileSource, type PrintFile } from '../fileBrowser'

const file: PrintFile = {
  path: 'History/test.gcode',
  modified: new Date(2026, 9, 27, 10, 32).getTime() / 1000,
  size: 19293798,
  permissions: 'rw'
}
describe('ScreenQML print files', () => {
  it('separates the three roots without flattening or observing subdirectories', () => {
    const names = [
      'first.gcode',
      'USBsd0/part.gcode',
      'test/nested.gcode',
      'History/test.gcode',
      'USBsd0/dir/part.gcode',
      'last.gcode'
    ]
    const lists = bySource(names.map(path => ({ ...file, path })))
    expect(lists.map(items => items.map(item => item.path))).toEqual([
      ['first.gcode', 'last.gcode'],
      ['USBsd0/part.gcode'],
      ['History/test.gcode']
    ])
    expect(lists.every(list => Object.isFrozen(list))).toBe(true)
  })
  it('ignores hidden, unreadable or ambiguous entries', () => {
    for (const path of [
      '..',
      './a',
      '/a',
      'History/..',
      'USBsd0/a\\b',
      '.hidden',
      'History/',
      'USBsd0/a\nb',
      'x\u202egcode'
    ]) {
      expect(fileSource(path)).toBe(-1)
    }
    expect(bySource([{ ...file, permissions: '' }])).toEqual([[], [], []])
  })
  it('provides the panel units, local modification time and translated missing-data fallback', () => {
    const meta = {
      layer_height: 0.2,
      layer_count: 640,
      estimated_time: 13359,
      filament_name: 'PLA',
      filament_weight_total: 128
    }
    expect(describeFile(file, meta, fileLabels('en'))).toMatchObject({
      summary: '0.2 mm · 640 layers · 3h 42m · PLA · 128 g',
      name: 'test.gcode',
      modified: '2026-10-27 10:32',
      size: '18.4 MB'
    })
    expect(describeFile(file, meta, fileLabels('zh_CN')).duration).toBe('3 小时 42 分')
    expect(describeFile(file, {}, fileLabels('zh-CN')).summary).toBe('— · — · — · — · —')
  })
  it('prefers small in-folder thumbnails and rejects traversal and active documents', () => {
    const thumbnails = ['../outside.png', 'x.svg', '.thumbs/part.png', 'big.png'].map(
      (relative_path, i) => ({ relative_path, width: i === 3 ? 480 : 64, height: 64, size: 120 })
    )
    expect(describeFile(file, { thumbnails }, fileLabels('en'))).toMatchObject({
      thumbnail: 'gcodes/History/.thumbs/part.png',
      preview: 'gcodes/History/big.png'
    })
  })
  it('chooses a small list image and the largest preview without reordering metadata', () => {
    const thumbnails = [300, 32, 48].map(width => ({
      relative_path: '.thumbs/模型 #1-' + width + '.png',
      width,
      height: width,
      size: 120
    }))
    const rootFile = { ...file, path: '模型 #1.gcode' }
    expect(describeFile(rootFile, { thumbnails }, fileLabels('zh'))).toMatchObject({
      thumbnail: 'gcodes/.thumbs/模型 #1-48.png',
      preview: 'gcodes/.thumbs/模型 #1-300.png'
    })
    expect(thumbnails.map(t => t.width)).toEqual([300, 32, 48])
    const usb = { ...file, path: 'USBsd1/test.gcode' }
    expect(
      describeFile(usb, { thumbnails: thumbnails.slice(0, 1) }, fileLabels('en'))
    ).toMatchObject({
      thumbnail: 'gcodes/USBsd1/.thumbs/模型 #1-300.png',
      preview: 'gcodes/USBsd1/.thumbs/模型 #1-300.png'
    })
  })
  it('leaves both images empty for missing or unsafe thumbnail metadata', () => {
    const badPaths = [
      '/private.png',
      '../private.png',
      'a/../b.jpg',
      'unsafe.svg',
      'x.png?query',
      'https://example.org/f.png'
    ]
    const thumbnails = badPaths.map(relative_path => ({
      relative_path,
      width: 300,
      height: 300,
      size: 1
    }))
    thumbnails.push({ relative_path: 'bad.png', width: 0, height: 300, size: 1 })
    for (const meta of [{}, { thumbnails }, { thumbnails: [] }]) {
      expect(describeFile(file, meta, fileLabels('en'))).toMatchObject({
        thumbnail: '',
        preview: ''
      })
    }
  })
})
