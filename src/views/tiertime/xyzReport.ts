import { record } from './controls'

export type Report = { busy: boolean; message: string; body: string }
export const reportFields = ['busy', 'message', 'error', 'dcx_report', 'fity_report']
function plain(raw: unknown) {
  return typeof raw === 'string' ? raw.slice(0, 32768).trim() : ''
}
export function readReport(raw: unknown): Report {
  const data = record(raw)
  const message = plain(data.error) || plain(data.message)
  return {
    busy: data.busy === true,
    message: message.slice(0, 1024),
    body: [plain(data.dcx_report), plain(data.fity_report)].filter(Boolean).join('\n\n')
  }
}
export function displayedReport(info: Report, cleared: Report | null, notice: string): Report {
  if (cleared && !info.busy && info.body === cleared.body && info.message === cleared.message) {
    return { busy: false, message: notice, body: '' }
  }
  return info
}

// Fetch once on entry. An in-progress operation started elsewhere needs
// another sample only while this tab remains visible.
export function followReport(query: () => Promise<unknown>, show: (report: Report | null) => void) {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const end = Date.now() + 1200000
  async function read() {
    try {
      const status = await query()
      if (stopped) return
      if (typeof record(status).busy !== 'boolean') throw Error()
      const next = readReport(status)
      show(next)
      if (next.busy && Date.now() < end && !stopped) timer = setTimeout(read, 3000)
    } catch {
      if (!stopped) show(null)
    }
  }
  read()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
