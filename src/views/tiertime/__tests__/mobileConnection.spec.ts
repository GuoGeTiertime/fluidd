import { describe, expect, it, vi } from 'vitest'
import {
  identifyPrinter,
  preparePrinterLogin,
  printerAddress,
  printerKeyText
} from '../mobileConnection'

describe('mobile printer connection', () => {
  it('formats LAN and serial endpoints without user information or paths', () => {
    expect(printerAddress('192.168.1.2')?.url).toBe('http://192.168.1.2:7125')
    expect(printerAddress('http://172.16.1.2:8000/')?.name).toBe('172.16.1.2:8000')
    expect(printerAddress('10.0.0.2:7125')?.name).toBe('10.0.0.2')
    expect(printerAddress('12345678')?.url).toBe('https://12345678.tiertime.vip:443')
    expect(printerAddress('https://12345678.tiertime.vip:443')?.name).toBe('12345678')
  })
  it('does not send keys to malformed or ambiguous destinations', () => {
    for (const value of [
      '',
      '127.0.0.1',
      'localhost',
      '10.0.0.999',
      '192.168.1.01',
      '10.1.1.1:0',
      '10.1.1.1:65536',
      '10.1.1.1@localhost',
      'https://1234.tiertime.vip.example',
      'http://192.168.1.1/a',
      '192.168.1.2?x',
      '123'
    ]) {
      expect(printerAddress(value)).toBeUndefined()
    }
    expect(printerKeyText(' ')).toBe('')
    expect(printerKeyText('a b')).toBe('')
  })
  it('applies a one-use key only on the intended socket and does not edit the request cache', () => {
    const p = { params: { access_token: 'prior', type: 'web' } }
    const target = 'ws://10.1.2.3:7125/websocket'
    const key = 'test'.repeat(8)
    expect(preparePrinterLogin(target, key)).toBe(true)
    expect(identifyPrinter(p, target + 'other')).toBe(p)
    expect(identifyPrinter(p, target)).toBe(p)
    preparePrinterLogin(target, key)
    expect(identifyPrinter(p, target)).toEqual({ params: { api_key: key, type: 'web' } })
    expect(identifyPrinter(p, target)).toBe(p)
    expect(p.params).toEqual({ access_token: 'prior', type: 'web' })
  })
  it('expires an unsent login', () => {
    vi.useFakeTimers()
    try {
      const frame = { params: { client_name: 'test' } }
      preparePrinterLogin('target', 'sample')
      vi.advanceTimersByTime(30000)
      expect(identifyPrinter(frame, 'target')).toBe(frame)
    } finally {
      vi.useRealTimers()
    }
  })
})
