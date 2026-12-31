export function printerAddress(value: string) {
  const text = value.trim()
  const serial = /^(?:https:\/\/)?(\d{4,16})(?:\.tiertime\.vip)?(?::443)?\/?$/i.exec(text)
  if (serial) {
    const name = serial[1]
    return { name, url: 'https://' + name + '.tiertime.vip:443', remote: true }
  }
  const local = /^(?:http:\/\/)?((?:\d{1,3}\.){3}\d{1,3})(?::(\d{1,5}))?\/?$/i.exec(text)
  if (!local) return
  const address = local[1]
  const port = Number(local[2] ?? 7125)
  const bytes = address.split('.').map(Number)
  if (
    bytes.join('.') !== address ||
    bytes.some(n => n > 255) ||
    port === 0 ||
    port > 65535 ||
    port === 443
  ) {
    return
  }
  const [a, b] = bytes
  // Only explicitly entered LAN addresses are eligible for a cleartext local connection.
  if (!(a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168))) return
  return {
    name: address + (port === 7125 ? '' : ':' + port),
    url: 'http://' + address + ':' + port,
    remote: false
  }
}

export function printerKeyText(value: string) {
  const key = value.trim()
  return /^[\w.-]{1,128}$/.test(key) ? key : ''
}

// Only the outbound identify frame to the confirmed endpoint receives a key.
// Keep credentials out of the instance registry, loggable options, request
// cache, URL and persistent storage. Never fall through to another printer.
let next: { socketUrl: string; key: string } | undefined
let expiry: ReturnType<typeof setTimeout> | undefined
function clear() {
  next = undefined
  clearTimeout(expiry)
  expiry = undefined
}
export function preparePrinterLogin(socketUrl: string, value: string) {
  clear()
  const key = printerKeyText(value)
  if (!key) return false
  next = { socketUrl, key }
  expiry = setTimeout(clear, 30000)
  return true
}
export function identifyPrinter<T extends { params?: unknown }>(packet: T, socketUrl: string) {
  const target = next
  if (!target) return packet
  clear()
  if (target.socketUrl !== socketUrl || !packet.params || typeof packet.params !== 'object') {
    return packet
  }
  const params: Record<string, unknown> = { ...packet.params, api_key: target.key }
  delete params.access_token
  return { ...packet, params }
}
