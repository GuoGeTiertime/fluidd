import { record } from './controls'

export const networkAgent = 'tiertime-network'
export const modes = ['off', 'dhcp', 'static', 'hotspot', 'usblink'] as const
export type Mode = (typeof modes)[number]
export type Kind = 'wifi' | 'lan'
export type Section = Kind | 'remote'
export const addressFields = ['ip', 'mask', 'gateway', 'dns'] as const
export type AddressKey = (typeof addressFields)[number]
export type Address = Record<AddressKey, string>
export type Link = Address & {
  adapter: string
  ssid: string
  mac: string
  mode: Mode | ''
  available: boolean
  draft: Address
  usb: boolean
  protected: boolean
  ap: boolean
}
export interface Hotspot {
  ssid: string
  signal: number
  security: 'psk' | 'sae' | 'open' | 'unsupported'
}
export type Change =
  | { action: 'mode'; kind: Kind; mode: 'off' | 'dhcp' }
  | { action: 'address'; kind: Kind; mode: 'static' | 'usblink'; address: Address }
  | {
      action: 'connect'
      kind: 'wifi'
      ssid: string
      security: Hotspot['security']
      password: string
    }
  | { action: 'hotspot'; kind: 'wifi'; ssid: string; password: string }
export type UserAction =
  | { action: 'add'; username: string; password: string }
  | { action: 'delete'; username: string }
export type NetworkOperation = Change | UserAction | { action: 'scan'; kind: 'wifi' }
export interface Keyboard {
  title: string
  hint?: string
  value?: string
  mode: 'ip' | 'text' | 'password'
  max: number
}
function str(input: unknown, max = 128) {
  return typeof input === 'string' &&
    input.length <= max &&
    !Array.from(input).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
    ? input
    : ''
}
export function address(input: unknown): Address {
  const a = record(input)
  return { ip: str(a.ip), mask: str(a.mask ?? a.netmask), gateway: str(a.gateway), dns: str(a.dns) }
}
function link(input: unknown): Link {
  const r = record(input)
  return Object.freeze({
    ...address(r),
    adapter: str(r.adapter),
    ssid: str(r.ssid),
    mac: str(r.mac),
    mode: modes.find(m => m === r.mode) ?? ('' as const),
    available: r.available === true,
    protected: r.protected === true,
    draft: address(r.draft ?? r),
    usb: r.usb === true,
    ap: r.ap === true
  })
}
function networks(input: unknown) {
  const rows: Hotspot[] = []
  const seen = new Set<string>()
  if (Array.isArray(input)) {
    for (const item of input) {
      const { ssid, signal, security } = record(item)
      if (!str(ssid, 32) || typeof ssid !== 'string' || !ssid.trim() || seen.has(ssid)) continue
      seen.add(ssid)
      rows.push({
        ssid,
        signal:
          typeof signal === 'number' && Number.isFinite(signal)
            ? Math.round(Math.min(100, Math.max(0, signal)))
            : 0,
        security:
          security === 'open' || security === 'psk' || security === 'sae' ? security : 'unsupported'
      })
      if (rows.length === 128) break
    }
  }
  return Object.freeze(rows)
}
export function snapshot(source?: unknown) {
  const r = record(source)
  return Object.freeze({
    wifi: link(r.wifi),
    lan: link(r.lan),
    presets: address(r.presets),
    networks: networks(r.networks),
    revision: str(r.revision),
    instance: str(r.instance),
    supported: r.version === 1
  })
}
export type Snapshot = ReturnType<typeof snapshot>

// Access point signal and membership can change without a configuration revision.
export function updateSnapshot(old: Snapshot, source: unknown): Snapshot {
  const data = snapshot(source)
  const sameConfig =
    old.supported &&
    data.supported &&
    !!data.instance &&
    old.instance === data.instance &&
    !!data.revision &&
    old.revision === data.revision
  const samePoints =
    old.networks.length === data.networks.length &&
    data.networks.every((p, i) => {
      const prev = old.networks[i]
      return (
        prev && prev.ssid === p.ssid && prev.signal === p.signal && prev.security === p.security
      )
    })
  if (samePoints) return sameConfig ? old : Object.freeze({ ...data, networks: old.networks })
  return sameConfig ? Object.freeze({ ...old, networks: data.networks }) : data
}

