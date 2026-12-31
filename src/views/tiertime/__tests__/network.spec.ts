import { describe, expect, it, vi } from 'vitest'
import { holdPanelRetry, loopbackPanel } from '../loopback'
import {
  address,
  fallback,
  localPanel,
  remoteInfo,
  snapshot,
  updateSnapshot,
  validAddress,
  validPassword,
  validSsid
} from '../network'
import { networkLabels } from '../networkLabels'

const sample = {
  ip: '192.0.2.24',
  mask: '255.255.255.0',
  gateway: '192.0.2.1',
  dns: '192.0.2.53, 192.0.2.54'
}
const origin = 'http://192.0.2.24'

describe('Tiertime network views', () => {
  it('pins only the dedicated loopback frame and keeps hidden retries paused', () => {
    const frame = { getAttribute: () => 'portrait' }
    try {
      vi.stubGlobal('window', { location: { origin }, frameElement: frame })
      expect(loopbackPanel()).toBe(false)
      vi.stubGlobal('window', { location: { origin: 'http://127.0.0.1' }, frameElement: null })
      expect(loopbackPanel()).toBe(false)
      vi.stubGlobal('window', { location: { origin: 'http://127.0.0.1' }, frameElement: frame })
      expect(loopbackPanel()).toBe(true)
      expect(holdPanelRetry(false, false, true)).toBe(false)
      expect(holdPanelRetry(true, false, true)).toBe(true)
      expect(holdPanelRetry(false, false, false)).toBe(true)
      expect(holdPanelRetry(false, true, false)).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each([
    [true, origin, '/', true],
    [false, origin, origin, false],
    [true, origin, 'http://192.0.2.12', false],
    [true, origin, 'http://192.0.2.24:7125', true],
    [true, origin, 'http://192.0.2.24:80', true],
    [false, origin, 'http://192.0.2.24:7125', false],
    [true, origin, 'http://192.0.2.12:7125', false],
    [true, origin, 'http://192.0.2.24:7126', false],
    [true, origin, 'https://192.0.2.24:7125', false],
    [true, origin, 'http://user@192.0.2.24:7125', false],
    [true, origin, 'http://192.0.2.24.example.com:7125', false],
    [true, 'http://127.0.0.1', '', true],
    [true, 'http://127.0.0.1', 'http://127.0.0.1', true],
    [false, 'http://127.0.0.1', '', false],
    [true, 'http://127.0.0.2', '', false],
    [true, 'http://127.0.0.1', origin, false],
    [true, 'https://printer.example.com', '', false],
    [true, 'http://example.net', '', false],
    [true, 'http://0.0.0.0', '', false],
    [true, 'bad host', '', false]
  ])(
    'gates requests to the local service for panel %s at %s (%s)',
    (panel, site, api, accepted) => {
      expect(localPanel(panel, site, api)).toBe(accepted)
    }
  )
  it('keeps the reported IPv4 address and hardware address without inventing a mode', () => {
    const data = fallback({
      lo: { mac_address: '', ip_addresses: [] },
      wlp1s0: {
        mac_address: '02:00:00:00:00:24',
        ip_addresses: [
          { family: 'ipv6', address: '::1', is_link_local: false },
          { family: 'ipv4', address: '169.254.1.4', is_link_local: true },
          { family: 'ipv4', address: sample.ip, is_link_local: false }
        ]
      },
      enp1s0: { mac_address: '02:00:00:00:00:25', ip_addresses: [] }
    })
    expect(data.wifi).toMatchObject({ adapter: 'wlp1s0', ip: sample.ip, mode: '', ssid: '' })
    expect(data.lan).toMatchObject({ mac: '02:00:00:00:00:25', ip: '' })
    expect(data.supported).toBe(false)
  })
  it('keeps offline USBLink presets separate from live addresses', () => {
    const data = snapshot({ lan: { mode: 'usblink', draft: sample }, presets: sample })
    expect(data.lan.ip).toBe('')
    expect(data.lan.draft).toEqual(sample)
    expect(data.presets).toEqual(sample)
  })
  it('limits snapshot sizes, normalises signal and preserves per-interface protection', () => {
    const network = { ssid: 'Workshop: A', security: 'psk', signal: 109 }
    const data = snapshot({
      version: 1,
      wifi: { mode: 'dhcp', protected: true },
      networks: [
        network,
        network,
        { ssid: '  ' },
        { ssid: 'a\nname' },
        { ssid: 'test', security: 'unknown', signal: -4 },
        ...Array.from({ length: 190 }, (_, i) => ({ ssid: 'demo-' + i }))
      ]
    })
    expect(data.networks).toHaveLength(128)
    expect(data.networks[0]).toEqual({ ...network, signal: 100 })
    expect(data.networks[1]).toEqual({ ssid: 'test', security: 'unsupported', signal: 0 })
    expect(data.wifi.protected).toBe(true)
    expect(data.lan.available).toBe(false)
    expect(Object.isFrozen(data.networks)).toBe(true)
  })
  it('preserves unchanged rows but accepts new AP data within a revision', () => {
    const point = { ssid: 'A', signal: 92, security: 'psk' }
    const raw = { version: 1, revision: 'initial', instance: 'fixture', networks: [point] }
    const current = snapshot(raw)
    expect(updateSnapshot(current, raw)).toBe(current)
    const next = updateSnapshot(current, { ...raw, networks: [{ ...point, signal: 65 }] })
    expect(next.networks[0]?.signal).toBe(65)
    expect(next.wifi).toBe(current.wifi)
    const changed = updateSnapshot(current, { ...raw, revision: 'new', wifi: { protected: true } })
    expect(changed.networks).toBe(current.networks)
    expect(changed.wifi.protected).toBe(true)
    expect(updateSnapshot(changed, { ...raw, instance: 'other' }).wifi.protected).toBe(false)
  })
  it('accepts an IP and netmask with or without a gateway and DNS', () => {
    expect(validAddress(sample)).toBe(true)
    expect(validAddress({ ...sample, gateway: '', dns: '' })).toBe(true)
    expect(address({ ...sample, mask: undefined, netmask: sample.mask })).toEqual(sample)
    expect(address({})).toEqual({ ip: '', mask: '', dns: '', gateway: '' })
  })
  it.each([
    { ip: '192.0.2.0' },
    { ip: '192.0.2.255' },
    { ip: '127.0.0.2' },
    { ip: '224.0.0.3' },
    { ip: '192.0.2.258' },
    { ip: '192.0.02.24' },
    { mask: '255.0.255.0' },
    { mask: '0.0.0.0' },
    { mask: '255.255.255.255' },
    { gateway: sample.ip },
    { gateway: '192.0.3.1' },
    { gateway: '192.0.2.0' },
    { dns: 'invalid' },
    { dns: '192.0.2.1,192.0.2.2,192.0.2.3,192.0.2.4' }
  ])('rejects invalid IPv4 settings %o', fields => {
    expect(validAddress({ ...sample, ...fields })).toBe(false)
  })
  it('checks bytes and control characters in network credentials', () => {
    expect(validPassword('a'.repeat(8))).toBe(true)
    expect(validPassword('a'.repeat(7))).toBe(false)
    expect(validPassword('文'.repeat(22))).toBe(false)
    expect(validPassword('a'.repeat(8) + '\n')).toBe(false)
    expect(validSsid('x'.repeat(32))).toBe(true)
    expect(validSsid('字'.repeat(11))).toBe(false)
    expect(validSsid(' ')).toBe(false)
  })
  it('does not retain sensitive or inactive provider URLs', () => {
    const name = 'https://demo.example.org'
    const good = remoteInfo({
      frp: { enabled: true, url: name, token: 'redacted' },
      cloudflare: { enabled: false, url: name }
    })
    expect(good.providers.map(p => p.url)).toEqual([name, ''])
    expect(JSON.stringify(good)).not.toContain('redacted')
    for (const url of [
      'http://demo.example.org',
      'https://demo.example.org/share?key=test',
      'javascript:alert(0)',
      'https://u:p@example.org'
    ]) {
      expect(remoteInfo({ frp: { enabled: true, url } }).providers[0].url).toBe('')
    }
  })
  it('follows ScreenQML contexts and falls back for unknown locales', () => {
    expect(networkLabels('zh_CN').change).toBe('切换网络模式')
    expect(networkLabels('en-US').wifi).toBe('WiFi')
    expect(networkLabels('de-DE').network).not.toBe('Network')
    expect(networkLabels('zz').network).toBe('Network')
  })
})
