import { dryerKey, roomKey } from '../controls'
import { bufferRows } from '../feeds'
import { dashboardKeys, feedDescription } from '../home'
import { screenLabels } from '../labels'

describe('ScreenQML home readouts', () => {
  const en = screenLabels('en')
  it('keeps the physical tool numbers when a nozzle is absent', () => {
    expect(dashboardKeys(['extruder2', dryerKey, 'extruder', roomKey, 'heater_bed'])).toEqual({
      tools: [0, 2],
      environment: ['heater_bed', roomKey, dryerKey]
    })
    expect(dashboardKeys([])).toEqual({ tools: [], environment: [] })
  })
  it('summarizes a six-zone bed and multiple chambers without inventing a primary', () => {
    const zones = [2, 3, 4, 5, 6].map(i => 'heater_generic heater_bed' + i)
    expect(
      dashboardKeys([...zones, roomKey + '-4', roomKey, 'heater_bed', dryerKey]).environment
    ).toEqual(['heater_bed', roomKey, dryerKey])
    expect(dashboardKeys([zones[0], roomKey + '-2', 'heater_generic AUX']).environment).toEqual([
      zones[0],
      roomKey + '-2',
      'heater_generic AUX'
    ])
  })
  it('labels the active AFS channel of each tool using its own feeder list', () => {
    const buffers = bufferRows({
      filabuffer: {
        enabled: true,
        buffers: {
          buffer0: {
            extruder: 'extruder',
            active_feeder: 'feeder1',
            feeders: { feeder0: {}, feeder1: {} }
          },
          buffer1: {
            extruder: 'extruder1',
            feed_mode: 'manual',
            active_feeder: 'feeder2',
            feeders: { feeder2: {} }
          }
        }
      }
    })
    expect(feedDescription(0, buffers, true, en)).toBe('Buffer 1 / Channel 1-B → Nozzle 1')
    expect(feedDescription(1, buffers, true, en)).toBe('Buffer 2 / Manual inlet → Nozzle 2')
    expect(feedDescription(2, buffers, true, en)).toBe(en.waitingFeed)
    expect(feedDescription(1, [], false, screenLabels('zh-CN'))).toBe('外置料盘 → 喷头 2')
  })
})