// No NetworkManager helper on this printer. Preserve reported fields, never guess a mode.
export function fallback(data?: Moonraker.Machine.Network) {
  const links = Object.entries(data ?? {})
  const find = (test: RegExp) => {
    const found =
      links.find(
        ([name, info]) =>
          test.test(name) && info.ip_addresses.some(a => a.family === 'ipv4' && !a.is_link_local)
      ) ?? links.find(([name]) => test.test(name))
    if (!found) return null
    const [adapter, info] = found
    return {
      adapter,
      available: true,
      mac: info.mac_address,
      ip: info.ip_addresses.find(a => a.family === 'ipv4' && !a.is_link_local)?.address
    }
  }
  return snapshot({ wifi: find(/^(?:wl|wifi)/), lan: find(/^(?:en|eth|usb)/) })
}

function ipv4(value: string) {
  const parts = value.split('.')
  if (
    parts.length !== 4 ||
    !parts.every(part => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) < 256)
  ) {
    return -1
  }
  return parts.reduce((n, s) => n * 256 + Number(s), 0)
}
function host(n: number) {
  return n >= 2 ** 24 && n < 224 * 2 ** 24 && Math.floor(n / 2 ** 24) !== 127
}

export function validAddress(data: Address) {
  const ip = ipv4(data.ip)
  const mask = ipv4(data.mask)
  const size = 2 ** 32 - mask
  if (!host(ip) || mask <= 0 || size < 4 || !Number.isInteger(Math.log2(size))) return false
  const valid = (n: number) => n % size !== 0 && n % size !== size - 1
  if (!valid(ip)) return false
  if (data.gateway) {
    const gateway = ipv4(data.gateway)
    if (
      !host(gateway) ||
      gateway === ip ||
      !valid(gateway) ||
      Math.floor(ip / size) !== Math.floor(gateway / size)
    ) {
      return false
    }
  }
  if (!data.dns) return true
  const servers = data.dns.trim().split(/[,\s]+/)
  return servers.length <= 3 && servers.every(value => host(ipv4(value)))
}
export function validPassword(value: string) {
  return value.length >= 8 && new TextEncoder().encode(value).length <= 63 && !!str(value, 63)
}
export function validSsid(name: string) {
  return !!str(name, 32).trim() && new TextEncoder().encode(name).length <= 32
}
export function remoteInfo(input?: unknown) {
  const r = record(input)
  const provider = (id: 'frp' | 'cloudflare', name: string) => {
    const service = record(r[id])
    const url = str(service.url, 260)
    const enabled = service.enabled === true
    return {
      id,
      name,
      known: typeof service.enabled === 'boolean',
      enabled,
      url: enabled && /^https:\/\/(?:[a-z\d][a-z\d-]{0,62}\.)+[a-z]{2,63}\/?$/i.test(url) ? url : ''
    }
  }
  return Object.freeze({
    trusted: str(r.trusted),
    providers: [provider('frp', 'FRP'), provider('cloudflare', 'Cloudflare')]
  })
}
export function localPanel(panel: boolean, origin: string, api: string) {
  try {
    const url = new URL(origin)
    // Fluidd can use the web proxy or the same printer’s existing Moonraker port.
    const backend = new URL(api || '/', origin)
    return (
      panel &&
      url.protocol === 'http:' &&
      !url.port &&
      (url.hostname === '127.0.0.1' || host(ipv4(url.hostname))) &&
      !backend.username &&
      !backend.password &&
      backend.protocol === url.protocol &&
      backend.hostname === url.hostname &&
      (!backend.port || backend.port === '7125')
    )
  } catch {
    return false
  }
}

// Never send credentials or mutations over the shared Moonraker agent channel.
// Only a local Cog process connecting over loopback can obtain a usable operation token.
export async function panelRequest(
  command:
    | { action: 'status'; instance: string; revision: string }
    | ({ token: string; revision: string } & NetworkOperation),
  signal: AbortSignal
) {
  if (!localPanel(true, window.location.origin, '/')) throw Error('Local panel required')
  const response = await fetch('http://127.0.0.1:17821/v1/network', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Tiertime-Panel': 'network-v1' },
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
    body: JSON.stringify(command)
  })
  if (!response.ok) throw Error('Network service unavailable')
  const result = record(await response.json())
  if (result.version !== 1) throw Error('Unexpected network service')
  return result
}
